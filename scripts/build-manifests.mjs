// 테마마다 manifest 를 하나씩 만들어요 (themes/<색>.webmanifest). 휴대폰 맨 아래 단추 줄은 화면이 아니라 manifest 색을 따라가서,
// 앱은 지금 테마 바닥색과 같은 파일을 연결해요 (index.html 의 applySkin). 원본은 manifest.webmanifest 이고 색만 달라요.
// node scripts/build-manifests.mjs         다시 만들기
// node scripts/build-manifests.mjs --check 저장된 것과 같은지 보기 (모든 테마·색에 파일이 있는지는 test-app 이 봐요)
import fs from "fs"; import path from "path"; import { fileURLToPath } from "url";
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), DIR = path.join(ROOT, "themes");
const COLORS = ["EEF3F1", "121917", "E9EEE6", "ECEAF2", "F1ECE4", "E7EEF3", "ECEDEE", "FFE1E8", "FFF1A0", "C9E9FF", "E7D9FF",   // 기본·다크와 색 9가지
  "E3D7BC", "241E15", "FBFAF4", "151A26", "F6FAFB", "12191C", "D9C3A0", "2A2219",   // 갱지·줄노트·모눈종이·메모지 (밝게, 어둡게)
  "F8F6FA", "1E293B", "FFFFFF", "EFECE2"];   // 소프트 클레이, 메모지 보드(바닥 띠), 화이트 포토, 종이 활판
const up = x => x.replace(/^\.\//, "../"), icon = x => ({ ...x, src: `../${x.src}` });   // 한 칸 아래 폴더라 주소만 올려 줘요
export function themed(base, color) {
  return { ...base, start_url: up(base.start_url), scope: up(base.scope), background_color: `#${color}`, theme_color: `#${color}`, icons: base.icons.map(icon),
    share_target: { ...base.share_target, action: up(base.share_target.action) }, shortcuts: base.shortcuts.map(s => ({ ...s, url: up(s.url), icons: s.icons.map(icon) })) };
}
const base = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.webmanifest"), "utf8")), check = process.argv.includes("--check");
const want = new Map(COLORS.map(c => [`${c}.webmanifest`, JSON.stringify(themed(base, c), null, 1) + "\n"]));
if (check) {
  const have = fs.existsSync(DIR) ? fs.readdirSync(DIR) : [], bad = [...new Set([...have, ...want.keys()])].filter(f => !want.has(f) || !have.includes(f) || fs.readFileSync(path.join(DIR, f), "utf8") !== want.get(f));
  if (bad.length) { console.error(`themes/ 가 원본과 달라요: ${bad.join(", ")}\nnode scripts/build-manifests.mjs 로 다시 만들어 주세요.`); process.exit(1); }
  console.log(`themes/ ${want.size}개 확인`);
} else {
  fs.mkdirSync(DIR, { recursive: true }); for (const [f, x] of want) fs.writeFileSync(path.join(DIR, f), x);
  console.log(`themes/ ${want.size}개 만들었어요`);
}
