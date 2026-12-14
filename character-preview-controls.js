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
    let touch = null;
    return {
        bindTouch(source) {
            touch = source;
        },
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
            touch?.clear();
        },
        takeFrame() {
            const block = held.has("ArrowDown") || held.has("Space") || touch?.blocking;
            const keyboardMove = held.has("ArrowLeft") || held.has("ArrowRight") || held.has("ArrowUp") || held.has("KeyA");
            const touchHeading = keyboardMove || block ? null : touch?.heading ?? null;
            const frame = {
                x: Number(held.has("ArrowRight")) - Number(held.has("ArrowLeft")),
                y: held.has("ArrowUp") || touchHeading !== null ? -1 : 0,
                run: Number(held.has("KeyA") || (touchHeading !== null && touch.run)),
                buttons: buttons | (touch?.buttons ?? 0),
                blockHeld: block ? 1 : 0,
                rotate: 1,
                touchHeading
            };
            buttons = 0;
            if (touch) touch.buttons = 0;
            return frame;
        }
    };
}

// World units are independent of the visible bounds of each character's sheet.
export const PREVIEW_DEPTH = 0.64;

// Keep pointer presses independent from physical keys, including a held guard.
export function bindPreviewTouch(canvas, controls, input, beforeInput) {
    const pressed = new Map();
    let stick = null;
    const touch = { heading: null, run: false, buttons: 0, blocking: false, clear };
    input.bindTouch(touch);

    function releaseStick() {
        stick = null;
        touch.heading = null;
        touch.run = false;
    }

    function clear() {
        releaseStick();
        for (const button of pressed.values()) button.classList.remove("is-pressed");
        pressed.clear();
        touch.buttons = 0;
        touch.blocking = false;
    }

    function press(event) {
        if (event.button !== 0) return;
        const target = event.currentTarget;
        if (target === canvas) {
            const bounds = canvas.getBoundingClientRect();
            if (stick || event.pointerType === "mouse" || event.clientX - bounds.left >= bounds.width * 0.6) return;
        }
        event.preventDefault();
        canvas.focus({ preventScroll: true });
        beforeInput();
        if (event.isTrusted) target.setPointerCapture(event.pointerId);
        if (target === canvas) {
            stick = { id: event.pointerId, x: event.clientX, y: event.clientY };
        } else {
            const key = target.dataset.previewKey;
            if (![...pressed.values()].includes(target)) touch.buttons |= buttonByKey.get(key);
            if (key === "Space") touch.blocking = true;
            pressed.set(event.pointerId, target);
            target.classList.add("is-pressed");
        }
    }

    function move(event) {
        if (stick?.id !== event.pointerId) return;
        beforeInput();
        if (!stick) return; // The simulation can reset while advancing.
        const dx = event.clientX - stick.x;
        const dy = event.clientY - stick.y;
        // Distances are in CSS pixels. Only the heading needs world projection.
        const distance = Math.hypot(dx, dy);
        const angle = Math.atan2(dy / PREVIEW_DEPTH, dx);
        touch.heading = distance > 12 ? (angle < 0 ? angle + 2 * Math.PI : angle) : null;
        touch.run = distance > 70;
    }

    function release(event) {
        const id = event.pointerId;
        if (stick?.id !== id && !pressed.has(id)) return;
        beforeInput();
        if (stick?.id === id) return releaseStick();
        const button = pressed.get(id);
        pressed.delete(id);
        if (!button || [...pressed.values()].includes(button)) return;
        const key = button.dataset.previewKey;
        if (key === "Space") touch.blocking = false;
        if (event.type !== "pointerup") touch.buttons &= ~buttonByKey.get(key);
        button.classList.remove("is-pressed");
    }

    for (const target of [canvas, ...controls.querySelectorAll("[data-preview-key]")]) {
        target.addEventListener("pointerdown", press);
        target.addEventListener("pointerup", release);
        target.addEventListener("pointercancel", release);
        target.addEventListener("lostpointercapture", release);
    }
    controls.addEventListener("click", (event) => {
        // Keyboard and assistive technology can activate a button without a pointer.
        if (event.detail !== 0) return;
        const code = event.target.closest("[data-preview-key]")?.dataset.previewKey;
        if (!code) return;
        canvas.focus({ preventScroll: true });
        beforeInput();
        touch.buttons |= buttonByKey.get(code);
    });
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("blur", clear);
    window.addEventListener("blur", clear);
    return clear;
}

const RAD = Math.PI / 180;
// MatchPlayer deceleration in world units per second squared.
const groundBrake = 270;
const airBrake = 84;

export function advancePreviewGuard(motion, heading, previousElapsed, elapsed, duration, bounds) {
    const progress = (time) => 1 - (1 - Math.min(1, Math.max(0, time / duration))) ** 2;
    const step = 8 * (progress(elapsed) - progress(previousElapsed));
    motion.x = Math.min(bounds.maxX, Math.max(bounds.minX, motion.x - Math.cos(heading) * step));
    motion.y = Math.min(bounds.maxY, Math.max(bounds.minY, motion.y - Math.sin(heading) * PREVIEW_DEPTH * step));
}

export function advancePreviewMotion(motion, input, stats, bounds, delta) {
    const angularTarget = input.turn * stats.turnRate;
    const angularStep = delta * (input.turn ? stats.turnAcceleration : stats.flyer ? 720 : 800);
    motion.rotation += Math.max(-angularStep, Math.min(angularStep, angularTarget - motion.rotation));
    motion.heading = (motion.heading + motion.rotation * RAD * delta + 2 * Math.PI) % (2 * Math.PI);

    const speed = (input.run ? stats.runSpeed : stats.walkSpeed) * input.throttle;
    const acceleration = input.run ? stats.runAcceleration : stats.walkAcceleration;
    // Limit acceleration in the unprojected plane so a diagonal doesn't accelerate faster.
    const dx = Math.cos(motion.heading) * speed - motion.vx;
    const dy = Math.sin(motion.heading) * speed - motion.vy / PREVIEW_DEPTH;
    const distance = Math.hypot(dx, dy);
    // Integrate only until the target speed is reached. Releasing the key
    // keeps the old travel vector, even while the character continues turning.
    const easingOff = Math.hypot(motion.vx, motion.vy / PREVIEW_DEPTH) > Math.abs(speed);
    const rate = easingOff ? (stats.flyer ? airBrake : groundBrake) : acceleration;
    const duration = distance ? Math.min(delta, distance / rate) : 0;
    const fraction = distance ? Math.min(1, rate * delta / distance) : 0;
    const changeX = dx * fraction;
    const changeY = dy * fraction * PREVIEW_DEPTH;
    motion.vx += changeX;
    motion.vy += changeY;

    const x = motion.x + motion.vx * delta - changeX * duration * 0.5;
    const y = motion.y + motion.vy * delta - changeY * duration * 0.5;
    motion.x = Math.min(bounds.maxX, Math.max(bounds.minX, x));
    motion.y = Math.min(bounds.maxY, Math.max(bounds.minY, y));
    if (motion.x !== x) motion.vx = 0;
    if (motion.y !== y) motion.vy = 0;
}
