// backend/src 의 파일들을 앱스 스크립트에 붙여 넣을 Code.gs 한 파일로 합친다.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const files = [
  'core/util.js', 'core/password.js', 'core/accounts.js', 'core/auth.js', 'core/settings.js', 'core/certparse.js', 'core/courses.js', 'core/status.js', 'core/certs.js', 'core/targets.js', 'core/requests.js', 'core/survey.js', 'core/xlsx.js', 'core/template.js', 'core/bundle.js', 'core/filereq.js', 'core/tablereq.js', 'core/hwp.js', 'core/notice.js', 'core/router.js',
  'gas/platform.js', 'gas/sheets.js', 'gas/files.js', 'gas/ai.js', 'gas/main.js',
];
const parts = files.map((f) => `// ===== ${f} =====\n` + readFileSync(join(here, 'src', f), 'utf8').trimEnd() + '\n');
const out = '// 취합함 뒷단 — 이 파일은 자동으로 만들어집니다. 직접 고치지 마세요.\n\n' + parts.join('\n');
mkdirSync(join(here, 'dist'), { recursive: true });
writeFileSync(join(here, 'dist', 'Code.gs'), out);
// 다른 학교가 깃허브에서 바로 복사해 갈 수 있게 저장소에도 같은 파일을 둔다.
writeFileSync(join(here, '..', 'docs', 'Code.gs'), out);
console.log('backend/dist/Code.gs', out.length, 'bytes');
