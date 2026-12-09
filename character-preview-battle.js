import { PREVIEW_DEPTH } from "./character-preview-controls.js?v=5";

const TAU = 2 * Math.PI;
const DIRECTION_STEP = TAU / 8;
const GOBLIN_MAX_HP = 120;
const GOBLIN_MELEE_DAMAGE = 24;
export const PLAYER_RECOVERY_MS = 2200;
const GOBLIN_RECOVERY_MS = 1800;
const STRIKE_FRAME_MS = 82;
const SHOT_FRAME_MS = 45;
const IMPACT_FRAME_MS = 34;
const GOBLIN_REACH = 108;
const DEFAULT_RANGED = { range: 310, speed: 390 };
// These light sprites include a dark matte. Blend them into the scene,
// while leaving opaque projectiles, mines, and characters on source-over.
const GLOW_PROJECTILES = new Set([1, 2, 5, 6, 7, 9, 13, 14, 15, 17, 18, 19, 20, 21, 22]);
const SPECIAL_RANGED = {
    7: { range: 176, speed: 410, release: 0.48 },
    8: { range: 230, speed: 300, release: 0.76, arc: 45 },
    10: { release: 0.64 },
    11: { range: 250, speed: 270, release: 0.59, steering: 3.4 },
    12: { range: 106, release: 0.68, armingMs: 145, lifetimeMs: 950, radius: 28 },
    20: { range: 230, speed: 300, release: 0.76 },
    23: { range: 250, speed: 270, release: 0.59, arc: 45 },
};

function rangedProfile(character) {
    return SPECIAL_RANGED[character] ?? SPECIAL_RANGED[(character - 1) % 12 + 1] ?? DEFAULT_RANGED;
}

export function rangedReleaseFraction(character, frameCount) {
    return rangedProfile(character).release ?? 2 / frameCount;
}

function segmentHits(x, y, nextX, nextY, targetX, targetY, radius) {
    const dx = nextX - x;
    const dy = (nextY - y) / PREVIEW_DEPTH;
    const offsetX = targetX - x;
    const offsetY = (targetY - y) / PREVIEW_DEPTH;
    const lengthSquared = dx * dx + dy * dy;
    const t = lengthSquared > 0
        ? Math.min(1, Math.max(0, (offsetX * dx + offsetY * dy) / lengthSquared))
        : 0;
    return (offsetX - t * dx) ** 2 + (offsetY - t * dy) ** 2 <= radius ** 2;
}

function directionOf(dx, dy) {
    return (Math.round(-Math.atan2(dy / PREVIEW_DEPTH, dx) / DIRECTION_STEP) + 8) % 8;
}

export function createPreviewBattle(context, sheet, atlas, floor, attackSheet) {
    const goblin = { x: context.canvas.width * 0.72, y: 0, facing: 4, scale: 1, hp: GOBLIN_MAX_HP };
    let defeatedAt = -Infinity;
    let playerHp = 0;
    let playerMaxHp = 0;
    let playerMp = 0;
    let playerMaxMp = 1;
    let playerBp = 0;
    let playerMaxBp = 1;
    let damageLabels = [];
    let strikeStartedAt = -Infinity;
    let strikeApplied = false;
    let goblinHurtAt = -Infinity;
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

    function reset(y, scale, maxHp, resources = {}) {
        goblin.y = y;
        goblin.scale = scale;
        goblin.facing = 4;
        goblin.hp = GOBLIN_MAX_HP;
        playerHp = playerMaxHp = maxHp;
        playerMaxMp = Math.max(1, Number(resources.mp) || 1);
        playerMaxBp = Math.max(1, Number(resources.bp) || 1);
        playerMp = playerMaxMp;
        playerBp = playerMaxBp;
        defeatedAt = -Infinity;
        damageLabels = [];
        strikeStartedAt = goblinHurtAt = guardAt = -Infinity;
        strikeApplied = false;
        nextBootAt = 0;
        projectiles = [];
        impacts = [];
        footsteps = [];
    }

    function spendResource(type, amount) {
        const cost = Math.max(0, Number(amount) || 0);
        if (type === "mp") { if (playerMp < cost) return false; playerMp -= cost; }
        if (type === "bp") { if (playerBp < cost) return false; playerBp -= cost; }
        return true;
    }

    function hitGoblin(timestamp, damage) {
        goblin.hp = Math.max(0, goblin.hp - damage);
        damageLabels.push({ damage, startedAt: timestamp, player: false });
        if (!goblin.hp) defeatedAt = timestamp;
        goblinHurtAt = timestamp;
        const strikeElapsed = timestamp - strikeStartedAt;
        if (!goblin.hp || strikeElapsed < 3 * STRIKE_FRAME_MS) strikeStartedAt = -Infinity;
    }

    function melee(timestamp, motion, character, frameIndex, damage) {
        const attack = atlas.melee[character]?.[frameIndex];
        if (!attack || !goblin.hp) return false;
        const [left, top, right, bottom] = attack;
        const [goblinLeft, goblinTop, goblinRight, goblinBottom] = atlas.goblin.body[goblin.facing];
        const x = (goblin.x - motion.x) / goblin.scale;
        const y = (goblin.y - motion.y) / goblin.scale;
        if (right < x + goblinLeft || left > x + goblinRight
            || bottom < y + goblinTop || top > y + goblinBottom) return false;
        hitGoblin(timestamp, damage);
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
        if (frames?.length) impacts.push({ startedAt: timestamp, frames, image });
    }

    function fire(timestamp, motion, facing, character, scale, damage, speedMultiplier = 1) {
        const profile = atlas.projectiles[character];
        if (!profile) return;
        const angle = -facing * DIRECTION_STEP;
        const dx = Math.cos(angle);
        const dy = Math.sin(angle);
        const rules = rangedProfile(character);
        const offset = profile.areaFrames ? 0 : rules.armingMs ? rules.range : 15 * scale;
        const x = motion.x + dx * offset;
        const y = motion.y + dy * offset * PREVIEW_DEPTH;
        projectiles.push({
            x, y, originX: x, originY: y, angle, drawAngle: angle, distance: 0,
            createdAt: timestamp, damage, rules, scale, speedMultiplier, ...profile,
            glow: GLOW_PROJECTILES.has(character),
        });
    }

    function advanceEffects(timestamp, delta, turn) {
        projectiles = projectiles.filter((shot) => {
            const { rules, createdAt } = shot;
            const age = timestamp - createdAt;
            if (shot.areaFrames) {
                const index = Math.floor(age / SHOT_FRAME_MS);
                if (index >= shot.shot.length) return false;
                const area = shot.areaFrames[index];
                if (area && goblin.hp && !shot.hit) {
                    const [left, top, right, bottom] = area;
                    const x = (goblin.x - shot.x) / shot.scale;
                    const y = (goblin.y - shot.y) / shot.scale;
                    if (x >= left && x <= right && y >= top && y <= bottom) {
                        hitGoblin(timestamp, shot.damage);
                        addImpact(timestamp, shot.impact);
                        shot.hit = true;
                    }
                }
                return true;
            }
            let nextX = shot.x;
            let nextY = shot.y;
            if (rules.armingMs) {
                if (age >= rules.lifetimeMs) return false;
                if (age < rules.armingMs) return true;
            } else {
                const distance = Math.min(rules.range - shot.distance, rules.speed * shot.speedMultiplier * delta);
                shot.distance += distance;
                if (rules.arc) {
                    const offset = Math.sin(Math.PI * shot.distance / rules.range) * rules.arc;
                    const dx = Math.cos(shot.angle);
                    const dy = Math.sin(shot.angle);
                    nextX = shot.originX + dx * shot.distance - dy * offset;
                    nextY = shot.originY + (dy * shot.distance + dx * offset) * PREVIEW_DEPTH;
                    if (distance > 0) shot.drawAngle = Math.atan2((nextY - shot.y) / PREVIEW_DEPTH, nextX - shot.x);
                } else {
                    shot.angle += (rules.steering || 0) * turn * delta;
                    shot.drawAngle = shot.angle;
                    nextX += Math.cos(shot.angle) * distance;
                    nextY += Math.sin(shot.angle) * distance * PREVIEW_DEPTH;
                }
            }
            const radius = (rules.radius ?? 19) * goblin.scale;
            if (goblin.hp && segmentHits(shot.x, shot.y, nextX, nextY, goblin.x, goblin.y, radius)) {
                hitGoblin(timestamp, shot.damage);
                addImpact(timestamp, shot.impact);
                return false;
            }
            shot.x = nextX;
            shot.y = nextY;
            return Boolean(rules.armingMs) || shot.distance < rules.range;
        });
        impacts = impacts.filter(({ startedAt, frames }) => timestamp - startedAt < frames.length * IMPACT_FRAME_MS);
        damageLabels = damageLabels.filter(({ startedAt }) => timestamp - startedAt < 720);
    }

    function step(timestamp, delta, motion, guarding, turn = 0) {
        playerMp = Math.min(playerMaxMp, playerMp + delta * playerMaxMp * 0.035);
        playerBp = Math.min(playerMaxBp, playerBp + delta * playerMaxBp * 0.05);
        if (!goblin.hp && timestamp - defeatedAt >= GOBLIN_RECOVERY_MS) {
            goblin.hp = GOBLIN_MAX_HP;
            goblinHurtAt = -Infinity;
            strikeStartedAt = timestamp - 7 * STRIKE_FRAME_MS;
        }
        advanceEffects(timestamp, delta, turn);
        if (!goblin.hp || !playerHp) return null;
        const dx = motion.x - goblin.x;
        const dy = motion.y - goblin.y;
        if (timestamp - strikeStartedAt < 3 * STRIKE_FRAME_MS || timestamp - strikeStartedAt >= 7 * STRIKE_FRAME_MS) {
            if (dx || dy) goblin.facing = directionOf(dx, dy);
        }
        const strikeElapsed = timestamp - strikeStartedAt;
        if (strikeElapsed >= 3 * STRIKE_FRAME_MS && strikeElapsed < 7 * STRIKE_FRAME_MS && !strikeApplied) {
            strikeApplied = true;
            const [left, top, right, bottom] = atlas.goblin.impact[goblin.facing].map((offset) => offset * goblin.scale);
            if (dx < left - 10 || dx > right + 10 || dy < top - 13 || dy > bottom + 13) return null;
            const facesGoblin = -dx * Math.cos(motion.heading) - dy * Math.sin(motion.heading) / PREVIEW_DEPTH;
            if (guarding && facesGoblin >= Math.hypot(dx, dy / PREVIEW_DEPTH) * 0.35) {
                guardAt = timestamp;
                return "defense";
            }
            playerHp = Math.max(0, playerHp - GOBLIN_MELEE_DAMAGE);
            damageLabels.push({ damage: GOBLIN_MELEE_DAMAGE, startedAt: timestamp, player: true });
            return playerHp ? "wounded" : "defeated";
        }
        const close = Math.hypot(dx, dy / PREVIEW_DEPTH) <= GOBLIN_REACH * goblin.scale;
        if (close && strikeElapsed >= 1150 && timestamp - goblinHurtAt >= 250) {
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
        const hurt = timestamp - goblinHurtAt;
        const attack = timestamp - strikeStartedAt;
        const frames = atlas.goblin;
        const frame = !goblin.hp ? frames.defeated[Math.min(2, Math.floor((timestamp - defeatedAt) / 105))]
            : hurt < 250 ? frames.hurt[Math.min(1, Math.floor(hurt / 125))]
            : attack < 7 * STRIKE_FRAME_MS ? frames.strike[Math.floor(attack / STRIKE_FRAME_MS)]
            : frames.idle[Math.floor(timestamp / 310) % frames.idle.length];
        drawFrame(frame[goblin.facing], goblin.x, goblin.y, goblin.scale);
    }

    function drawEffects(timestamp, motion, guardCharacter) {
        for (const shot of projectiles) {
            const timeIndex = Math.floor((timestamp - shot.createdAt) / SHOT_FRAME_MS);
            // Tornado sheets repeat six travel poses. The final three frames are a separate end pose.
            const repeat = shot.shot.length === 40 ? 6 : shot.shot.length;
            const index = shot.shot.length === 16
                ? (Math.round(-shot.drawAngle * 16 / TAU) + 16) % 16
                : timeIndex % repeat;
            const frame = shot.shot[index];
            context.globalCompositeOperation = shot.glow ? "screen" : "source-over";
            if (shot.areaFrames) drawFrame(frame, shot.x, shot.y, shot.scale);
            else drawFrame(frame, shot.x, shot.y - 9, Math.min(0.82, 64 / Math.max(frame[2], frame[3])));
        }
        context.globalCompositeOperation = "screen";
        for (const impact of impacts) {
            const frame = impact.frames[Math.floor((timestamp - impact.startedAt) / IMPACT_FRAME_MS)];
            drawFrame(frame, goblin.x, goblin.y - 8, Math.min(0.7, 104 / Math.max(frame[2], frame[3])), impact.image);
        }
        context.globalCompositeOperation = "source-over";
        const guardFrames = atlas.guards[guardCharacter];
        const guardFrame = guardFrames?.[Math.floor((timestamp - guardAt) / 82)];
        if (guardFrame) drawFrame(guardFrame, motion.x, motion.y - 2, goblin.scale);

        const barX = Math.round(goblin.x - 24);
        // The web match anchors the enemy HP bar to the same foot baseline as
        // the player HUD, rather than to the sprite's head or body bounds.
        const barY = Math.round(goblin.y + 27 * goblin.scale);
        if (goblin.hp) {
            context.fillStyle = "#111613";
            context.fillRect(barX - 1, barY - 1, 50, 6);
            context.fillStyle = "#803530";
            context.fillRect(barX, barY, 48, 4);
            context.fillStyle = goblin.hp / GOBLIN_MAX_HP <= 0.3 ? "#f2a23a" : "#75c46b";
            context.fillRect(barX, barY, Math.ceil(48 * goblin.hp / GOBLIN_MAX_HP), 4);
        }
        const playerBarX = Math.min(context.canvas.width - 51, Math.max(3, Math.round(motion.x - 24)));
        const playerBarY = Math.round(motion.y + 27 * goblin.scale);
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
        for (const { damage, startedAt, player } of damageLabels) {
            const age = (timestamp - startedAt) / 720;
            const x = player ? playerBarX + 24 : goblin.x;
            const y = Math.max(13, (player ? playerBarY : barY) - 5 - age * 26);
            context.globalAlpha = 1 - age;
            context.lineWidth = 3;
            context.strokeStyle = "#38281c";
            context.fillStyle = player ? "#f79b92" : "#ffe5a0";
            context.strokeText(String(damage), x, y);
            context.fillText(String(damage), x, y);
        }
        context.globalAlpha = 1;
    }

    return {
        reset, spendResource, melee, fire, step, drawBackground, drawGround, drawGoblin, drawAttackEffect, drawEffects,
        get y() { return goblin.y; },
        get playerHp() { return playerHp; },
        get playerMaxHp() { return playerMaxHp; },
        get playerMp() { return playerMp; },
        get playerMaxMp() { return playerMaxMp; },
        get playerBp() { return playerBp; },
        get playerMaxBp() { return playerMaxBp; },
    };
}
