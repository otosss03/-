// 농구 게임을 고친 뒤 커밋 전에 실행: node scripts/basketball-version.mjs
// 새 버전 번호를 매겨서, 접속한 사람의 게임이 새로고침 없이 스스로 업데이트되게 한다.
import { readFileSync, writeFileSync } from 'node:fs';
const dir = process.argv[2] || new URL('../basketball/', import.meta.url).pathname, f = dir + 'index.html';
const build = process.argv[3] || new Date().toISOString().replace(/\D/g, '').slice(0, 14);
writeFileSync(f, readFileSync(f, 'utf8').replace(/(\?v=|BUILD = ')[0-9a-z]+/g, `$1${build}`));
writeFileSync(dir + 'version.json', JSON.stringify({ build }) + '\n');
console.log(build);
