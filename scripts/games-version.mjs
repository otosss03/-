// 미니게임(농구, 복싱, 고르는 화면)을 고친 뒤 커밋 전에 실행: node scripts/games-version.mjs
// 새 버전 번호를 매겨서, 접속한 사람의 게임이 새로고침 없이 스스로 업데이트되게 한다.
import { readFileSync, writeFileSync } from 'node:fs';
const root = new URL('../', import.meta.url).pathname, build = new Date().toISOString().replace(/\D/g, '').slice(0, 14);
for (const d of ['games', 'basketball', 'boxing']) {
  const f = `${root}${d}/index.html`; writeFileSync(f, readFileSync(f, 'utf8').replace(/(\?v=|BUILD = ')[0-9a-z]+/g, `$1${build}`));
  writeFileSync(`${root}${d}/version.json`, JSON.stringify({ build }) + '\n');
}
console.log(build);
