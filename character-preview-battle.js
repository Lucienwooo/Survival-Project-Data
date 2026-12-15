import { PREVIEW_DEPTH } from "./character-preview-controls.js?v=9";
import { createPreviewSkills } from "./character-preview-skills.js?v=5";
import { createSpellEffects } from "./character-preview-magic.js?v=1";

const TAU = 2 * Math.PI;
const DIRECTION_STEP = TAU / 8;
const GOBLIN_MAX_HP = 120;
const GOBLIN_MELEE_DAMAGE = 24;
const HP_TRAIL_PX_PER_MS = 36 / 1000;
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
// Light sprites have a dark matte. Will's two traps use a light matte instead.
const GLOW_PROJECTILES = new Set([1, 2, 5, 6, 7, 9, 11, 13, 14, 15, 17, 18, 19, 20, 21, 22, 23]);
const SPEED_LINES_FPS = 15;
const LUCY_SHOT = { lifetimeMs: 2800, steered: true };
// RangedAttack.FlightOf, Lifetime and Hovers use different rules for a few
// characters. A shot's speed and frame timing come from the current fighter.
const SPECIAL_RANGED = {
    7: { lifetimeMs: 840 },
    19: { lifetimeMs: 700 },
    8: { hover: true },
    11: LUCY_SHOT,
    // Premium Lucy's sprite repeats every six frames. Tune the lateral
    // excursion to just under the radius of its original collision box.
    23: { ...LUCY_SHOT, sway: 18, swayFrames: 6 },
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
    const goblinTrail = { start: 0, width: 0 };
    const playerTrail = { start: 0, width: 0 };
    let inRangeSince = null;
    let strikeStartedAt = -Infinity;
    let strikeApplied = false;
    let stunnedUntil = -Infinity;
    let stunDuration = 250;
    let guardAt = -Infinity;
    let projectiles = [];
    let impacts = [];
    const spells = createSpellEffects({
        atlas, context, depth: PREVIEW_DEPTH, drawFrame, hitGoblin, goblin,
        overlaps: (box, x, y) => boxesHit(box, atlas.goblin.body[goblin.facing], x - goblin.x, y - goblin.y)
    });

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
        goblinTrail.width = 0;
        skills.clearTarget("goblin");
        Object.assign(goblin, spawn, { facing: 4, hp: goblin.maxHp, vx: 0, vy: 0 });
        inRangeSince = null;
        defeatedAt = strikeStartedAt = stunnedUntil = -Infinity;
        strikeApplied = false;
    }

    function reset(y, scale, maxHp, resources = {}) {
        skills.reset();
        spells.reset();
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
        playerTrail.width = 0;
        guardAt = -Infinity;
        projectiles = [];
        impacts = [];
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
        if (typeof damage === "number" && damage > 0) {
            const trail = player ? playerTrail : goblinTrail;
            const before = player ? (playerHp + damage) / playerMaxHp : (goblin.hp + damage) / goblin.maxHp;
            const previous = trail.width - (timestamp - trail.start) * HP_TRAIL_PX_PER_MS;
            trail.width = Math.min(72, Math.max(previous, before * 72));
            trail.start = timestamp;
        }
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

    function cancelStrike() {
        inRangeSince = null;
        strikeStartedAt = -Infinity;
        strikeApplied = false;
    }

    function setReceive(enabled) {
        skills.setReceive(enabled);
        if (!enabled) cancelStrike();
    }

    function updateSkills(timestamp, loadout, receiveEnabled) {
        const poison = skills.update(timestamp, loadout, receiveEnabled);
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
        const guard = atlas.guard?.frames[character]?.[frameIndex];
        const frame = guard ?? atlas.attackEffects[character]?.[frameIndex];
        if (!frame) return;
        context.save();
        // Will's advanced overlay is painted on a near-white matte.
        context.globalCompositeOperation = character === 24 ? "darken" : "screen";
        drawFrame(frame, motion.x, motion.y, scale, guard ? atlas.guard.sheet : attackSheet);
        context.restore();
    }

    function addImpact(timestamp, frames, image = sheet, blend = "screen") {
        if (frames?.length) impacts.push({ startedAt: timestamp, frames, image, blend, x: goblin.x, y: goblin.y });
    }

    function beginCast(spell) {
        const fx = atlas.magic?.[spell.element];
        if (playerMp < spell.cost || !fx?.[spell.level] || fx.loading || fx.failed) return null;
        // MagicChance gates the spell itself, even with no special skill selected.
        const success = random() * 100 < spell.activation;
        if (success || !spell.penguin) spendResource("mp", spell.cost);
        const proc = success ? skills.attack("magic", true) : null;
        return { ...spell, success, hit: { ...spell.hit, proc } };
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
        const rules = rangedProfile(character);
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
        const speed = (hit.shotSpeed ?? 390) * speedMultiplier;
        projectiles.push({
            ...profile, x, y, centerX: x, centerY: y, angle, offset, distance: 0, createdAt: timestamp, damage,
            rules, scale, speed, hit, ghost, frameMs: hit.shotFrameMs || 45,
            blend: rules.armAfterMs ? "darken" : GLOW_PROJECTILES.has(character) || ghost ? "screen" : "source-over",
            impactBlend: character === 24 ? "darken" : "screen",
        });
    }

    function advanceShot(shot, timestamp, delta, heading, previousX, previousY) {
        const { rules } = shot;
        const age = timestamp - shot.createdAt;
        if (rules.steered) shot.angle = heading + shot.offset;
        const index = shotFrameIndex(shot, age);
        if (shot.areaFrames) {
            if (age >= shot.shot.length * shot.frameMs) return false;
            const area = shot.areaFrames[index];
            if (!shot.landed && goblin.hp
                && boxesHit(area, atlas.goblin.body[goblin.facing], shot.x - goblin.x, shot.y - goblin.y)) {
                const angle = Math.atan2((goblin.y - shot.y) / PREVIEW_DEPTH, goblin.x - shot.x);
                hitGoblin(timestamp, shot.damage, angle, shot.hit);
                addImpact(timestamp, shot.impact, sheet, shot.impactBlend);
                shot.landed = true;
            }
            return true;
        }

        // Integrate only the part of the tick spent in flight. Hazel hovers
        // for one second. Will's trap flies for 490 ms, then stays armed.
        const end = Math.min(age, rules.armAfterMs ?? rules.lifetimeMs ?? Infinity);
        const start = Math.max(0, age - delta * 1000);
        const elapsed = rules.steered && age === 0 ? delta : Math.max(0, end - start) / 1000;
        const hover = rules.hover ? Math.max(0, Math.min(1000, end) - start) / 1000 : 0;
        const distance = Math.min(MAX_FLIGHT - shot.distance, hover * 25 + (elapsed - hover) * shot.speed);
        // LiveShotStep reads Lucy's current facing every tick, including
        // the release tick. A released turn key can still carry angular speed.
        const dx = Math.cos(shot.angle);
        const dy = Math.sin(shot.angle);
        shot.centerX += dx * distance;
        shot.centerY += dy * distance * PREVIEW_DEPTH;
        // Keep steering independent from the wave, then sweep the hitbox
        // between the actual rendered positions, including the lateral arc.
        const lateral = rules.sway ? rules.sway * Math.sin(TAU * age / (shot.frameMs * rules.swayFrames)) : 0;
        const nextX = shot.centerX - dy * lateral;
        const nextY = shot.centerY + dx * lateral * PREVIEW_DEPTH;
        shot.distance += distance;
        const box = shot.boxes ? shot.boxes[index] : DEFAULT_SHOT_BODY;
        if (!shot.landed && goblin.hp && (!rules.armAfterMs || age >= rules.armAfterMs)
            && boxesHit(box, atlas.goblin.body[goblin.facing],
                shot.x - previousX, shot.y - previousY, nextX - goblin.x, nextY - goblin.y)) {
            hitGoblin(timestamp, shot.damage, shot.angle, shot.hit);
            addImpact(timestamp, shot.impact, sheet, shot.impactBlend);
            if (!shot.ghost || rules.armAfterMs) return false;
            shot.landed = true;
        }
        shot.x = nextX;
        shot.y = nextY;
        return shot.distance < MAX_FLIGHT && age < (rules.lifetimeMs ?? Infinity)
            && nextX > -64 && nextX < width + 64 && nextY > -64 && nextY < height + 64;
    }

    function advanceEffects(timestamp, delta, heading) {
        const { x, y } = goblin;
        // Integrate a decaying impulse in world units, keeping the target and
        // its health bar reachable even after repeated hits along an edge.
        const drag = Math.exp(-9 * delta);
        goblin.x = Math.min(width - 32, Math.max(32, x + goblin.vx * (1 - drag) / 9));
        goblin.y = Math.min(height - 35, Math.max(40, y + goblin.vy * (1 - drag) / 9));
        goblin.vx *= drag;
        goblin.vy *= drag;
        spells.step(timestamp);
        projectiles = projectiles.filter((shot) => advanceShot(shot, timestamp, delta, heading, x, y));
        impacts = impacts.filter(({ startedAt, frames }) => timestamp - startedAt < frames.length * IMPACT_FRAME_MS);
        damageLabels = damageLabels.filter(({ startedAt }) => timestamp - startedAt < 720);
    }

    function step(timestamp, delta, motion, guarding, _turn = 0, defense = {}) {
        if (playerHp > 0 && !skills.received("停止回復")) {
            playerHp = Math.min(playerMaxHp, playerHp + delta * (defense.hpRegen ?? 0));
            playerMp = Math.min(playerMaxMp, playerMp + delta * (defense.mpRegen ?? playerMaxMp * 0.035));
            if (!defense.running) {
                playerBp = Math.min(playerMaxBp, playerBp + delta * (defense.bpRegen ?? playerMaxBp * 0.05));
            }
        }
        if (!goblin.hp && timestamp - defeatedAt >= GOBLIN_RECOVERY_MS) respawnGoblin();
        advanceEffects(timestamp, delta, motion.heading);
        if (!goblin.hp || !playerHp || skills.active("隱身斗篷") || skills.active("不能近程攻擊")) {
            cancelStrike();
            return null;
        }
        // Keep tracking the character in passive mode, including confusion and reversal.
        if (!skills.receiveEnabled) cancelStrike();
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
        if (!skills.receiveEnabled) return null;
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
                spells.reset();
                projectiles = [];
                return "defeated";
            }
            if (damage && !blocked) skills.receive();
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

    function drawGround(timestamp, motion, boots) {
        if (!boots || !(motion.vx || motion.vy)) return;
        const { element, level, start } = boots;
        const facing = directionOf(motion.vx, motion.vy);
        const original = level === 9;
        const image = original ? sheet : atlas.bootSheets[element]?.sheet;
        const frames = original ? atlas.boots[element][facing] : atlas.bootLevels[element][level][facing];
        if (!image) return;
        const index = Math.floor((timestamp - start) * SPEED_LINES_FPS / 1000) % frames.length;
        context.save();
        context.globalCompositeOperation = "screen";
        drawFrame(frames[index], motion.x, motion.y, 1, image);
        context.restore();
    }

    function drawBootFlash(timestamp, motion, boots) {
        if (boots?.atSpeed == null) return;
        const frames = atlas.skills.boots[boots.element];
        const index = Math.floor((timestamp - boots.atSpeed) / 100);
        if (!frames[index]) return;
        context.save();
        context.globalCompositeOperation = "screen";
        drawFrame(frames[index], motion.x, motion.y, 1, atlas.skills.sheet);
        context.restore();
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

    // The pointer atlas contains a dot followed by 32 indexed directions.
    // The dots travel on the same screen-space ray as a ranged attack.
    function drawDirection(motion) {
        const { sheet, pointer } = atlas.hud;
        const angle = Math.atan2(Math.sin(motion.heading) * PREVIEW_DEPTH, Math.cos(motion.heading));
        const dx = Math.cos(angle);
        const dy = Math.sin(angle);
        const frame = pointer[1 + (Math.round(-angle * 32 / TAU) + 32) % 32];
        // Keep the tip visible near the fixed preview's edges, where a scrolling
        // match camera would normally keep the player near the centre.
        const limitX = dx < 0 ? motion.x - 11 : width - 11 - motion.x;
        const limitY = dy < 0 ? motion.y - 11 : height - 11 - motion.y;
        const tip = Math.min(96, dx ? limitX / Math.abs(dx) : Infinity, dy ? limitY / Math.abs(dy) : Infinity);
        const point = (sprite, distance) => drawFrame(sprite, motion.x + dx * distance,
            motion.y + dy * distance, 1, sheet);
        context.save();
        context.globalCompositeOperation = "screen";
        for (let d = 45; d <= tip - 6; d += 15) point(pointer[0], d);
        point(frame, tip);
        context.restore();
    }

    // forest-hud contains the original gauge backgrounds and strips on row 25.
    // Adjacent rows overlap by one pixel. Crop the fill without rescaling the ends.
    function gaugePart(sourceX, x, y, w, h) {
        if (w > 0) context.drawImage(atlas.hud.sheet, sourceX, 25, w, h, x, y, w, h);
    }

    function drawVitals(actor, hp, maxHp, isPlayer, timestamp) {
        const x = Math.max(38, Math.min(width - 38, Math.round(actor.x)));
        const y = Math.min(height - (isPlayer ? 14 : 6), Math.round(actor.y + 32));
        const amount = (value, max, span) => Math.min(span, Math.max(0, Math.floor(span * value / max)));
        const fill = amount(hp, maxHp, 72);
        // The red segment behind a hit drains away independently of the actual HP.
        const trail = isPlayer ? playerTrail : goblinTrail;
        const fading = Math.floor(trail.width - (timestamp - trail.start) * HP_TRAIL_PX_PER_MS);
        gaugePart(0, x - 38, y, 76, 6);
        if (fading > fill) gaugePart(492, x - 36, y, fading, 6);
        gaugePart(hp / maxHp <= 0.3 ? 420 : 76, x - 36, y, fill, 6);
        if (isPlayer) {
            gaugePart(148, x - 35, y + 5, 70, 5);
            gaugePart(218, x - 33, y + 5, amount(playerMp, playerMaxMp, 66), 5);
            gaugePart(284, x - 35, y + 9, 70, 5);
            gaugePart(354, x - 33, y + 9, amount(playerBp, playerMaxBp, 66), 5);
        }
        return { x, y };
    }

    function drawEffects(timestamp, motion, guardCharacter, charging, boots) {
        drawBootFlash(timestamp, motion, boots);
        spells.draw(timestamp, motion, charging);
        for (const shot of projectiles) {
            const index = shotFrameIndex(shot, timestamp - shot.createdAt);
            const frame = shot.shot[index];
            context.globalAlpha = shot.ghost ? 0.55 : 1;
            context.globalCompositeOperation = shot.blend;
            drawFrame(frame, shot.x, shot.y, shot.scale);
        }
        context.globalAlpha = 1;
        for (const impact of impacts) {
            context.globalCompositeOperation = impact.blend;
            const frame = impact.frames[Math.floor((timestamp - impact.startedAt) / IMPACT_FRAME_MS)];
            drawFrame(frame, impact.x, impact.y - 8, Math.min(0.7, 104 / Math.max(frame[2], frame[3])), impact.image);
        }
        context.globalCompositeOperation = "source-over";
        const guardFrames = atlas.guards[guardCharacter];
        const guardFrame = guardFrames?.[Math.floor((timestamp - guardAt) / 82)];
        if (guardFrame) drawFrame(guardFrame, motion.x, motion.y - 2, spriteScale);

        const enemyBar = goblin.hp ? drawVitals(goblin, goblin.hp, goblin.maxHp, false, timestamp)
            : { x: goblin.x, y: goblin.y + 32 };
        const playerBar = drawVitals(motion, playerHp, playerMaxHp, true, timestamp);
        if (playerHp) drawDirection(motion);

        context.font = "bold 15px sans-serif";
        context.textAlign = "center";
        for (const { damage, startedAt, player, row } of damageLabels) {
            const age = (timestamp - startedAt) / 720;
            const bar = player ? playerBar : enemyBar;
            const x = bar.x + (row % 2 ? 10 : 0);
            const y = Math.max(13, bar.y - 5 - age * 26 - row * 17);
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
        beginCast, releaseSpell: spells.release,
        skills, setReceive, updateSkills, reset, spendResource, melee, fire, step, drawBackground, drawGround, drawGoblin, drawAttackEffect, drawEffects,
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
