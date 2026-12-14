// Status icons are the original 27 x 26 scroll images, at the web HUD offsets.
const ink = "#172139";
const tau = 2 * Math.PI;
const clamp = (n, min, max) => Math.max(min, Math.min(n, max));
const debuffs = new Set(["毒傷害", "混亂", "反轉", "禁止移動", "停止回復", "不可旋轉", "喪失防禦力",
    "不能近程攻擊", "不可遠程攻擊", "不可發動特殊技能", "不可使用鎧甲卡片", "不可奔跑", "導致對方攻擊遲鈍"]);

function stamp(ctx, sheet, frame, x, y) {
    if (!frame) return;
    const [sx, sy, width, height, hx, hy] = frame;
    ctx.drawImage(sheet, sx, sy, width, height, Math.round(x - hx), Math.round(y - hy), width, height);
}

function drawEffect(ctx, art, name, age, actor, player, goblin) {
    const { sheet, effects } = art;
    if (!effects[name]) return;
    const { x, y } = actor;
    const tick = Math.floor(age / 100);
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    if (name === "指南針") {
        const angle = Math.atan2(goblin.y - player.y, goblin.x - player.x);
        const index = 1 + (Math.round(-angle * 32 / tau) + 32) % 32;
        const dx = Math.cos(angle), dy = Math.sin(angle);
        const limitX = dx < 0 ? player.x - 10 : ctx.canvas.width - 10 - player.x;
        const limitY = dy < 0 ? player.y - 10 : ctx.canvas.height - 10 - player.y;
        const distance = Math.min(120, limitX / Math.abs(dx), limitY / Math.abs(dy));
        const px = player.x + dx * distance, py = player.y + dy * distance;
        ctx.globalCompositeOperation = "source-over";
        stamp(ctx, sheet, effects["指南針底層"][index], px, py);
        ctx.globalCompositeOperation = "screen";
        stamp(ctx, sheet, effects[name][index], px, py);
    } else if (name === "暴擊傷害固定增加") {
        const line = effects[name], loop = effects["暴擊傷害固定增加2"];
        const frame = tick < line.length ? line[tick] : loop[(tick - line.length) % loop.length];
        stamp(ctx, sheet, frame, x, y);
    } else {
        const frames = effects[name];
        const once = name === "瞬間移動" || name === "隱身斗篷";
        if (name === "反轉") ctx.globalCompositeOperation = "source-over";
        stamp(ctx, sheet, frames[once ? tick : tick % frames.length], x, name === "反轉" ? y - 64 : y);
    }
    ctx.restore();
}

function drawStatus(ctx, art, name, actor, lanes, taken) {
    const icon = art.icons[name];
    if (!icon) return;
    const bad = debuffs.has(name) || name.startsWith("封鎖");
    const column = bad ? lanes.left++ : lanes.right++;
    const [, , w, h, hx, hy] = icon;
    const left = actor.x + (bad ? -56 - column * (w + 1) : 23 + column * (w + 1));
    const top = actor.y - 58;
    // Move icons away from a clipped edge or another character's active effects.
    const maxX = ctx.canvas.width - w - 2;
    const y = clamp(top, 2, ctx.canvas.height - h - 2);
    const dir = (bad ? -1 : 1) * (left < 2 || left > maxX ? -1 : 1);
    for (let step = 0; step <= ctx.canvas.width / w + 1; step++) {
        const x = clamp(left, 2, maxX) + Math.ceil(step / 2) * (step % 2 ? dir : -dir) * (w + 1);
        if (x < 2 || x > maxX || taken.some((p) => Math.abs(p.x - x) < w && Math.abs(p.y - y) < h)) continue;
        taken.push({ x, y });
        stamp(ctx, art.sheet, icon, x + hx, y + hy);
        return;
    }
}

export function drawSkillEffects(ctx, time, effects, player, goblin, label, art) {
    if (!effects?.length) return;
    const { width, height } = ctx.canvas;
    const captions = [];
    const lanes = { player: { left: 0, right: 0 }, goblin: { left: 0, right: 0 } };
    const taken = [];
    ctx.save();
    const alpha = ctx.globalAlpha;
    ctx.font = "bold 13px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    ctx.lineWidth = 3;
    ctx.strokeStyle = ink;
    for (const { name, target, start, end } of effects) {
        if (time < start || time >= end) continue;
        const actor = target === "player" ? player : goblin;
        const age = time - start;
        ctx.globalAlpha = alpha * Math.min(1, (end - time) / Math.min(160, (end - start) / 3));
        drawEffect(ctx, art, name, age, actor, player, goblin);
        drawStatus(ctx, art, name, actor, lanes[target], taken);
        if (age >= 950) continue;
        const text = label(name, target) || name;
        const w = Math.min(ctx.measureText(text).width, width - 12, 230);
        // Stack names outside both fighters, their resource bars and floating damage.
        const shift = w / 2 + 56;
        place: for (const center of [actor.x, actor.x + shift, actor.x - shift, width, 0]) {
            const x = Math.round(clamp(center, w / 2 + 5, width - w / 2 - 5));
            for (let row = 0; row < height / 10; row++) {
                const dy = Math.floor(row / 2) * 20 + (center === actor.x ? 80 : 0);
                const y = Math.round(actor.y + (row % 2 ? 1 + dy : -20 - dy));
                if (y < 11 || y > height - 11) continue;
                if ([player, goblin].some((p) => Math.abs(p.x - x) < w / 2 + 45 && y > p.y - 90 && y < p.y + 70)) continue;
                if (captions.some((c) => Math.abs(c.y - y) < 19 && Math.abs(c.x - x) < (c.w + w) / 2 + 8)) continue;
                captions.push({ text, w, x, y, opacity: ctx.globalAlpha * Math.min(1, (950 - age) / 200) });
                break place;
            }
        }
    }
    for (const { text, w, x, y, opacity } of captions) {
        ctx.globalAlpha = opacity;
        ctx.strokeText(text, x, y, w);
        ctx.fillStyle = "#fff2ba";
        ctx.fillText(text, x, y, w);
    }
    ctx.restore();
}
