import { advancePreviewGuard, advancePreviewMotion, KB2_BUTTON, PREVIEW_DEPTH } from "./character-preview-controls.js?v=9";
import { PLAYER_RECOVERY_MS } from "./character-preview-battle.js?v=16";

const STEP_MS = 1000 / 60;
const DIRECTIONS = ["right", "upRight", "up", "upLeft", "left", "downLeft", "down", "downRight"];
const BUFFER_MS = 220;
const SPELL_LOAD_BUFFER_MS = 12000;
const facingOf = (heading) => (Math.round(-heading * 4 / Math.PI) + 8) % 8;

// The comparison panel supplies the attack interval. Apply the same speed modifier to
// each pose, keeping the character's own wind-up, active frames and follow-through.
export function attackTimeline(times, speedFactor) {
    let duration = 0;
    const ends = times.map((ms) => {
        // Drop fractional milliseconds after applying the modifier, including negative ones.
        const change = ms * (speedFactor - 1);
        const adjustment = Math.trunc(change + Math.sign(change) * 1e-8);
        duration += Math.max(1, ms + adjustment);
        return duration;
    });
    return { ends, duration };
}

export function createPreviewSimulation({ battle, atlas, sprite, manifest, number, fighter, character,
    motion, bounds, input, readLoadout }) {
    let tick = 0;
    let previous = null;
    let remainder = 0;
    let action;
    let queued;
    let castNote;
    function notifyCast(message) {
        castNote = { message, until: now() + 1600 };
    }
    let attackReady;
    let guardReady;
    let stride;
    let exhausted;
    let boots;
    let pose;
    const now = () => tick * STEP_MS;

    function clear() {
        input.clear();
        motion.vx = motion.vy = motion.rotation = 0;
        queued = null;
        castNote = null;
        boots = null;
    }

    function reset() {
        clear();
        action = null;
        attackReady = guardReady = stride = 0;
        exhausted = false;
        motion.heading = 0;
        motion.x = (bounds.minX + bounds.maxX) / 2;
        motion.y = (bounds.minY + bounds.maxY) / 2;
        battle.reset(motion.y, 1, character.hp, character);
        pose = samplePose("idle", 0);
    }

    function start(kind, time, build) {
        if (action) return false;
        if (kind === "defense") {
            if (time < guardReady) return false;
            const duration = build.guardTime;
            guardReady = time + duration + build.guardDelay;
            action = { kind, start: time, duration, heading: motion.heading, elapsed: 0 };
            battle.skills.guard();
            motion.vx = motion.vy = 0;
            return true;
        }
        const attack = build[kind];
        if (!attack || time < attackReady) return false;
        if (kind === "magic") {
            const spell = battle.beginCast(attack);
            if (!spell) return false;
            castNote = null;
            action = { ...spell, kind, start: time, fired: false };
            motion.vx = motion.vy = motion.rotation = 0;
            attackReady = time + spell.duration;
            return true;
        }
        if (!battle.spendResource("mp", attack.cost)) return false;
        const momentum = Math.hypot(motion.vx, motion.vy / PREVIEW_DEPTH) / build.motion.runSpeed;
        const boost = (amount) => kind === "attackMelee" ? Math.trunc(amount * (1 + 0.2 * momentum)) : amount;
        const damage = boost(attack.damage);
        const hit = { ...attack.hit, proc: battle.skills.attack(kind),
            unmitigatedDamage: boost(attack.hit.unmitigatedDamage ?? attack.damage) };
        // Snapshot equipment at the start of a swing. Changing gear cannot alter shots already in flight.
        action = { ...attack, kind, hit, damage, start: time, hits: new Set(), fired: false };
        attackReady = time + Math.max(attack.interval, attack.duration);
        return true;
    }

    function samplePose(movement, time) {
        const facing = facingOf(motion.heading);
        const direction = DIRECTIONS[facing];
        const kind = action?.kind ?? movement;
        const visual = kind === "backoff" ? "walk" : kind;
        const elapsed = action ? time - action.start : 0;
        const frames = sprite.actions?.[visual]?.[direction] ?? manifest.actions[visual]?.[direction];
        let index = 0;
        let frame;
        if (action?.ends) {
            index = action.ends.findIndex((end) => elapsed < end);
            if (index < 0) index = action.ends.length - 1;
            // Melee has two wind-up banks before the four poses listed in the sheet.
            if (kind === "magic") frame = 216 + index * 8 + facing;
            else if (kind === "attackMelee") frame = index < 2 ? frames[0] - (2 - index) * 8 : frames[index - 2];
            else frame = frames[index];
        } else if (kind === "wounded" || kind === "defeated") {
            frame = (kind === "wounded" ? 176 : 184) + facing + (elapsed < action.duration / 2 ? 0 : 8);
        } else if (kind === "defense") {
            frame = frames[elapsed < action.duration / 2 ? 0 : 1];
        } else {
            const clock = kind === "idle" ? time * manifest.idleFps / 1000 : stride;
            const phase = Math.floor(clock) % frames.length;
            frame = frames[kind === "backoff" ? (frames.length - phase) % frames.length : phase];
        }
        return { frame, index, kind, facing, direction };
    }

    function strike(time) {
        if (!action?.ends) return;
        if (action.kind === "attackMelee") {
            const segment = fighter.meleeHitFrames.findIndex((frames) => frames.includes(pose.index));
            if (segment >= 0 && !action.hits.has(segment)
                && battle.melee(time, motion, number, pose.frame, action.damage, action.hit)) {
                action.hits.add(segment);
            }
        } else if (!action.fired && pose.index >= action.release) {
            action.fired = true;
            if (action.kind === "magic") {
                battle.releaseSpell(time, motion, action);
                if (!action.success) notifyCast("發動率判定失敗");
            } else battle.fire(time, motion, pose.facing, action.projectile, 1, action.damage, action.speedMultiplier, action.hit);
        }
    }

    function step() {
        const time = now();
        const delta = STEP_MS / 1000;
        if (action?.kind === "defeated" && time - action.start >= PLAYER_RECOVERY_MS) reset();
        const keys = input.takeFrame();
        const base = readLoadout();
        if (battle.playerHp > 0) battle.updateSkills(time, base.skills, base.receiveEnabled);
        const skills = battle.skills;
        const build = base.receiveEnabled ? base.forSeals(skills) : base;
        if (action?.kind === "magic" && !action.fired &&
            (action.element !== build.magic?.element || action.level !== build.magic?.level)) action = null;
        const immobilized = skills.received("禁止移動");
        const rangedLocked = skills.received("不可遠程攻擊");
        const canTurn = action?.kind !== "defeated" && action?.kind !== "wounded";
        if (canTurn && keys.touchHeading != null) {
            motion.heading = keys.touchHeading;
            motion.rotation = 0;
        }
        if (action?.kind === "defense") {
            const elapsed = time - action.start;
            if (!immobilized) advancePreviewGuard(motion, action.heading, action.elapsed, elapsed, action.duration, bounds);
            action.elapsed = elapsed;
        }
        if (action && action.kind !== "defeated" && time - action.start >= action.duration) action = null;

        if (queued?.kind === "attackRanged" && rangedLocked) queued = null;
        const requested = keys.buttons & KB2_BUTTON.block ? "defense"
            : keys.buttons & KB2_BUTTON.melee ? "attackMelee"
            : keys.buttons & KB2_BUTTON.ranged && !rangedLocked ? "attackRanged"
            : keys.buttons & KB2_BUTTON.magic ? "magic" : null;
        if (requested && action?.kind !== "defeated") {
            const after = requested === "defense" && action ? action.start + action.duration : time;
            queued = { kind: requested, expires: after + BUFFER_MS };
            if (requested === "magic") {
                // A tap during recovery is one request, not a new roll on each simulation tick.
                const ready = Math.max(time, attackReady, action ? action.start + action.duration : 0);
                queued.spell = build.magic;
                queued.expires = ready + (atlas.magic?.[build.magic?.element]?.loading ? SPELL_LOAD_BUFFER_MS : BUFFER_MS);
                castNote = null;
            }
        }
        if (queued?.kind === "magic") {
            const spell = build.magic;
            const fx = atlas.magic?.[spell?.element];
            const reason = skills.sealed("magic") ? "封鎖魔法"
                : !spell ? "請先套用第一組魔法卡"
                : spell.element !== queued.spell?.element || spell.level !== queued.spell?.level ? "魔法卡已變更"
                : fx?.failed || time > queued.expires ? "魔法素材載入失敗"
                : battle.playerMp < spell.cost ? "MP 不足" : "";
            if (reason) {
                notifyCast(reason);
                queued = null;
            }
        }
        if (queued && (time > queued.expires || start(queued.kind, time, build))) queued = null;
        const canMove = !action && !immobilized;
        const forward = canMove && (keys.y < 0 || keys.run);
        const reverse = canMove && !forward && time >= guardReady && keys.blockHeld;
        if (!keys.run || battle.playerBp >= build.runDrain) exhausted = false;
        const minDrain = build.boots ? Math.min(build.runDrain, fighter.runDrain) : build.runDrain;
        let running = Boolean(forward && keys.run && !exhausted && !skills.received("不可奔跑")
            && battle.playerBp >= minDrain * delta);
        const turn = canTurn ? keys.x : 0;
        if (running) {
            const active = skills.movement("run") && build.boots;
            const drain = build.boots && !active ? fighter.runDrain : build.runDrain;
            if (!battle.spendResource("bp", drain * delta)) {
                exhausted = true;
                running = false;
            } else if (!active) boots = null;
            else if (!boots || boots.element !== active.element || boots.level !== active.level) {
                boots = { ...active, start: time, atSpeed: null };
            }
        }
        const movement = reverse ? "backoff" : running ? "run" : forward ? "walk" : "idle";
        if (!running) {
            boots = null;
            skills.movement(action?.kind ?? movement);
        }
        let speedStats = build.motion;
        if (running && build.boots && !boots) {
            speedStats = { ...speedStats, runSpeed: fighter.runSpeed, runAcceleration: fighter.runAcceleration };
        }
        if (running && skills.active("加速魔鞋") && !skills.sealed("boots")) {
            speedStats = { ...speedStats, runSpeed: speedStats.runSpeed * 3, runAcceleration: speedStats.runAcceleration * 3 };
        }
        advancePreviewMotion(motion, {
            turn, throttle: forward ? 1 : reverse ? -1 : 0, run: running, externalMotion: Boolean(action)
        }, speedStats, bounds, delta);
        const speed = Math.hypot(motion.vx, motion.vy / PREVIEW_DEPTH);
        if (boots && speed >= speedStats.runSpeed - 1e-6) boots.atSpeed ??= time;
        if (movement === "idle") stride = 0;
        else stride += delta * manifest.walkFps * speed / (running ? fighter.runSpeed : fighter.walkSpeed);
        pose = samplePose(movement, time);
        strike(time);
        const body = atlas.bodyBoxes[atlas.playerBodies[number][pose.frame]];
        const result = battle.step(time, delta, motion, action?.kind === "defense", turn, {
            ...build.defense, body, running, bounds
        });
        if (result === "wounded" || result === "defeated") {
            if (result === "defeated") clear();
            else if (queued?.kind === "magic" || (action?.kind === "magic" && !action.fired)) notifyCast("施法中斷");
            boots = null;
            queued = null;
            action = { kind: result, start: time, duration: result === "defeated" ? 180 : build.stunMs };
            pose = samplePose("idle", time);
        }
    }

    reset();
    return {
        advance(timestamp) {
            if (previous === null) previous = timestamp;
            // Also called just before input changes. Never backdate a key press into a stalled frame.
            if (timestamp <= previous) return;
            remainder += Math.min(timestamp - previous, 1000);
            previous = timestamp;
            while (remainder + 1e-7 >= STEP_MS) {
                remainder -= STEP_MS;
                tick++;
                step();
            }
        },
        pause() {
            previous = null;
            remainder = 0;
            clear();
        },
        clear,
        get time() { return now(); },
        get boots() { return boots; },
        get charging() { return action?.kind === "magic" && !action.fired ? action : null; },
        get castNote() {
            if (queued?.kind === "magic") return "等待施法";
            return castNote?.until > now() ? castNote.message : "";
        },
        get castFailed() { return action?.kind === "magic" && action.fired && !action.success; },
        get pose() { return pose; }
    };
}
