// 裝備技能變體依本機面板與融合規則整理，保留圖鑑選單順序。
const attackEffects = [
    ["不能近程攻擊", "seconds", [1, 1.5, 2, 2.5, 3]],
    ["不可遠程攻擊", "seconds", [0.5, 1, 1.5, 2, 2.5]],
    ["不可發動特殊技能", "seconds", [11, 11.5, 12, 12.5, 13]],
    ["不可使用鎧甲卡片", "seconds", [11, 11.5, 12, 12.5, 13]],
    ["毒傷害", "poison", [4, 5, 6, 7, 8]],
    ["不可奔跑", "seconds", [5, 5.5, 6, 6.5, 7]],
    ["喪失防禦力", "seconds", [0.5, 1, 1.5, 2, 2.5]],
    ["反轉", "seconds", [1, 1.5, 2, 2.5, 3]],
    ["不可旋轉", "seconds", [2, 2.5, 3.5, 4]],
    ["導致對方攻擊遲鈍", "seconds", [5, 5.5, 6, 6.5, 7]],
    ["混亂", "seconds", [2, 3, 4, 5, 6]],
    ["停止回復", "seconds", [5, 5.5, 6, 6.5, 7]],
    ["禁止移動", "seconds", [5, 5.5, 6, 6.5, 7]],
    ["封鎖斧", "seconds", [11, 11.5, 12, 12.5, 13]],
    ["封鎖劍", "seconds", [11, 11.5, 12, 12.5, 13]],
    ["封鎖弓", "seconds", [11, 11.5, 12, 12.5, 13]],
    ["封鎖杖", "seconds", [11, 11.5, 12, 12.5, 13]],
    ["封鎖盾牌", "seconds", [11, 11.5, 12, 12.5, 13]],
    ["封鎖墜飾", "seconds", [11, 11.5, 12, 12.5, 13]],
    ["封鎖鞋", "seconds", [11, 11.5, 12, 12.5, 13]],
    ["封鎖魔法", "seconds", [11, 11.5, 12, 12.5, 13]],
];
const weaponStats = [
    ["攻擊傷害增加", "passive", [[2], [3], [4], [5], [6]]],
    ["減少攻擊時間", "passive", [[1], [2], [3]]],
    ["增加擊退幅度", "passive", [[6.5], [7], [7.5], [8], [8.5]]],
    ["減少 MP 消耗", "passive", [[4.5], [5], [5.5], [6]]],
    ["攻擊傷害減少", "passive", [[4]]],
    ["暴擊傷害固定增加", "fixed", [[30], [35], [40], [45], [50]]],
];
const armorStats = [
    ["受到傷害減少", "passive", [[1], [2], [3]]],
    ["受擊硬直縮短", "passive", [[1], [2], [3]]],
    ["受擊反彈幅度減少", "passive", [[1], [2], [3]]],
    ["受擊硬直／受擊反彈同時減少", "passive", [[1, 1], [1, 2], [2, 2]]],
];
const armorEffects = [
    ["不動如山", "seconds", [3]],
    ["反彈傷害", "chancePercent", [100]],
    ["瞬間移動", "chance", []],
    attackEffect("不能近程攻擊"),
    ["反轉", "seconds", [3]],
    ["保護膜", "seconds", [5]],
    ["不可遠程攻擊", "seconds", [3]],
    ["導致對方攻擊遲鈍", "seconds", [6]],
    ["受到傷害減少", "passive", [[1], [2], [3]]],
];
const damageReflect = ["反彈傷害", "chancePercent", [60, 70, 80, 90, 100]];
const meleeEffects = [
    ["忽略對方防禦", "chance", []],
    ...attackEffects,
    ["擊退", "chance", []],
    damageReflect,
];
const rangedEffects = [
    ...attackEffects,
    ["幽靈射擊", "chance", []],
    ["三連射", "chance", []],
    damageReflect,
];
const shieldEffects = [
    ["不動如山", "seconds", [3]],
    ["反彈傷害", "chancePercent", [100]],
    ["瞬間移動", "chance", []],
    ["保護膜", "seconds", [0.5, 1, 1.5]],
    ["隱身斗篷", "seconds", [1, 1.5, 2, 2.5, 3]],
    ["指南針", "seconds", [9]],
    ["惡魔之眼", "seconds", [7]],
    attackEffect("不能近程攻擊"),
    attackEffect("不可遠程攻擊"),
    attackEffect("不可發動特殊技能"),
    attackEffect("不可使用鎧甲卡片"),
    attackEffect("喪失防禦力"),
    attackEffect("反轉"),
    ["不可旋轉", "seconds", [2, 2.5, 3, 3.5, 4]],
    attackEffect("導致對方攻擊遲鈍"),
    attackEffect("混亂"),
    ["吸引之盾", "seconds", [1, 2, 3, 4, 5]],
    ["加速魔鞋", "seconds", [4]],
    attackEffect("停止回復"),
    attackEffect("禁止移動"),
    attackEffect("封鎖斧"),
    attackEffect("封鎖劍"),
    attackEffect("封鎖弓"),
    attackEffect("封鎖杖"),
    attackEffect("封鎖盾牌"),
    attackEffect("封鎖墜飾"),
    attackEffect("封鎖鞋"),
    attackEffect("封鎖魔法"),
];
const pendantStats = [
    ["增加 HP 恢復", "passive", [[2], [2.5], [3]]],
    ["增加 MP 恢復", "passive", [[2], [2.5], [3]]],
    ["增加 BP 恢復", "passive", [[2], [2.5], [3]]],
    ["HP／BP／MP 回復增加", "passive", [[1, 1, 1], [1, 2, 2], [2, 2, 2]]],
    ["減少 HP 恢復", "passive", [[2]]],
];
const pendantEffects = [
    ["保護膜", "seconds", [0.5, 1, 1.5]],
    ["隱身斗篷", "seconds", [1, 1.5, 2]],
    ["指南針", "seconds", [9]],
    ["惡魔之眼", "seconds", [7]],
];
const bootsStats = [
    ["增加加速度", "passive", [[3], [3.5], [4], [4.5], [5]]],
    ["增加最大速度", "passive", [[1], [2], [3], [4], [5]]],
    ["減少 BP 消耗", "passive", [[3], [3.5], [4], [4.5], [5]]],
    ["加速度增加／BP 消耗減少", "passive", [[1, 1], [1, 2], [2, 2], [2, 3], [3, 3]]],
    ["減少最大速度", "passive", [[4]]],
];
const bootsEffects = [
    ["加速魔鞋", "seconds", [2, 3, 4, 5, 6]],
    ["隱身斗篷", "seconds", [1, 1.5, 2, 2.5, 3]],
    ["指南針", "seconds", [8, 8.5, 9, 9.5, 10]],
    ["惡魔之眼", "seconds", [6, 6.5, 7, 7.5, 8]],
];
function attackEffect(name) {
    return attackEffects.find(([effect]) => effect === name);
}

export const equipmentSkills = {
    magic: [attackEffects, attackEffects],
    axe: [weaponStats, meleeEffects],
    sword: [weaponStats, meleeEffects],
    wand: [weaponStats, rangedEffects],
    bow: [weaponStats, rangedEffects],
    shield: [armorStats, shieldEffects],
    pendant: [pendantStats, pendantEffects],
    armor: [armorStats, armorEffects],
    boots: [bootsStats, bootsEffects],
};

export function skillVariants(families) {
    return families.flatMap(([name, kind, values]) => {
        const choices = values.length ? values : [null];
        return choices.map((value, index) => ({
            name,
            kind,
            value,
            key: [name, kind, value].join("|"),
            maximum: choices.length > 1 && index === choices.length - 1,
        }));
    });
}

// The catalog describes a range rather than an individual card's rolled probability.
export const skillChanceLimit = (level) => Math.min(36, Math.max(2, Number(level) * 4));

export function skillVariantLabel({ name, kind, value }, level) {
    const chance = "(2-" + skillChanceLimit(level) + "%)";
    if (kind === "seconds") return { heading: name, detail: value + "秒" + chance };
    if (kind === "poison") return { heading: name + " 每秒扣", detail: value + chance };
    if (kind === "chance") return { heading: name, detail: chance };
    if (kind === "chancePercent") return { heading: name, detail: value + "% " + chance };
    const multiplier = kind === "passive" ? level : 1;
    if (name === "HP／BP／MP 回復增加") {
        const rates = value.every((amount) => amount === value[0]) ? value.slice(0, 1) : value;
        return { heading: name, detail: rates.map((amount) => amount * multiplier).join("/") + "%" };
    }
    return { heading: name, detail: value.map((amount) => (amount * multiplier) + "%").join(" ＋ ") };
}
