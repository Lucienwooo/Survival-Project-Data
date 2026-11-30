import { PREVIEW_DEPTH } from "./character-preview-controls.js?v=3";

const TAU = 2 * Math.PI;
const DIRECTION_STEP = TAU / 8;
const GOBLIN_SCALE = 0.72;
const STRIKE_FRAME_MS = 82;
const GOBLIN_REACH = 78;
const PROJECTILE_RANGE = 310;
const PROJECTILE_SPEED = 390;

function directionOf(dx, dy) {
    return (Math.round(-Math.atan2(dy / PREVIEW_DEPTH, dx) / DIRECTION_STEP) + 8) % 8;
}

export function createPreviewBattle(context, sheet, atlas) {
    const goblin = { x: context.canvas.width * 0.72, y: 0, facing: 4 };
    let strikeStartedAt = -Infinity;
    let strikeApplied = false;
    let goblinHurtAt = -Infinity;
    let guardAt = -Infinity;
    let nextBootAt = 0;
    let projectiles = [];
    let impacts = [];
    let footsteps = [];

    function drawFrame(frame, x, y, scale) {
        const [left, top, width, height, anchorX, anchorY] = frame;
        context.drawImage(sheet, left, top, width, height,
            Math.round(x - anchorX * scale), Math.round(y - anchorY * scale),
            Math.round(width * scale), Math.round(height * scale));
    }

    function reset(y) {
        goblin.y = y;
        goblin.facing = 4;
        strikeStartedAt = goblinHurtAt = guardAt = -Infinity;
        strikeApplied = false;
        nextBootAt = 0;
        projectiles = [];
        impacts = [];
        footsteps = [];
    }

    function hitGoblin(timestamp) {
        goblinHurtAt = timestamp;
        const strikeElapsed = timestamp - strikeStartedAt;
        if (strikeElapsed < 3 * STRIKE_FRAME_MS) strikeStartedAt = -Infinity;
    }

    function melee(timestamp, motion, facing, scale) {
        const angle = -facing * DIRECTION_STEP;
        const x = goblin.x - motion.x;
        const y = (goblin.y - motion.y) / PREVIEW_DEPTH;
        const distance = Math.hypot(x, y);
        if (distance <= Math.max(64, scale * 94)
            && x * Math.cos(angle) + y * Math.sin(angle) >= distance * 0.58) hitGoblin(timestamp);
    }

    function fire(timestamp, motion, facing, character, scale) {
        const profile = atlas.projectiles[character];
        if (!profile) return;
        const angle = -facing * DIRECTION_STEP;
        const dx = Math.cos(angle);
        const dy = Math.sin(angle);
        const offset = 15 * scale;
        projectiles.push({
            x: motion.x + dx * offset, y: motion.y + dy * offset * PREVIEW_DEPTH,
            dx, dy, facing, distance: 0, createdAt: timestamp, ...profile,
        });
    }

    function advanceEffects(timestamp, delta) {
        projectiles = projectiles.filter((shot) => {
            const x = goblin.x - shot.x;
            const y = (goblin.y - shot.y) / PREVIEW_DEPTH;
            const along = x * shot.dx + y * shot.dy;
            const across = Math.abs(x * shot.dy - y * shot.dx);
            const next = Math.min(PROJECTILE_RANGE, shot.distance + PROJECTILE_SPEED * delta);
            if (across < 19 && along >= shot.distance - 11 && along <= next + 11) {
                hitGoblin(timestamp);
                impacts.push({ startedAt: timestamp, frames: shot.impact });
                return false;
            }
            shot.distance = next;
            return next < PROJECTILE_RANGE;
        });
        impacts = impacts.filter(({ startedAt, frames }) => timestamp - startedAt < frames.length * 34);
    }

    function step(timestamp, delta, motion, guarding) {
        advanceEffects(timestamp, delta);
        const dx = motion.x - goblin.x;
        const dy = motion.y - goblin.y;
        if (timestamp - strikeStartedAt < 3 * STRIKE_FRAME_MS || timestamp - strikeStartedAt >= 7 * STRIKE_FRAME_MS) {
            if (dx || dy) goblin.facing = directionOf(dx, dy);
        }
        const strikeElapsed = timestamp - strikeStartedAt;
        if (strikeElapsed >= 3 * STRIKE_FRAME_MS && strikeElapsed < 7 * STRIKE_FRAME_MS && !strikeApplied) {
            strikeApplied = true;
            const [left, top, right, bottom] = atlas.goblin.impact[goblin.facing].map((offset) => offset * GOBLIN_SCALE);
            if (dx < left - 10 || dx > right + 10 || dy < top - 13 || dy > bottom + 13) return null;
            const facesGoblin = -dx * Math.cos(motion.heading) - dy * Math.sin(motion.heading) / PREVIEW_DEPTH;
            if (guarding && facesGoblin >= Math.hypot(dx, dy / PREVIEW_DEPTH) * 0.35) {
                guardAt = timestamp;
                return "defense";
            }
            return "wounded";
        }
        const close = Math.hypot(dx, dy / PREVIEW_DEPTH) <= GOBLIN_REACH;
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
        const frame = hurt < 250 ? frames.hurt[Math.min(1, Math.floor(hurt / 125))]
            : attack < 7 * STRIKE_FRAME_MS ? frames.strike[Math.floor(attack / STRIKE_FRAME_MS)]
            : frames.idle[Math.floor(timestamp / 310) % frames.idle.length];
        drawFrame(frame[goblin.facing], goblin.x, goblin.y, GOBLIN_SCALE);
    }

    function drawEffects(timestamp, motion) {
        for (const shot of projectiles) {
            const timeIndex = Math.floor((timestamp - shot.createdAt) / 45);
            const index = shot.shot.length === 16 ? shot.facing * 2 : timeIndex % shot.shot.length;
            const frame = shot.shot[index];
            drawFrame(frame, shot.x + shot.dx * shot.distance,
                shot.y + shot.dy * shot.distance * PREVIEW_DEPTH - 9,
                Math.min(0.82, 64 / Math.max(frame[2], frame[3])));
        }
        for (const impact of impacts) {
            const frame = impact.frames[Math.floor((timestamp - impact.startedAt) / 34)];
            drawFrame(frame, goblin.x, goblin.y - 8, Math.min(0.7, 104 / Math.max(frame[2], frame[3])));
        }
        if (timestamp - guardAt < 180) {
            context.beginPath();
            context.ellipse(motion.x + Math.cos(motion.heading) * 17,
                motion.y + Math.sin(motion.heading) * 13 - 9, 14, 15, motion.heading, -1.25, 1.25);
            context.lineWidth = 3;
            context.strokeStyle = "#a4edff";
            context.stroke();
        }
    }

    return { reset, melee, fire, step, drawGround, drawGoblin, drawEffects, get y() { return goblin.y; } };
}
