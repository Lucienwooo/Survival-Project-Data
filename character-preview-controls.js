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

// World units are independent of the visible bounds of each character's sheet.
export const PREVIEW_DEPTH = 0.64;
const RAD = Math.PI / 180;
const turnBrake = 800;
const brake = 270;

export function advancePreviewGuard(motion, heading, previousElapsed, elapsed, duration, bounds) {
    const progress = (time) => 1 - (1 - Math.min(1, Math.max(0, time / duration))) ** 2;
    const step = 8 * (progress(elapsed) - progress(previousElapsed));
    motion.x = Math.min(bounds.maxX, Math.max(bounds.minX, motion.x - Math.cos(heading) * step));
    motion.y = Math.min(bounds.maxY, Math.max(bounds.minY, motion.y - Math.sin(heading) * PREVIEW_DEPTH * step));
}

export function advancePreviewMotion(motion, input, stats, bounds, delta) {
    const angularTarget = input.turn * stats.turnRate;
    const angularStep = delta * (input.turn ? stats.turnAcceleration : turnBrake);
    motion.rotation += Math.max(-angularStep, Math.min(angularStep, angularTarget - motion.rotation));
    motion.heading = (motion.heading + motion.rotation * RAD * delta + 2 * Math.PI) % (2 * Math.PI);

    const speed = (input.run ? stats.runSpeed : stats.walkSpeed) * input.throttle;
    const acceleration = input.run ? stats.runAcceleration : stats.walkAcceleration;
    // Limit acceleration in the unprojected plane so a diagonal doesn't accelerate faster.
    const dx = Math.cos(motion.heading) * speed - motion.vx;
    const dy = Math.sin(motion.heading) * speed - motion.vy / PREVIEW_DEPTH;
    const distance = Math.hypot(dx, dy);
    const step = (input.throttle ? acceleration : brake) * delta;
    const fraction = distance > step ? step / distance : 1;
    motion.vx += dx * fraction;
    motion.vy += dy * fraction * PREVIEW_DEPTH;

    const x = motion.x + motion.vx * delta;
    const y = motion.y + motion.vy * delta;
    motion.x = Math.min(bounds.maxX, Math.max(bounds.minX, x));
    motion.y = Math.min(bounds.maxY, Math.max(bounds.minY, y));
    if (motion.x !== x) motion.vx = 0;
    if (motion.y !== y) motion.vy = 0;
}
