const WAVE_INTERVAL = 15000;
const WAVE_DURATION = 3000;
const SPEED_FACTOR = 2 / 3;
const COUNT_PER_ELEMENT = 3;
const DIRECTIONS = 8;
const FULL_TURN = Math.PI * 2;
const STORAGE_KEY = "sp-field-spirit-animation";
const ASSETS = new URL("./images/preview-battle/", import.meta.url);

export function spiritDirection(dx, dy) {
    return (Math.round(-Math.atan2(dy, dx) * DIRECTIONS / FULL_TURN) + DIRECTIONS) % DIRECTIONS;
}

function initialPreference() {
    try { return localStorage.getItem(STORAGE_KEY) !== "off"; }
    catch { return true; }
}

async function loadImage(url) {
    const image = new Image();
    image.src = url.href;
    await image.decode();

    // The original glow was drawn on black. Recover its color and opacity
    // once so dark edge pixels do not cover the page beneath the glow.
    const sheet = document.createElement("canvas");
    sheet.width = image.naturalWidth;
    sheet.height = image.naturalHeight;
    const context = sheet.getContext("2d");
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, sheet.width, sheet.height);
    const { data } = pixels;
    for (let i = 0; i < data.length; i += 4) {
        if (!data[i + 3]) continue;
        const peak = Math.max(data[i], data[i + 1], data[i + 2]);
        const opacity = Math.max(0, (peak - 12) / (255 - 12));
        if (peak) {
            data[i] *= 255 / peak;
            data[i + 1] *= 255 / peak;
            data[i + 2] *= 255 / peak;
        }
        data[i + 3] *= opacity;
    }
    context.putImageData(pixels, 0, 0);
    return sheet;
}

function makeWave(atlas, width, height) {
    const margin = Math.min(32, width / 4, height / 4);
    return Object.values(atlas.elements).flatMap(({ movement, pickup }) =>
        Array.from({ length: COUNT_PER_ELEMENT }, () => ({
            movement,
            disappearance: pickup,
            x: margin + Math.random() * (width - 2 * margin),
            y: margin + Math.random() * (height - 2 * margin),
            angle: Math.random() * FULL_TURN,
            speed: (22 + Math.random() * 30) * SPEED_FACTOR,
            turn: (Math.random() - 0.5) * 2,
            scale: 0.56 + Math.random() * 0.24,
            phase: Math.floor(Math.random() * movement.frames.length / DIRECTIONS),
        })));
}

function paintSpirit(context, image, sprite, elapsed, delta, width, height) {
    if (elapsed >= WAVE_DURATION) {
        const { frames, frameMs } = sprite.disappearance;
        const time = elapsed - WAVE_DURATION;
        const phase = Math.floor(time / frameMs);
        if (phase < frames.length) {
            const remaining = frames.length - time / frameMs;
            context.globalAlpha = Math.min(1, remaining / 2);
            paintFrame(context, image, sprite, frames[phase]);
            context.globalAlpha = 1;
        }
        return;
    }
    const margin = Math.min(32, width / 4, height / 4);
    sprite.angle += sprite.turn * delta;
    let dx = Math.cos(sprite.angle) * sprite.speed * delta;
    let dy = Math.sin(sprite.angle) * sprite.speed * delta;
    if (sprite.x + dx < margin || sprite.x + dx > width - margin) {
        sprite.angle = Math.PI - sprite.angle;
        dx = -dx;
    }
    if (sprite.y + dy < margin || sprite.y + dy > height - margin) {
        sprite.angle = -sprite.angle;
        dy = -dy;
    }
    sprite.x = Math.max(margin, Math.min(width - margin, sprite.x + dx));
    sprite.y = Math.max(margin, Math.min(height - margin, sprite.y + dy));

    const { frames, frameMs } = sprite.movement;
    const direction = spiritDirection(Math.cos(sprite.angle), Math.sin(sprite.angle));
    const phase = (Math.floor(elapsed / frameMs) + sprite.phase) % (frames.length / DIRECTIONS);
    paintFrame(context, image, sprite, frames[phase * DIRECTIONS + direction]);
}

function paintFrame(context, image, sprite, { rect: [left, top, w, h], hotspot: [anchorX, anchorY] }) {
    context.drawImage(image, left, top, w, h,
        Math.round(sprite.x - anchorX * sprite.scale), Math.round(sprite.y - anchorY * sprite.scale),
        Math.round(w * sprite.scale), Math.round(h * sprite.scale));
}

function initializeFieldSpirits() {
    const toggle = document.querySelector("#field-spirits-toggle");
    if (!toggle) return;
    const canvas = document.createElement("canvas");
    canvas.className = "field-spirit-layer";
    const supportsPopover = typeof canvas.showPopover === "function";
    if (supportsPopover) canvas.popover = "manual";
    canvas.setAttribute("aria-hidden", "true");
    canvas.hidden = true;
    const context = canvas.getContext("2d");
    if (!context) {
        toggle.disabled = true;
        return;
    }
    document.body.append(canvas);

    let enabled = initialPreference();
    let timer = 0;
    let frame = 0;
    let generation = 0;
    let assets;
    let width = 0;
    let height = 0;

    function sizeCanvas() {
        if (width === window.innerWidth && height === window.innerHeight) return;
        width = window.innerWidth;
        height = window.innerHeight;
        const ratio = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.ceil(width * ratio);
        canvas.height = Math.ceil(height * ratio);
        context.setTransform(ratio, 0, 0, ratio, 0, 0);
        context.imageSmoothingEnabled = false;
    }

    function endWave() {
        cancelAnimationFrame(frame);
        frame = 0;
        if (supportsPopover) canvas.hidePopover();
        canvas.hidden = true;
    }

    function raiseWave() {
        if (!supportsPopover || canvas.hidden) return;
        canvas.hidePopover();
        canvas.showPopover();
    }

    // Keep the decorative layer above a modal opened after the wave began.
    if (supportsPopover) {
        const dialogObserver = new MutationObserver(changes => {
            if (changes.some(change => change.target.open)) raiseWave();
        });
        for (const dialog of document.querySelectorAll("dialog")) {
            dialogObserver.observe(dialog, { attributes: true, attributeFilter: ["open"] });
        }
    }

    async function startWave() {
        if (document.hidden) {
            timer = window.setTimeout(startWave, WAVE_INTERVAL);
            return;
        }
        const scheduled = generation;
        try {
            assets ??= fetch(new URL("field-spirits.json?v=1", ASSETS))
                .then(response => {
                    if (!response.ok) throw new Error("Field spirit metadata unavailable");
                    return response.json();
                })
                .then(async atlas => [atlas, await loadImage(new URL(atlas.image, ASSETS))]);
            const [atlas, image] = await assets;
            if (!enabled || scheduled !== generation) return;
            if (document.hidden) {
                timer = window.setTimeout(startWave, WAVE_INTERVAL);
                return;
            }
            endWave();
            sizeCanvas();
            const sprites = makeWave(atlas, width, height);
            const disappearanceMs = Math.max(...sprites.map(({ disappearance }) =>
                disappearance.frames.length * disappearance.frameMs));
            const started = performance.now();
            let previous = started;
            canvas.hidden = false;
            raiseWave();
            timer = window.setTimeout(startWave, WAVE_INTERVAL + disappearanceMs);
            function draw(now) {
                const elapsed = Math.max(0, now - started);
                if (elapsed >= WAVE_DURATION + disappearanceMs) {
                    endWave();
                    return;
                }
                sizeCanvas();
                const delta = Math.max(0, Math.min((now - previous) / 1000, 0.05));
                previous = now;
                context.clearRect(0, 0, width, height);
                for (const sprite of sprites) paintSpirit(context, image, sprite, elapsed, delta, width, height);
                frame = requestAnimationFrame(draw);
            }
            frame = requestAnimationFrame(draw);
        } catch {
            if (!enabled || scheduled !== generation) return;
            assets = undefined;
            endWave();
            timer = window.setTimeout(startWave, WAVE_INTERVAL);
        }
    }

    function syncSetting() {
        toggle.setAttribute("aria-pressed", String(enabled));
        clearTimeout(timer);
        generation += 1;
        endWave();
        if (enabled) timer = window.setTimeout(startWave, WAVE_INTERVAL);
    }

    toggle.addEventListener("click", () => {
        enabled = !enabled;
        try { localStorage.setItem(STORAGE_KEY, enabled ? "on" : "off"); }
        catch { }
        syncSetting();
    });
    document.addEventListener("visibilitychange", () => {
        if (document.hidden) endWave();
    });
    syncSetting();
}

initializeFieldSpirits();
