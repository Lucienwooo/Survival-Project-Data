// Two-pixel glyphs. 1 = outline, 2 = effect colour, 3 = highlight.
const glyphs = {
    lock: ["..11111..",".1233321.",".12...21.","112111211","132222221","122313221","122111221","122212221","111111111"],
    eye: ["...111...","..12221..",".1231321.","123212321",".1231321.","..12221..","...111..."],
    shield: ["111111111","133321221","132212221","122122221",".1211121.",".1221211.","..11221..","...111..."],
    hourglass: ["1111111","1333221",".12221.","..121..","...1...","..121..",".12321.","1222221","1111111"],
    cross: ["..111..","..131..","1113211","1332221","1122111","..121..","..111.."],
    ghost: ["..11111..",".1333331.","132222221","121121121","121121121","122222221","121121121","11..1..11"],
    wing: ["11111....","1333211..",".1122321.","..1333221","...112221","....13221",".....111."],
    bubble: [".111.","13321","13221","12221",".111."],
    star: ["..1..",".121.","12321",".121.","..1.."]
};
const ink = "#172139";
const tau = 2 * Math.PI;
const clamp = (n, min, max) => Math.max(min, Math.min(n, max));

function pixel(ctx, x, y, colour, w = 2, h = 2) {
    ctx.fillStyle = colour;
    ctx.fillRect(Math.round(x), Math.round(y), w, h);
}

function glyph(ctx, name, x, y, colour, flip = 1) {
    const rows = glyphs[name];
    for (let j = 0; j < rows.length; j++) {
        const row = rows[j];
        for (let i = 0; i < row.length; i++) {
            if (row[i] === ".") continue;
            pixel(ctx, x + (2 * i + 1 - row.length) * flip - 1, y + 2 * j - rows.length,
                row[i] === "1" ? ink : row[i] === "2" ? colour : "#fffdea");
        }
    }
}

function chevron(ctx, x, y, angle, colour) {
    const dx = Math.cos(angle), dy = Math.sin(angle);
    for (const size of [6, 3]) {
        for (let i = -4; i <= 4; i++) {
            const d = 4 - Math.abs(i) * 2;
            pixel(ctx, x + d * dx - 2 * i * dy - size / 2, y + d * dy + 2 * i * dx - size / 2,
                size === 6 ? ink : i < 0 ? "#fffdea" : colour, size, size);
        }
    }
}

function drawEffect(ctx, name, age, actor, player, goblin, lane) {
    const { width, height } = ctx.canvas;
    const { x, y } = actor;
    const phase = Math.floor(age / 50) / 20;
    const wave = Math.sin(phase * tau);
    const side = lane % 2 ? -1 : 1;
    const above = clamp(y - 73 + wave * 3, 12, height - 12);
    const offset = x < 80 ? lane : x > width - 80 ? -lane : side * Math.ceil(lane / 2);
    const slot = clamp(x + offset * 23, 12, width - 12);
    switch (name) {
    case "指南針": {
        const angle = Math.round(Math.atan2(goblin.y - player.y, goblin.x - player.x) * 32 / tau) * tau / 32;
        for (const d of [49, 60]) {
            chevron(ctx, clamp(player.x + Math.cos(angle) * (d + 3 * wave), 10, width - 10),
                clamp(player.y + Math.sin(angle) * (d + 3 * wave), 10, height - 10), angle, "#29f3df");
        }
        break;
    }
    case "混亂":
        for (let i = 0; i < 3; i++) {
            const a = (phase + i / 3) * tau;
            glyph(ctx, "star", x + 24 * Math.cos(a), above + 6 * Math.sin(a), "#ffda29");
        }
        break;
    case "毒傷害":
        for (let i = 0; i < 6; i++) {
            const rise = (phase + i / 6) % 1;
            glyph(ctx, "bubble", x + (i % 2 ? 1 : -1) * (32 + 6 * Math.sin(rise * tau)),
                y + 12 - rise * 75, i % 3 ? "#adf44e" : "#b08bfb");
        }
        break;
    case "保護膜":
    case "隱身斗篷":
    case "瞬間移動": {
        const warp = name === "瞬間移動";
        const cloak = name === "隱身斗篷";
        const frame = Math.floor(age / 100) % (warp ? 9 : cloak ? 5 : 6);
        const rx = warp ? 51 - 26.5 * frame / 8 : cloak ? 36 : 46;
        const ry = warp ? 51 - 17.5 * frame / 8 : cloak ? 42 : 46;
        const count = warp ? 12 : cloak ? 10 : 92;
        ctx.save();
        ctx.globalCompositeOperation = "screen";
        for (let i = 0; i < count; i++) {
            const a = tau * (i / count + frame / 24);
            const px = x + Math.cos(a) * rx;
            const py = y - 3 + Math.sin(a) * ry;
            if (warp) pixel(ctx, px, py - 6, "#f1ccff", 3, 13);
            else if (cloak || i % 23 === 0) glyph(ctx, "star", px, py, cloak ? "#a79df5" : "#5fefff");
            else pixel(ctx, px, py, i % 4 ? "#68deff" : "#f0ffff", 3, 3);
        }
        ctx.restore();
        break;
    }
    case "暴擊傷害固定增加": {
        const radius = 15 + 36 * Math.min(1, age / 320);
        for (let i = 0; i < 8; i++) {
            const a = tau * (i + 0.5) / 8;
            for (let d = radius - 12; d < radius; d += 3) {
                pixel(ctx, x + d * Math.cos(a), y - 12 + d * Math.sin(a),
                    d < radius - 6 ? "#fffacf" : "#ff9145", 4, 4);
            }
        }
        break;
    }
    case "加速魔鞋":
    case "不動如山":
    case "禁止移動":
        for (const dir of [-1, 1]) {
            if (name === "加速魔鞋") {
                glyph(ctx, "wing", x + dir * 34, y + 17 + 4 * wave, "#3becc2", -dir);
                pixel(ctx, x + dir * 46 - 4, y + 11 + 4 * wave, "#acfde0", 9, 2);
            } else {
                const ice = name === "禁止移動";
                for (let i = 0; i < 4; i++) {
                    const h = 5 + i * 4 + wave * 2;
                    const left = x + dir * (18 + i * 7) - 4;
                    pixel(ctx, left, y + 20 - h, ink, 8, Math.round(h));
                    pixel(ctx, left + 1, y + 21 - h, ice ? "#78bcff" : "#ffc36a", 5, Math.round(h) - 2);
                }
            }
        }
        break;
    case "反彈傷害":
    case "吸引之盾":
    case "反轉": {
        const pull = name === "吸引之盾";
        const reverse = name === "反轉";
        const d = 39 + (pull ? 1 - phase % 1 : phase % 1) * 20;
        for (const dir of [-1, 1]) {
            chevron(ctx, x + dir * d, y - 18 - (reverse ? dir * wave * 14 : 0),
                (dir > 0) !== pull ? 0 : Math.PI, pull ? "#77c1ff" : reverse ? "#fa83ef" : "#ff9743");
        }
        break;
    }
    case "擊退":
    case "三連射":
    case "幽靈射擊": {
        const a = Math.atan2(goblin.y - player.y, goblin.x - player.x);
        if (name === "幽靈射擊") glyph(ctx, "ghost", slot, above, "#ae92ff");
        else {
            const count = name === "三連射" ? 1 : 0;
            for (let i = -count; i <= count; i++) {
                const angle = a + i * 0.48;
                const d = 35 + 23 * (phase * 2 % 1);
                chevron(ctx, x + d * Math.cos(angle), y + d * Math.sin(angle), angle, count ? "#65ebff" : "#ff7946");
            }
        }
        break;
    }
    case "惡魔之眼": glyph(ctx, "eye", slot, above, "#ff375f"); break;
    case "導致對方攻擊遲鈍": glyph(ctx, "hourglass", slot, above, "#ffc943"); break;
    case "忽略對方防禦":
    case "喪失防禦力": glyph(ctx, "shield", slot, above, "#ff8352"); break;
    case "停止回復":
        glyph(ctx, "cross", slot, above, "#67e290");
        for (let i = -4; i <= 4; i++) pixel(ctx, slot + 2 * i, above - 2 * i, "#f63e42", 3, 3);
        break;
    default:
        // Equipment seals and action restrictions share a lock silhouette.
        glyph(ctx, "lock", slot, above, name.startsWith("封鎖") ? "#ee86ff" : "#ff6959");
    }
}

export function drawSkillEffects(ctx, time, effects, player, goblin, label) {
    if (!effects?.length) return;
    const { width, height } = ctx.canvas;
    const captions = [];
    const lanes = { player: 0, goblin: 0 };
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
        drawEffect(ctx, name, age, actor, player, goblin, lanes[target]++);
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
