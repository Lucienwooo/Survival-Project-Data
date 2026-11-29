// Regenerate language entry pages after editing index.html: node scripts/generate-language-pages.mjs
import {readFile, writeFile} from "node:fs/promises";
const root = await readFile(new URL("../index.html", import.meta.url), "utf8");
const base = "https://lucienwooo.github.io/Survival-Project-Data/";
const languages = {
 en: ["Survival Project | Character, Equipment & Skill Database", "A fan-maintained Survival Project database for characters, equipment cards, stats and skills."],
 ja: ["サバイバルプロジェクト｜キャラクター・装備・スキルデータベース", "サバイバルプロジェクトのファン運営データベース。キャラクター、装備カード、能力、スキルを調べられます。"],
 ko: ["서바이벌 프로젝트｜캐릭터·장비·스킬 데이터베이스", "서바이벌 프로젝트 팬 데이터베이스: 캐릭터, 장비 카드, 능력치와 스킬 정보를 확인하세요."]
};
const escape = s => s.replaceAll("&", "&amp;").replaceAll('"', "&quot;");
for (const [lang, [title, description]] of Object.entries(languages)) {
 const page = lang + ".html";
 const html = root
  .replace('<html lang="zh-Hant" data-site-language="zh-Hant"', '<html lang="'+lang+'" data-site-language="'+lang+'"')
  .replace(/<title data-no-translate>[^<]*<\/title>/, '<title data-no-translate>'+escape(title)+'</title>')
  .replace(/<meta name="description" data-no-translate content="[^"]*">/, '<meta name="description" data-no-translate content="'+escape(description)+'">')
  .replace('<link rel="canonical" href="'+base+'">', '<link rel="canonical" href="'+base+page+'">')
  .replace('value="zh-Hant" lang="zh-Hant" selected', 'value="zh-Hant" lang="zh-Hant"')
  .replace('value="'+lang+'" lang="'+lang+'"', 'value="'+lang+'" lang="'+lang+'" selected')
  .replace('<a class="brand" href="./"', '<a class="brand" href="./'+page+'"')
  .replace('<h1 id="page-title"><a href="./">', '<h1 id="page-title"><a href="./'+page+'">');
 if (!html.includes('data-site-language="'+lang+'"') || !html.includes(base+page)) throw new Error("Unexpected template");
 await writeFile(new URL("../"+page, import.meta.url), html);
}
