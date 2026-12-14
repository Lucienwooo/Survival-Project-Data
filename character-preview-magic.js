// The comparison panel shows raw power. Monster resistance is applied only on contact.
export const MAGIC_DAMAGE_BASE = 110;
const MONSTER_TAKEN = 0.85;
const FLIGHT_MS = 2000;
const STEP_MS = 50;
const BURST_MS = 100;
// The capture preserves the four poses and effect frames but not their timing tables.
// Keep the preview's estimated timing independent of each fighter's ranged attack.
const POSE_MS = 250;
const EFFECT_MS = 80;

export function previewSpell(selection, stats, activation, penguin) {
    const element = selection.card.element;
    const level = Number(selection.level);
    const factor = (key) => 1 + (stats.get(key) || 0) / 100;
    const raw = MAGIC_DAMAGE_BASE + Math.trunc(MAGIC_DAMAGE_BASE * (stats.get("attack_damage") || 0) / 100);
    const poseMs = Math.max(1, Math.trunc(POSE_MS * factor("attack_wait")));
    return {
        element, level, activation, penguin,
        area: level >= 2 && (element === "水" || element === "土"),
        ends: [poseMs, 2 * poseMs, 3 * poseMs, 4 * poseMs], release: 3, duration: poseMs * 4,
        damage: Math.trunc(raw * MONSTER_TAKEN),
        cost: Math.max(0, 60 + Math.trunc(60 * (stats.get("mp_consumption") || 0) / 100)),
        speed: 370 * factor("weapon_speed"),
        hit: { unmitigatedDamage: raw, knockback: 230, knockbackMultiplier: factor("attack_delay") }
    };
}

export function createSpellEffects({ atlas, context, depth, drawFrame, overlaps, hitGoblin, goblin }) {
    let spells = [];
    let bursts = [];

    function reset() {
        spells = [];
        bursts = [];
    }

    function burst(fx, frames, x, y, time) {
        if (frames.length) bursts.push({ fx, frames, x, y, start: time });
    }

    function release(time, motion, cast) {
        const fx = atlas.magic[cast.element];
        const { x, y, heading } = motion;
        burst(fx, cast.success ? fx.fire : fx.fail, x, y, time);
        if (!cast.success) return;
        const profile = fx[cast.level];
        spells.push({
            fx, profile, cast, x, y, heading, start: time, nextStep: 0,
            box: profile.boxes.find(Boolean),
            areaAt: profile.boxes.findIndex(Boolean) * EFFECT_MS
        });
    }

    function advance(s, time) {
        const { fx, profile, cast, x, y, heading } = s;
        const age = time - s.start;
        if (cast.area) {
            // Web area spells test all valid rectangles together once at the caster's release point.
            if (age >= s.areaAt && !s.checked) {
                s.checked = true;
                if (goblin.hp && profile.boxes.some((box) => overlaps(box, x, y))) {
                    hitGoblin(time, cast.damage, Math.atan2((goblin.y - y) / depth, goblin.x - x), cast.hit);
                }
            }
            return age < profile.shot.length * EFFECT_MS;
        }
        // Flight uses the first valid collision box, independent of the looping artwork.
        while (s.nextStep <= age + 1e-6 && s.nextStep < FLIGHT_MS) {
            const distance = cast.speed * s.nextStep / 1000;
            const px = x + Math.cos(heading) * distance;
            const py = y + Math.sin(heading) * distance * depth;
            if (goblin.hp && overlaps(s.box, px, py)) {
                hitGoblin(time, cast.damage, heading, cast.hit);
                burst(fx, profile.impact, px, py, time);
                return false;
            }
            s.nextStep += STEP_MS;
        }
        return age < FLIGHT_MS;
    }

    function step(time) {
        if (spells.length) spells = spells.filter((s) => advance(s, time));
        if (bursts.length) bursts = bursts.filter((b) => time - b.start < b.frames.length * BURST_MS);
    }

    function paint(fx, frame, x, y) {
        if (frame && fx.sheet) drawFrame(frame, x, y, 1, fx.sheet);
    }

    function draw(time, motion, charging) {
        if (!(charging || spells.length || bursts.length)) return;
        context.save();
        context.globalCompositeOperation = "screen";
        if (charging) {
            const fx = atlas.magic[charging.element];
            const phase = (time - charging.start) / charging.ends[charging.release - 1];
            const index = Math.min(fx.delay.length - 1, Math.floor(phase * fx.delay.length));
            paint(fx, fx.delay[index], motion.x, motion.y);
        }
        for (const { fx, frames, x, y, start } of bursts) {
            paint(fx, frames[Math.floor((time - start) / BURST_MS)], x, y);
        }
        for (const { fx, profile, cast, x, y, heading, start } of spells) {
            const age = time - start;
            const distance = cast.area ? 0 : cast.speed * age / 1000;
            const frame = profile.shot[Math.floor(age / (cast.area ? EFFECT_MS : STEP_MS)) % profile.shot.length];
            paint(fx, frame, x + Math.cos(heading) * distance, y + Math.sin(heading) * distance * depth);
        }
        context.restore();
    }

    return { reset, release, step, draw };
}
