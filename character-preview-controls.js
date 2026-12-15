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
export function bindPreviewTouch(canvas, controls, input, beforeInput, pickMagic) {
    const pad = controls.parentElement.querySelector(".preview-stick");
    const pressed = new Map();
    let stick = null;
    const touch = { heading: null, run: false, buttons: 0, blocking: false, clear };
    input.bindTouch(touch);

    function releaseStick() {
        if (stick) {
            pad.classList.remove("is-active", "is-running");
            pad.style.removeProperty("left");
            pad.style.removeProperty("top");
            pad.style.removeProperty("--dx");
            pad.style.removeProperty("--dy");
        }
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
        const steering = target === canvas || target === pad;
        const key = target.dataset.previewKey;
        const bounds = canvas.getBoundingClientRect();
        if (steering && (stick || (target === canvas && (event.pointerType === "mouse"
            || event.clientX - bounds.left >= bounds.width * 0.6)))) return;
        event.preventDefault();
        canvas.focus({ preventScroll: true });
        beforeInput();
        // Do not open a dialog under the finger. Its options would receive the same tap.
        if (key === "KeyR" && pickMagic(target, false)) return;
        if (event.isTrusted) target.setPointerCapture(event.pointerId);
        if (steering) {
            const stage = pad.parentElement.getBoundingClientRect();
            const radius = pad.offsetWidth / 2;
            // Preserve a full thumb stroke even at the edge of a small portrait screen.
            const clamp = (value, limit) => Math.max(radius, Math.min(value, limit - radius));
            const scale = Math.max(0.6, Math.min(1, bounds.width / canvas.width));
            stick = { id: event.pointerId, x: event.clientX, y: event.clientY,
                walk: 12 * scale, run: 70 * scale, radius: radius * 0.59 };
            pad.style.left = clamp(stick.x - stage.left, stage.width) + "px";
            pad.style.top = clamp(stick.y - stage.top, stage.height) + "px";
            pad.classList.add("is-active");
        } else {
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
        const distance = Math.hypot(dx, dy);
        const angle = Math.atan2(dy, dx);
        touch.heading = distance > stick.walk ? (angle < 0 ? angle + 2 * Math.PI : angle) : null;
        touch.run = distance > stick.run;
        const scale = stick.radius / Math.max(distance, stick.run);
        pad.style.setProperty("--dx", dx * scale + "px");
        pad.style.setProperty("--dy", dy * scale + "px");
        pad.classList.toggle("is-running", touch.run);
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

    for (const target of [canvas, pad, ...controls.querySelectorAll("[data-preview-key]")]) {
        target.addEventListener("pointerdown", press);
        target.addEventListener("pointerup", release);
        target.addEventListener("pointercancel", release);
        target.addEventListener("lostpointercapture", release);
    }
    controls.addEventListener("click", (event) => {
        const target = event.target.closest("[data-preview-key]");
        const code = target?.dataset.previewKey;
        if (code === "KeyR" && pickMagic(target)) return;
        // Keyboard and assistive technology can activate a button without a pointer.
        if (!code || event.detail !== 0) return;
        canvas.focus({ preventScroll: true });
        beforeInput();
        touch.buttons |= buttonByKey.get(code);
    });
    canvas.addEventListener("pointermove", move);
    pad.addEventListener("pointermove", move);
    canvas.addEventListener("blur", clear);
    window.addEventListener("blur", clear);
    return clear;
}

const RAD = Math.PI / 180;
// MatchPlayer deceleration in world units per second squared.
const groundBrake = 270;
const airBrake = 84;

// Integrate up to the instant the target speed is reached, including a partial final tick.
function integrateSpeed(start, target, rate, delta) {
    const change = target - start;
    const reached = Math.abs(change) <= rate * delta;
    const end = reached ? target : start + Math.sign(change) * rate * delta;
    const ramp = reached && rate ? Math.abs(change) / rate : delta;
    return [end, end * delta + (start - end) * ramp * 0.5];
}

// Preview tuning: keep the ground/air brake at low speeds and add about 5% drag
// per 60 Hz tick at unboosted run speed. Integrate dv/dt = -brake - drag*v²
// exactly so a boot boost does not carry a flyer across the whole preview on release.
function coast(speed, brake, baseRunSpeed, delta) {
    if (!speed || !baseRunSpeed) return integrateSpeed(speed, 0, brake, delta);
    const drag = 3 / baseRunSpeed;
    const scale = Math.sqrt(brake / drag);
    const phase = Math.atan(speed / scale) - delta * drag * scale;
    const end = phase > 0 ? scale * Math.tan(phase) : 0;
    const distance = Math.log1p((speed * speed - end * end) / (scale * scale + end * end)) / (2 * drag);
    return [end, distance];
}

export function advancePreviewGuard(motion, heading, previousElapsed, elapsed, duration, bounds) {
    const progress = (time) => 1 - (1 - Math.min(1, Math.max(0, time / duration))) ** 2;
    const step = 8 * (progress(elapsed) - progress(previousElapsed));
    motion.x = Math.min(bounds.maxX, Math.max(bounds.minX, motion.x - Math.cos(heading) * step));
    motion.y = Math.min(bounds.maxY, Math.max(bounds.minY, motion.y - Math.sin(heading) * PREVIEW_DEPTH * step));
}

export function advancePreviewMotion(motion, input, stats, bounds, delta) {
    const [rotation, angle] = integrateSpeed(motion.rotation, input.turn * stats.turnRate,
        input.turn ? stats.turnAcceleration : stats.flyer ? 720 : 800, delta);
    motion.rotation = rotation;
    motion.heading = (motion.heading + angle * RAD + 2 * Math.PI) % (2 * Math.PI);

    // MatchPlayer records travel heading independently from facing. Coast along the
    // previous heading on release. While steering, accelerate along the commanded axis.
    const vx = motion.vx;
    const vy = motion.vy / PREVIEW_DEPTH;
    let speed = Math.hypot(vx, vy);
    let ux = speed ? vx / speed : 0;
    let uy = speed ? vy / speed : 0;
    let target = 0;
    let rate = stats.flyer ? airBrake : groundBrake;
    if (input.throttle) {
        ux = Math.cos(motion.heading) * input.throttle;
        uy = Math.sin(motion.heading) * input.throttle;
        // Only remove the blocked component so the character can slide along an edge.
        if ((motion.x <= bounds.minX && ux < 0) || (motion.x >= bounds.maxX && ux > 0)) ux = 0;
        if ((motion.y <= bounds.minY && uy < 0) || (motion.y >= bounds.maxY && uy > 0)) uy = 0;
        const length = Math.hypot(ux, uy);
        ux /= length || 1;
        uy /= length || 1;
        const running = input.run && input.throttle > 0;
        target = length * (running ? stats.runSpeed : stats.walkSpeed);
        rate = running ? stats.runAcceleration : stats.walkAcceleration;
        // Reversing starts from rest. Neither walking nor backing up inherits boot speed.
        speed = Math.min(target, Math.max(0, vx * ux + vy * uy));
    }
    const [end, distance] = input.throttle || input.externalMotion
        ? integrateSpeed(speed, target, rate, delta)
        : coast(speed, rate, stats.baseRunSpeed ?? stats.runSpeed, delta);
    motion.vx = ux * end;
    motion.vy = uy * end * PREVIEW_DEPTH;
    const x = motion.x + ux * distance;
    const y = motion.y + uy * distance * PREVIEW_DEPTH;
    motion.x = Math.min(bounds.maxX, Math.max(bounds.minX, x));
    motion.y = Math.min(bounds.maxY, Math.max(bounds.minY, y));
    if (motion.x !== x) motion.vx = 0;
    if (motion.y !== y) motion.vy = 0;
}
