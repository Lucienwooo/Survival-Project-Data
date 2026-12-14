import { PREVIEW_DEPTH } from "./character-preview-controls.js?v=6";
import { createPreviewSkills } from "./character-preview-skills.js?v=1";

const TAU = 2 * Math.PI;
const DIRECTION_STEP = TAU / 8;
const GOBLIN_MAX_HP = 120;
const GOBLIN_MELEE_DAMAGE = 24;
export const PLAYER_RECOVERY_MS = 2200;
const GOBLIN_RECOVERY_MS = 1800;
const STRIKE_FRAME_MS = 82;
const IMPACT_FRAME_MS = 34;
const GOBLIN_REACH = 108;
// Give the player one idle pose on approach before starting the first swing.
const GOBLIN_IDLE_MS = 310;
const MAX_KNOCKBACK = 700;
const MAX_FLIGHT = 4000;
const MAX_TRAPS = 4;
const DEFAULT_PLAYER_BODY = [-10, -13, 10, 13];
const DEFAULT_SHOT_BODY = [-5, -5, 5, 5];
// These light sprites include a dark matte. Blend them into the scene,
// while leaving opaque projectiles, mines, and characters on source-over.
const GLOW_PROJECTILES = new Set([1, 2, 5, 6, 7, 9, 13, 14, 15, 17, 18, 19, 20, 21, 22]);
// RangedAttack.FlightOf, Lifetime and Hovers use different rules for a few
// characters. A shot's speed and frame timing come from the current fighter.
const SPECIAL_RANGED = {
    7: { lifetimeMs: 840 },
    19: { lifetimeMs: 700 },
    8: { hover: true },
    11: { lifetimeMs: 2800, steering: 3.4 },
    12: { armAfterMs: 490 },
};

function rangedProfile(character) {
    return SPECIAL_RANGED[character] ?? SPECIAL_RANGED[(character - 1) % 12 + 1] ?? {};
}

// All boxes are hotspot-relative world coordinates. Rendering scale and
// perspective do not affect them. Raycast the box against the target expanded
// by the moving box to cover the full interval between two simulation ticks.
function boxesHit(box, target, x, y, nextX = x, nextY = y) {
    if (!box || !target) return false;
    let enter = 0;
    let exit = 1;
    for (let axis = 0; axis < 2; axis++) {
        const offset = axis === 0 ? x : y;
        const distance = (axis === 0 ? nextX : nextY) - offset;
        const min = target[axis] - box[axis + 2] - offset;
        const max = target[axis + 2] - box[axis] - offset;
        if (!distance) {
            if (min > 0 || max < 0) return false;
        } else {
            const t0 = min / distance;
            const t1 = max / distance;
            enter = Math.max(enter, Math.min(t0, t1));
            exit = Math.min(exit, Math.max(t0, t1));
            if (enter > exit) return false;
        }
    }
    return true;
}

function shotFrameIndex(shot, age) {
    if (shot.shot.length === 16) {
        const direction = Math.round(-shot.angle * 16 / TAU);
        return (direction % 16 + 16) % 16;
    }
    return Math.floor(age / shot.frameMs) % shot.shot.length;
}

function directionOf(dx, dy) {
    return (Math.round(-Math.atan2(dy / PREVIEW_DEPTH, dx) / DIRECTION_STEP) + 8) % 8;
}

export function createPreviewBattle(context, sheet, atlas, floor, attackSheet, random = Math.random) {
    const skills = createPreviewSkills(random);
    const { width, height } = context.canvas;
    const spawn = { x: width * 0.72, y: height / 2 };
    const goblin = { ...spawn, vx: 0, vy: 0, facing: 4, maxHp: GOBLIN_MAX_HP, hp: GOBLIN_MAX_HP };
    let spriteScale = 1;
    let defeatedAt = -Infinity;
    let playerHp = 0;
    let playerMaxHp = 0;
    let playerMp = 0;
    let playerMaxMp = 1;
    let playerBp = 0;
    let playerMaxBp = 1;
    let damageLabels = [];
    let inRangeSince = null;
    let strikeStartedAt = -Infinity;
    let strikeApplied = false;
    let stunnedUntil = -Infinity;
    let stunDuration = 250;
    let guardAt = -Infinity;
    let nextBootAt = 0;
    let projectiles = [];
    let impacts = [];
    let footsteps = [];

    function drawFrame(frame, x, y, scale, image = sheet) {
        const [left, top, width, height, anchorX, anchorY] = frame;
        context.drawImage(image, left, top, width, height,
            Math.round(x - anchorX * scale), Math.round(y - anchorY * scale),
            Math.round(width * scale), Math.round(height * scale));
    }

    function drawBackground() {
        const { width, height } = context.canvas;
        const scale = Math.max(width / floor.naturalWidth, height / floor.naturalHeight);
        const floorWidth = floor.naturalWidth * scale;
        const floorHeight = floor.naturalHeight * scale;
        context.drawImage(floor, (width - floorWidth) / 2, (height - floorHeight) / 2, floorWidth, floorHeight);
    }

    function respawnGoblin() {
        skills.clearTarget("goblin");
        Object.assign(goblin, spawn, { facing: 4, hp: goblin.maxHp, vx: 0, vy: 0 });
        inRangeSince = null;
        defeatedAt = strikeStartedAt = stunnedUntil = -Infinity;
        strikeApplied = false;
    }

    function reset(y, scale, maxHp, resources = {}) {
        skills.reset();
        spawn.y = y;
        spriteScale = scale;
        goblin.maxHp = resources.goblinHp > 0 && Number.isFinite(resources.goblinHp)
            ? resources.goblinHp : GOBLIN_MAX_HP;
        respawnGoblin();
        playerHp = playerMaxHp = maxHp;
        playerMaxMp = Math.max(1, Number(resources.mp) || 1);
        playerMaxBp = Math.max(1, Number(resources.bp) || 1);
        playerMp = playerMaxMp;
        playerBp = playerMaxBp;
        damageLabels = [];
        guardAt = -Infinity;
        nextBootAt = 0;
        projectiles = [];
        impacts = [];
        footsteps = [];
    }

    function spendResource(type, amount) {
        const mp = type === "mp" ? Math.max(0, amount) : 0;
        const bp = type === "bp" ? Math.max(0, amount) : 0;
        if (!Number.isFinite(mp + bp) || playerMp < mp || playerBp < bp) return false;
        playerMp -= mp;
        playerBp -= bp;
        return true;
    }

    function showDamage(timestamp, damage, player) {
        // Leave room for the newest label at the point of impact.
        for (const label of damageLabels) {
            if (label.player === player) label.row++;
        }
        damageLabels.push({ damage, startedAt: timestamp, player, row: 0 });
    }

    // Damage from poison and reflection does not trigger a second attack or stun.
    function damageGoblin(timestamp, damage) {
        if (!goblin.hp || !damage) return;
        goblin.hp = Math.max(0, goblin.hp - damage);
        showDamage(timestamp, damage, false);
        if (!goblin.hp) {
            defeatedAt = timestamp;
            strikeStartedAt = -Infinity;
            skills.clearTarget("goblin", true);
        }
    }

    function updateSkills(timestamp, loadout) {
        const poison = skills.update(timestamp, loadout);
        if (poison) damageGoblin(timestamp, poison);
    }

    function hitGoblin(timestamp, damage, angle, hit) {
        const proc = skills.contact(hit.proc);
        if (proc === "忽略對方防禦" || skills.active("喪失防禦力")) {
            damage = Math.max(damage, hit.unmitigatedDamage ?? damage);
        }
        damageGoblin(timestamp, damage);
        stunDuration = Math.max(0, 250 * (hit.stunMultiplier ?? 1));
        stunnedUntil = timestamp + stunDuration;
        if (!goblin.hp || !strikeApplied) strikeStartedAt = -Infinity;
        // Negative knockback (Sven's shot) draws the target in.
        const impulse = proc === "擊退" ? MAX_KNOCKBACK
            : (hit.knockback ?? 220) * (hit.knockbackMultiplier ?? 1);
        const speed = Math.max(-MAX_KNOCKBACK, Math.min(MAX_KNOCKBACK, impulse));
        goblin.vx = Math.cos(angle) * speed;
        goblin.vy = Math.sin(angle) * speed * PREVIEW_DEPTH;
    }

    function melee(timestamp, motion, character, frameIndex, damage, hit = {}) {
        const attack = atlas.melee[character]?.[frameIndex];
        if (!attack || !goblin.hp) return false;
        const dx = goblin.x - motion.x;
        const dy = goblin.y - motion.y;
        if (!boxesHit(attack, atlas.goblin.body[goblin.facing], -dx, -dy)) return false;
        const angle = dx || dy ? Math.atan2(dy / PREVIEW_DEPTH, dx) : motion.heading;
        // Keep the first jab of Hawk's two-stage combo light. The finisher
        // must still pass its own contact test at the later strike frame.
        const jab = (character === 7 && frameIndex < 104) || (character === 19 && frameIndex < 96);
        hitGoblin(timestamp, damage, angle, jab
            ? { ...hit, knockbackMultiplier: (hit.knockbackMultiplier ?? 1) * 0.25 }
            : hit);
        addImpact(timestamp, atlas.meleeImpacts[character], attackSheet);
        return true;
    }

    function drawAttackEffect(motion, scale, character, frameIndex) {
        const frame = atlas.attackEffects[character]?.[frameIndex];
        if (!frame) return;
        context.globalCompositeOperation = "screen";
        drawFrame(frame, motion.x, motion.y, scale, attackSheet);
        context.globalCompositeOperation = "source-over";
    }

    function addImpact(timestamp, frames, image = sheet) {
        if (frames?.length) impacts.push({ startedAt: timestamp, frames, image, x: goblin.x, y: goblin.y });
    }

    function fire(timestamp, motion, facing, character, scale, damage, speedMultiplier = 1, hit = {}) {
        const skill = skills.launch(hit.proc);
        const offsets = skill === "三連射" ? [0, -Math.PI / 12, Math.PI / 12] : [0];
        for (const offset of offsets) {
            launchShot(timestamp, motion, facing, character, scale, damage, speedMultiplier, hit,
                offset, skill === "幽靈射擊");
        }
    }

    function launchShot(timestamp, motion, facing, character, scale, damage, speedMultiplier, hit, offset, ghost) {
        const rules = hit.magic ? {} : rangedProfile(character);
        if (hit.magic && (atlas.projectiles[character]?.areaFrames || rangedProfile(character).armAfterMs)) {
            character = 2;
        }
        const profile = atlas.projectiles[character];
        if (!profile) return;
        if (rules.armAfterMs) {
            const traps = projectiles.filter((shot) => shot.rules.armAfterMs);
            if (traps.length >= MAX_TRAPS) projectiles.splice(projectiles.indexOf(traps[0]), 1);
        }
        const heading = motion.heading ?? -facing * DIRECTION_STEP;
        const angle = heading + offset;
        // Stationary area attacks have no travel, so fan out their origins instead.
        const spread = profile.areaFrames ? Math.sign(offset) * 36 : 0;
        const x = motion.x - Math.sin(heading) * spread;
        const y = motion.y + Math.cos(heading) * spread * PREVIEW_DEPTH;
        const speed = (hit.shotSpeed ?? (hit.magic ? 370 : 390)) * speedMultiplier;
        projectiles.push({
            ...profile, x, y, angle, distance: 0, createdAt: timestamp, damage,
            rules, scale, speed, hit, ghost, frameMs: hit.shotFrameMs || 45,
            glow: GLOW_PROJECTILES.has(character),
        });
    }

    function advanceShot(shot, timestamp, delta, turn, previousX, previousY) {
        const { rules } = shot;
        const age = timestamp - shot.createdAt;
        const index = shotFrameIndex(shot, age);
        if (shot.areaFrames) {
            if (age >= shot.shot.length * shot.frameMs) return false;
            const area = shot.areaFrames[index];
            if (!shot.landed && goblin.hp
                && boxesHit(area, atlas.goblin.body[goblin.facing], shot.x - goblin.x, shot.y - goblin.y)) {
                const angle = Math.atan2((goblin.y - shot.y) / PREVIEW_DEPTH, goblin.x - shot.x);
                hitGoblin(timestamp, shot.damage, angle, shot.hit);
                addImpact(timestamp, shot.impact);
                shot.landed = true;
            }
            return true;
        }

        // Integrate only the part of the tick spent in flight. Hazel hovers
        // for one second. Will's trap flies for 490 ms, then stays armed.
        const end = Math.min(age, rules.armAfterMs ?? rules.lifetimeMs ?? Infinity);
        const start = Math.max(0, age - delta * 1000);
        const elapsed = Math.max(0, end - start) / 1000;
        const hover = rules.hover ? Math.max(0, Math.min(1000, end) - start) / 1000 : 0;
        const distance = Math.min(MAX_FLIGHT - shot.distance, hover * 25 + (elapsed - hover) * shot.speed);
        shot.angle += (rules.steering || 0) * turn * elapsed;
        const nextX = shot.x + Math.cos(shot.angle) * distance;
        const nextY = shot.y + Math.sin(shot.angle) * distance * PREVIEW_DEPTH;
        shot.distance += distance;
        const box = shot.boxes ? shot.boxes[index] : DEFAULT_SHOT_BODY;
        if (!shot.landed && goblin.hp && (!rules.armAfterMs || age >= rules.armAfterMs)
            && boxesHit(box, atlas.goblin.body[goblin.facing],
                shot.x - previousX, shot.y - previousY, nextX - goblin.x, nextY - goblin.y)) {
            hitGoblin(timestamp, shot.damage, shot.angle, shot.hit);
            addImpact(timestamp, shot.impact);
            if (!shot.ghost || rules.armAfterMs) return false;
            shot.landed = true;
        }
        shot.x = nextX;
        shot.y = nextY;
        return shot.distance < MAX_FLIGHT && age < (rules.lifetimeMs ?? Infinity)
            && nextX > -64 && nextX < width + 64 && nextY > -64 && nextY < height + 64;
    }

    function advanceEffects(timestamp, delta, turn) {
        const { x, y } = goblin;
        // Integrate a decaying impulse in world units, keeping the target and
        // its health bar reachable even after repeated hits along an edge.
        const drag = Math.exp(-9 * delta);
        goblin.x = Math.min(width - 32, Math.max(32, x + goblin.vx * (1 - drag) / 9));
        goblin.y = Math.min(height - 35, Math.max(40, y + goblin.vy * (1 - drag) / 9));
        goblin.vx *= drag;
        goblin.vy *= drag;
        projectiles = projectiles.filter((shot) => advanceShot(shot, timestamp, delta, turn, x, y));
        impacts = impacts.filter(({ startedAt, frames }) => timestamp - startedAt < frames.length * IMPACT_FRAME_MS);
        damageLabels = damageLabels.filter(({ startedAt }) => timestamp - startedAt < 720);
    }

    function step(timestamp, delta, motion, guarding, turn = 0, defense = {}) {
        if (playerHp > 0) {
            playerHp = Math.min(playerMaxHp, playerHp + delta * (defense.hpRegen ?? 0));
            playerMp = Math.min(playerMaxMp, playerMp + delta * (defense.mpRegen ?? playerMaxMp * 0.035));
            if (!defense.running) {
                playerBp = Math.min(playerMaxBp, playerBp + delta * (defense.bpRegen ?? playerMaxBp * 0.05));
            }
        }
        if (!goblin.hp && timestamp - defeatedAt >= GOBLIN_RECOVERY_MS) respawnGoblin();
        advanceEffects(timestamp, delta, turn);
        if (!goblin.hp || !playerHp || skills.active("隱身斗篷") || skills.active("不能近程攻擊")) {
            inRangeSince = null;
            strikeStartedAt = -Infinity;
            return null;
        }
        if (timestamp < stunnedUntil) return null;
        if (skills.active("導致對方攻擊遲鈍") && timestamp - strikeStartedAt < 1150) {
            strikeStartedAt += delta * 500;
        }
        const dx = motion.x - goblin.x;
        const dy = motion.y - goblin.y;
        const strikeElapsed = timestamp - strikeStartedAt;
        if (strikeElapsed < 3 * STRIKE_FRAME_MS || strikeElapsed >= 7 * STRIKE_FRAME_MS) {
            if ((dx || dy) && !skills.active("不可旋轉")) {
                const confusion = skills.current("混亂");
                const offset = confusion ? 1 + 3 * Math.floor((timestamp - confusion.start) / 220)
                    : skills.active("反轉") ? 4 : 0;
                goblin.facing = (directionOf(dx, dy) + offset) % 8;
            }
        }
        // Frames 3 and 4 share one swing. Keep checking during its contact
        // window but never apply a second hit from the same strike.
        const distance = Math.hypot(dx, dy / PREVIEW_DEPTH);
        if (strikeElapsed >= 3 * STRIKE_FRAME_MS && strikeElapsed < 5 * STRIKE_FRAME_MS && !strikeApplied) {
            const { body = DEFAULT_PLAYER_BODY } = defense;
            if (!boxesHit(atlas.goblin.impact[goblin.facing], body, -dx, -dy)) return null;
            strikeApplied = true;
            const facing = -dx * Math.cos(motion.heading) - dy * Math.sin(motion.heading) / PREVIEW_DEPTH;
            const blocked = guarding && facing >= distance * 0.35;
            if (blocked) guardAt = timestamp;
            const multiplier = blocked ? (defense.blockFactor ?? 0.2) : (defense.damageMultiplier ?? 1);
            const reaction = skills.defend(blocked);
            if (skills.active("保護膜")) return null;
            const returned = GOBLIN_MELEE_DAMAGE * reaction.reflect;
            if (returned) damageGoblin(timestamp, Math.trunc(returned));
            const damage = Math.max(0, Math.trunc(Math.trunc(GOBLIN_MELEE_DAMAGE - returned) * multiplier));
            if (skills.active("吸引之盾")) {
                const heal = Math.min(Math.trunc(damage / 2), Math.ceil(playerMaxHp - playerHp));
                playerHp = Math.min(playerMaxHp, playerHp + heal);
                if (heal) showDamage(timestamp, "+" + heal, true);
                return null;
            }
            playerHp = Math.max(0, playerHp - damage);
            showDamage(timestamp, damage, true);
            if (!playerHp) {
                skills.reset();
                projectiles = [];
                return "defeated";
            }
            if (reaction.teleport) {
                const { minX, minY, maxX, maxY } = defense.bounds ??
                    { minX: 12, minY: 12, maxX: width - 12, maxY: height - 12 };
                motion.x = minX + (maxX - minX) * (goblin.x < width / 2 ? 0.8 : 0.2);
                motion.y = minY + (maxY - minY) * (0.25 + random() * 0.5);
                motion.vx = motion.vy = 0;
                return null;
            }
            if (!damage || skills.active("不動如山")) return null;
            const angle = distance ? Math.atan2(dy / PREVIEW_DEPTH, dx) : -goblin.facing * DIRECTION_STEP;
            // With a 270 px/s² brake, a normal goblin hit slides about 17 px
            // and a successful guard about 5 px before equipment modifiers.
            const impulse = Math.min(180, blocked
                ? 54 * (defense.blockKnockbackMultiplier ?? 1)
                : 96 * (defense.knockbackMultiplier ?? 1));
            motion.vx = Math.cos(angle) * impulse;
            motion.vy = Math.sin(angle) * PREVIEW_DEPTH * impulse;
            return blocked ? "defense" : "wounded";
        }
        if (distance > GOBLIN_REACH) inRangeSince = null;
        else inRangeSince ??= timestamp;
        if (inRangeSince !== null && timestamp - inRangeSince >= GOBLIN_IDLE_MS && strikeElapsed >= 1150) {
            strikeStartedAt = timestamp;
            strikeApplied = false;
        }
        return null;
    }

    function drawGround(timestamp, motion, equippedBoots) {
        if (equippedBoots && timestamp >= nextBootAt) {
            const facing = directionOf(motion.vx, motion.vy);
            footsteps.push({ x: motion.x, y: motion.y + 11, at: timestamp, frames: atlas.boots[equippedBoots][facing] });
            nextBootAt = timestamp + 105;
        }
        footsteps = footsteps.filter(({ at, frames }) => timestamp - at < frames.length * 26);
        for (const step of footsteps) {
            const elapsed = timestamp - step.at;
            const frame = step.frames[Math.floor(elapsed / 26)];
            context.globalAlpha = 0.75 * (1 - elapsed / (step.frames.length * 26));
            drawFrame(frame, step.x, step.y, Math.min(0.55, 88 / Math.max(frame[2], frame[3])));
        }
        context.globalAlpha = 1;
    }

    function drawGoblin(timestamp) {
        const stunRemaining = stunnedUntil - timestamp;
        const attack = timestamp - strikeStartedAt;
        const frames = atlas.goblin;
        const frame = !goblin.hp ? frames.defeated[Math.min(2, Math.floor((timestamp - defeatedAt) / 105))]
            : stunRemaining > 0 ? frames.hurt[stunRemaining > stunDuration / 2 ? 0 : 1]
            : attack < 7 * STRIKE_FRAME_MS ? frames.strike[Math.floor(attack / STRIKE_FRAME_MS)]
            : frames.idle[Math.floor(timestamp / GOBLIN_IDLE_MS) % frames.idle.length];
        drawFrame(frame[goblin.facing], goblin.x, goblin.y, spriteScale);
    }

    function drawEffects(timestamp, motion, guardCharacter) {
        for (const shot of projectiles) {
            const index = shotFrameIndex(shot, timestamp - shot.createdAt);
            const frame = shot.shot[index];
            context.globalAlpha = shot.ghost ? 0.55 : 1;
            context.globalCompositeOperation = shot.glow || shot.ghost ? "screen" : "source-over";
            drawFrame(frame, shot.x, shot.y, shot.scale);
        }
        context.globalAlpha = 1;
        context.globalCompositeOperation = "screen";
        for (const impact of impacts) {
            const frame = impact.frames[Math.floor((timestamp - impact.startedAt) / IMPACT_FRAME_MS)];
            drawFrame(frame, impact.x, impact.y - 8, Math.min(0.7, 104 / Math.max(frame[2], frame[3])), impact.image);
        }
        context.globalCompositeOperation = "source-over";
        const guardFrames = atlas.guards[guardCharacter];
        const guardFrame = guardFrames?.[Math.floor((timestamp - guardAt) / 82)];
        if (guardFrame) drawFrame(guardFrame, motion.x, motion.y - 2, spriteScale);

        const barX = Math.round(goblin.x - 24);
        // The web match anchors the enemy HP bar to the same foot baseline as
        // the player HUD, rather than to the sprite's head or body bounds.
        const barY = Math.min(height - 6, Math.round(goblin.y + 27 * spriteScale));
        if (goblin.hp) {
            context.fillStyle = "#111613";
            context.fillRect(barX - 1, barY - 1, 50, 6);
            context.fillStyle = "#803530";
            context.fillRect(barX, barY, 48, 4);
            context.fillStyle = goblin.hp / goblin.maxHp <= 0.3 ? "#f2a23a" : "#75c46b";
            context.fillRect(barX, barY, Math.ceil(48 * goblin.hp / goblin.maxHp), 4);
        }
        const playerBarX = Math.min(context.canvas.width - 51, Math.max(3, Math.round(motion.x - 24)));
        const playerBarY = Math.min(height - 18, Math.round(motion.y + 27 * spriteScale));
        const drawResourceBar = (y, ratio, fill, track, width) => {
            const clamped = Math.max(0, Math.min(1, ratio));
            context.fillStyle = "#101722";
            context.fillRect(playerBarX - 1, y - 1, width + 2, 6);
            context.fillStyle = track;
            context.fillRect(playerBarX, y, width, 4);
            const gradient = context.createLinearGradient(playerBarX, y, playerBarX, y + 4);
            gradient.addColorStop(0, fill);
            gradient.addColorStop(1, track);
            context.fillStyle = gradient;
            context.fillRect(playerBarX, y, Math.ceil(width * clamped), 4);
        };
        // Web match HUD colours and stepped widths: HP green, MP pink, BP blue.
        drawResourceBar(playerBarY, playerHp / playerMaxHp, "#8de36e", "#315f3e", 48);
        drawResourceBar(playerBarY + 6, playerMp / playerMaxMp, "#ff91c8", "#7b345e", 44);
        drawResourceBar(playerBarY + 12, playerBp / playerMaxBp, "#68cfff", "#245f8b", 40);

        context.font = "bold 15px sans-serif";
        context.textAlign = "center";
        for (const { damage, startedAt, player, row } of damageLabels) {
            const age = (timestamp - startedAt) / 720;
            const x = (player ? playerBarX + 24 : goblin.x) + (row % 2 ? 10 : 0);
            const y = Math.max(13, (player ? playerBarY : barY) - 5 - age * 26 - row * 17);
            context.globalAlpha = 1 - age;
            context.lineWidth = 3;
            context.strokeStyle = "#38281c";
            context.fillStyle = typeof damage === "string" ? "#90ffae" : player ? "#f79b92" : "#ffe5a0";
            context.strokeText(String(damage), x, y);
            context.fillText(String(damage), x, y);
        }
        context.globalAlpha = 1;
    }

    return {
        skills, updateSkills, reset, spendResource, melee, fire, step, drawBackground, drawGround, drawGoblin, drawAttackEffect, drawEffects,
        get x() { return goblin.x; },
        get y() { return goblin.y; },
        get goblinHp() { return goblin.hp; },
        get goblinMaxHp() { return goblin.maxHp; },
        get goblinFacing() { return goblin.facing; },
        get playerHp() { return Math.ceil(playerHp); },
        get playerMaxHp() { return playerMaxHp; },
        get playerMp() { return playerMp; },
        get playerMaxMp() { return playerMaxMp; },
        get playerBp() { return playerBp; },
        get playerMaxBp() { return playerMaxBp; },
    };
}
