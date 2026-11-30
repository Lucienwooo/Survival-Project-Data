// KB2 input contract from the captured web match. The preview owns motion and rendering.
export const KB2_BUTTON = Object.freeze({
    melee: 1, ranged: 2, block: 4, magic: 8, scroll1: 16, scroll2: 32, scroll3: 64
});

const buttonByKey = new Map([
    ["KeyS", KB2_BUTTON.melee], ["KeyD", KB2_BUTTON.ranged],
    ["ArrowDown", KB2_BUTTON.block], ["Space", KB2_BUTTON.block],
    ["KeyR", KB2_BUTTON.magic], ["KeyQ", KB2_BUTTON.scroll1],
    ["KeyW", KB2_BUTTON.scroll2], ["KeyE", KB2_BUTTON.scroll3]
]);
const movementKeys = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "KeyA"]);

export function createKB2Input() {
    const held = new Set();
    let buttons = 0;
    return {
        keyDown(code) {
            if (!movementKeys.has(code) && !buttonByKey.has(code)) return false;
            if (!held.has(code)) buttons |= buttonByKey.get(code) ?? 0;
            held.add(code);
            return true;
        },
        keyUp(code) {
            return held.delete(code);
        },
        clear() {
            held.clear();
            buttons = 0;
        },
        takeFrame() {
            const frame = {
                x: Number(held.has("ArrowRight")) - Number(held.has("ArrowLeft")),
                y: held.has("ArrowUp") ? -1 : 0,
                run: Number(held.has("KeyA")),
                buttons,
                blockHeld: Number(held.has("ArrowDown") || held.has("Space")),
                rotate: 1
            };
            buttons = 0;
            return frame;
        }
    };
}


// Project world motion onto the shallower vertical axis of the preview.
export const PREVIEW_DEPTH = 0.64;

const RUN_MULTIPLIER = 1.65;

function previewWalkSpeed(speedRating) {
    return 64 + speedRating * 17;
}

export function previewMeleeMotionMultiplier(motion, speedRating) {
    const speed = Math.hypot(motion.vx, motion.vy / PREVIEW_DEPTH);
    const baseRunSpeed = previewWalkSpeed(speedRating) * RUN_MULTIPLIER;
    return 1 + 0.2 * speed / baseRunSpeed;
}

export function advancePreviewMotion(motion, input, stats, bounds, delta) {
    const turnRate = 3.8 + Math.max(0, stats.turn) * 0.6;
    motion.heading = (motion.heading + input.turn * turnRate * delta + 2 * Math.PI) % (2 * Math.PI);
    const speed = previewWalkSpeed(stats.speed) * stats.speedMultiplier * (input.run ? RUN_MULTIPLIER : 1);
    const targetSpeed = speed * input.throttle;
    const acceleration = (7 + stats.acceleration * 2) * stats.accelerationMultiplier;
    const response = 1 - Math.exp(-(input.throttle ? acceleration : 7) * delta);
    motion.vx += (Math.cos(motion.heading) * targetSpeed - motion.vx) * response;
    motion.vy += (Math.sin(motion.heading) * targetSpeed * PREVIEW_DEPTH - motion.vy) * response;

    const x = motion.x + motion.vx * delta;
    const y = motion.y + motion.vy * delta;
    motion.x = Math.min(bounds.maxX, Math.max(bounds.minX, x));
    motion.y = Math.min(bounds.maxY, Math.max(bounds.minY, y));
    if (motion.x !== x) motion.vx = 0;
    if (motion.y !== y) motion.vy = 0;
}
