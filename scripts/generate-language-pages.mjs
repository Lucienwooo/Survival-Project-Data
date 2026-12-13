// Regenerate language entry pages after editing index.html: node scripts/generate-language-pages.mjs
import {readFile, writeFile} from "node:fs/promises";
const root = await readFile(new URL("../index.html", import.meta.url), "utf8");
const base = "https://lucienwooo.github.io/Survival-Project-Data/";
const languages = {
 en: ["Survival Project | Character, Equipment & Skill Database", "A fan-maintained Survival Project database for characters, equipment cards, stats and skills."],
 ja: ["サバイバルプロジェクト｜キャラクター・装備・スキルデータベース", "サバイバルプロジェクトのファン運営データベース。キャラクター、装備カード、能力、スキルを調べられます。"],
 ko: ["서바이벌 프로젝트｜캐릭터·장비·스킬 데이터베이스", "서바이벌 프로젝트 팬 데이터베이스: 캐릭터, 장비 카드, 능력치와 스킬 정보를 확인하세요."]
};
const notices = {
  "en": "<aside id=\"ip-notice\" data-no-translate aria-label=\"Intellectual Property Notice\" style=\"max-width:1120px;margin:0.75rem auto 1.25rem;padding:0 1rem;font-size:0.875rem;line-height:1.65;text-align:center\"><strong>Intellectual Property Notice：</strong>This is an unofficial player-maintained database and is not affiliated with the game's official rights holders. All intellectual property rights in Survival Project game images, character artwork, trademarks, and other official assets displayed on this site belong to their respective rights holders. We claim no rights in these materials. If any rights holder has concerns about their use, please contact the site administrator; we will address the matter promptly.</aside>",
  "ja": "<aside id=\"ip-notice\" data-no-translate aria-label=\"知的財産権に関する声明\" style=\"max-width:1120px;margin:0.75rem auto 1.25rem;padding:0 1rem;font-size:0.875rem;line-height:1.65;text-align:center\"><strong>知的財産権に関する声明：</strong>当サイトは非公式のプレイヤーデータベースであり、ゲームの公式運営元とは関係ありません。当サイトに掲載されている『サバイバルプロジェクト（Survival Project）』のゲーム画像、キャラクターイラスト、商標およびその他の公式素材に関する知的財産権は、各権利者に帰属します。当サイトはこれらの素材に関する権利を主張しません。素材の使用についてご懸念のある権利者の方は、サイト管理者までご連絡ください。速やかに対応いたします。</aside>",
  "ko": "<aside id=\"ip-notice\" data-no-translate aria-label=\"지식재산권 고지\" style=\"max-width:1120px;margin:0.75rem auto 1.25rem;padding:0 1rem;font-size:0.875rem;line-height:1.65;text-align:center\"><strong>지식재산권 고지：</strong>본 사이트는 비공식 플레이어 데이터베이스이며 게임 공식 운영사와 제휴 관계가 없습니다. 본 사이트에 게시된 서바이벌 프로젝트(Survival Project)의 게임 이미지, 캐릭터 아트, 상표 및 기타 공식 자료에 대한 지식재산권은 각 권리자에게 귀속됩니다. 본 사이트는 해당 자료에 대한 어떠한 권리도 주장하지 않습니다. 자료 사용과 관련하여 우려 사항이 있는 권리자는 사이트 관리자에게 연락해 주시면 신속히 처리하겠습니다.</aside>"
};
const privacyTitles = { en: "Privacy Policy", ja: "プライバシーポリシー", ko: "개인정보 보호정책" };
const adLabels = { en: "Advertisements", ja: "広告", ko: "광고" };
const preferenceLabels = { en: "Privacy and cookie settings", ja: "プライバシーと Cookie の設定", ko: "개인정보 및 쿠키 설정" };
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
  .replace('<h1 id="page-title"><a href="./">', '<h1 id="page-title"><a href="./'+page+'">')
  .replace(/<a id="(footer-privacy-link|comments-privacy-link)"[^>]*>[^<]*<\/a>/g, (_, id) => '<a id="'+id+'" data-no-translate href="./privacy-'+lang+'.html" lang="'+lang+'">'+escape(privacyTitles[lang])+'</a>')
  .replace(/(<button id="ad-preferences"[^>]*>)[^<]*/, (_, tag) => tag + escape(preferenceLabels[lang]))
  .replace(/(<span id="comments-ad-label">)[^<]*/, (_, tag) => tag + escape(adLabels[lang]))
  .replace(/<aside id="ip-notice"[^>]*>[\s\S]*?<\/aside>/, () => notices[lang]);
 if (!html.includes(">"+adLabels[lang]+"</span>") || !html.includes(">"+preferenceLabels[lang]+"</button>")) throw new Error("Missing ad translations");
 if (!html.includes('data-site-language="'+lang+'"') || !html.includes(base+page)) throw new Error("Unexpected template");
 await writeFile(new URL("../"+page, import.meta.url), html);
}
