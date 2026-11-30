const WAVE_INTERVAL = 15000;
const WAVE_DURATION = 3000;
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

function loadImage(url) {
    const image = new Image();
    image.src = url.href;
    return image.decode().then(() => image);
}

function makeWave(atlas, width, height) {
    const margin = Math.min(32, width / 4, height / 4);
    return Object.values(atlas.elements).flatMap(({ movement }) =>
        Array.from({ length: COUNT_PER_ELEMENT }, () => ({
            movement,
            x: margin + Math.random() * (width - 2 * margin),
            y: margin + Math.random() * (height - 2 * margin),
            angle: Math.random() * FULL_TURN,
            speed: 22 + Math.random() * 30,
            turn: (Math.random() - 0.5) * 2,
            scale: 0.56 + Math.random() * 0.24,
            phase: Math.floor(Math.random() * movement.frames.length / DIRECTIONS),
        })));
}

function paintSpirit(context, image, sprite, elapsed, delta, width, height) {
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
    const { rect: [left, top, w, h], hotspot: [anchorX, anchorY] } = frames[phase * DIRECTIONS + direction];
    context.drawImage(image, left, top, w, h,
        Math.round(sprite.x - anchorX * sprite.scale), Math.round(sprite.y - anchorY * sprite.scale),
        Math.round(w * sprite.scale), Math.round(h * sprite.scale));
}

function initializeFieldSpirits() {
    const toggle = document.querySelector("#field-spirits-toggle");
    if (!toggle) return;
    const canvas = document.createElement("canvas");
    canvas.className = "field-spirit-layer";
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
        canvas.hidden = true;
    }

    async function startWave() {
        if (document.hidden) return;
        const scheduled = generation;
        try {
            assets ??= fetch(new URL("field-spirits.json?v=1", ASSETS))
                .then(response => {
                    if (!response.ok) throw new Error("Field spirit metadata unavailable");
                    return response.json();
                })
                .then(async atlas => [atlas, await loadImage(new URL(atlas.image, ASSETS))]);
            const [atlas, image] = await assets;
            if (!enabled || document.hidden || scheduled !== generation) return;
            endWave();
            sizeCanvas();
            const sprites = makeWave(atlas, width, height);
            const started = performance.now();
            let previous = started;
            canvas.hidden = false;
            function draw(now) {
                const elapsed = Math.max(0, now - started);
                if (elapsed >= WAVE_DURATION) {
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
            assets = undefined;
        }
    }

    function syncSetting() {
        toggle.setAttribute("aria-pressed", String(enabled));
        clearInterval(timer);
        generation += 1;
        endWave();
        if (enabled) timer = window.setInterval(startWave, WAVE_INTERVAL);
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
