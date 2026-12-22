// apps-script/Code.gs 만들기: node scripts/build-apps-script.mjs   (--check: 최신인지 보기만)
// scripts/apps-script-main.js + 앱과 같이 쓰는 계산(woong-data.js). Code.gs 는 직접 고치지 마세요.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), ".."), read = f => readFileSync(join(ROOT, f), "utf8");
const cfg = k => read("firebase-config.js").match(new RegExp(`${k}:\\s*"([^"]+)"`))[1], OUT = join(ROOT, "apps-script/Code.gs");
const code = `// 지한이 육아노트 ↔ 구글 캘린더 '지한이' 자동 동기화 (구글 앱스 스크립트, 10분마다)
// 넣는 방법: 저장소 README 의 "자동 동기화". 가족 코드는 여기 말고 프로젝트 설정 → 스크립트 속성 WOONG_FAMILY 에 넣어요.
// 이 파일은 scripts/build-apps-script.mjs 가 만들어요.
const API_KEY_ = "${cfg("apiKey")}", PROJECT_ = "${cfg("projectId")}", APP_URL_ = "https://leehc7381-prog.github.io/woong/";   // 앱과 같은 공개 값

${read("scripts/apps-script-main.js")}
// ========== 여기부터는 앱의 woong-data.js 그대로 ==========
${read("woong-data.js")}`;
if (process.argv.includes("--check")) {
  if (!existsSync(OUT) || readFileSync(OUT, "utf8") !== code) { console.error("apps-script/Code.gs 가 옛것이에요. node scripts/build-apps-script.mjs 를 돌려 주세요."); process.exit(1); }
  console.log("Code.gs 최신이에요");
} else writeFileSync(OUT, code);
