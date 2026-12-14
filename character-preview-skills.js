// Decisions are made on simulation events. Neither animation frames nor the
// number of contact boxes in an attack should change the odds.
const buffs = new Set(["保護膜", "隱身斗篷", "加速魔鞋", "指南針", "惡魔之眼", "吸引之盾"]);
const projectiles = new Set(["三連射", "幽靈射擊"]);
const noTarget = new Set(["不可遠程攻擊", "不可發動特殊技能", "不可使用鎧甲卡片",
    "不可奔跑", "停止回復", "禁止移動", "惡魔之眼"]);

// This opponent has no equipment, ranged attack, regeneration or invisibility.
// Show the selected effect without inventing an alternative damage bonus.
export const lacksTarget = (name) => name.startsWith("封鎖") || noTarget.has(name);

export function createPreviewSkills(random = Math.random) {
    let sources = {};
    let effects = [];
    let lastMovement = null;
    let time = 0;
    const current = (name) => effects.find((effect) => !effect.visualOnly && effect.name === name);
    const active = (name) => Boolean(current(name));
    const valid = (proc) => proc && sources[proc.slot] === proc.source;

    function reset() {
        sources = {};
        effects = [];
        lastMovement = null;
        time = 0;
    }

    function update(timestamp, skills) {
        time = timestamp;
        // Keep pending attacks stable across unrelated redraws of the comparison panel.
        for (const slot of ["magic", "weapon", "armor"]) {
            const item = skills?.[slot];
            if (sources[slot]?.key === item?.key) {
                // A set or pet bonus changes future rolls, not the lifetime of existing effects.
                if (item) sources[slot].activation = item.activation;
                continue;
            }
            sources[slot] = item ? { ...item } : null;
            effects = effects.filter((effect) => effect.slot !== slot);
            if (slot === "armor") lastMovement = null;
        }
        const poison = current("毒傷害");
        let damage = 0;
        while (poison && poison.next <= Math.min(time + 1e-6, poison.end + 1e-6)) {
            damage += poison.value;
            poison.next += 1000;
        }
        if (effects.some((effect) => effect.end <= time)) effects = effects.filter((e) => e.end > time);
        return damage;
    }

    function roll(slot, eligible) {
        const source = sources[slot];
        if (!source) return null;
        const pool = source.choices.filter((skill) => eligible(skill.name));
        if (!pool.length || random() * 100 >= source.activation) return null;
        // One equipment roll per action. Magic has two selectable effects;
        // model their listed chances independently after the shared roll.
        const [skill, secondary] = pool.filter(() => random() * 100 < source.chance);
        return skill ? { slot, source, skill, secondary } : null;
    }

    function show(proc, target) {
        const { name, kind, value } = proc.skill;
        const old = current(name);
        // The card lists a per-second poison amount, with no duration. Preview
        // five ticks. Refresh its expiry without postponing the next tick.
        const duration = kind === "poison" ? 5000 : kind === "seconds" ? value * 1000 : 770;
        const effect = { slot: proc.slot, target, name, value, start: time, end: time + duration };
        if (kind === "poison") effect.next = old?.next ?? time + 1000;
        if (old) effects.splice(effects.indexOf(old), 1);
        effects.push(effect);
    }

    function movement(kind) {
        if (lastMovement === kind) return;
        lastMovement = kind;
        const type = sources.armor?.type;
        if ((type === "boots" && kind === "run") || (type === "pendant" && kind === "idle")) {
            const proc = roll("armor", (name) => buffs.has(name) && !active(name));
            if (proc) show(proc, "player");
        }
    }

    function guard() {
        if (sources.armor?.type !== "shield") return;
        const proc = roll("armor", (name) => buffs.has(name) && !active(name));
        if (proc) show(proc, "player");
    }

    function attack(kind) {
        const slot = kind === "magic" ? "magic" : "weapon";
        const type = sources[slot]?.type;
        if (kind === "attackMelee" && type !== "axe" && type !== "sword") return null;
        if (kind === "attackRanged" && type !== "bow" && type !== "wand") return null;
        return roll(slot, (name) => name !== "反彈傷害");
    }

    function launch(proc) {
        if (!valid(proc) || !projectiles.has(proc.skill.name)) return null;
        show(proc, "player");
        return proc.skill.name;
    }

    function contact(proc) {
        if (!valid(proc) || proc.spent || projectiles.has(proc.skill.name)) return null;
        proc.spent = true;
        show(proc, "goblin");
        if (proc.secondary) show({ ...proc, skill: proc.secondary }, "goblin");
        return proc.skill.name;
    }

    function defend(blocked) {
        if (active("保護膜") || active("吸引之盾")) return { reflect: 0 };
        const type = sources.armor?.type;
        const guarding = type === "shield" && blocked;
        // Utility skills on shields roll when the guard starts. Only reactive
        // skills wait for actual contact, including reflection on a weapon.
        const armor = guarding || (type === "armor" && !blocked)
            ? roll("armor", (name) => !guarding || !buffs.has(name)) : null;
        if (armor) {
            const name = armor.skill.name;
            show(armor, buffs.has(name) || ["瞬間移動", "不動如山", "反彈傷害"].includes(name)
                ? "player" : "goblin");
        }
        if (active("保護膜") || active("吸引之盾")) return { reflect: 0 };
        const reflected = armor?.skill.name === "反彈傷害" ? armor
            : roll("weapon", (name) => name === "反彈傷害");
        if (reflected && reflected !== armor) show(reflected, "player");
        return {
            teleport: armor?.skill.name === "瞬間移動",
            reflect: reflected ? reflected.skill.value / 100 : 0
        };
    }

    return {
        reset, update, movement, guard, attack, launch, contact, defend, active, current,
        clearTarget(target, showFinalHit = false) {
            // A lethal hit still flashes its skill name. Disable all gameplay effects immediately.
            effects = effects.filter((effect) => {
                if (effect.target !== target) return true;
                if (!showFinalHit || effect.start !== time) return false;
                effect.visualOnly = true;
                effect.end = Math.min(effect.end, time + 770);
                return true;
            });
        },
        get effects() { return effects; }
    };
}
