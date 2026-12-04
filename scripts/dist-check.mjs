/* 构建产物与内容包必须同一个版本。
 *
 * `src/generated/content.json` 的哈希就是视图文件里写的 `contentVersion`；打包进去的
 * 内容版本一旦与它不一致，库里已经保存的 `.mcsview` 会在打开时报「内容版本不匹配」。
 * 这类事故不需要跑整套界面验收就能拦住，所以放进 `npm run check`。
 */
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';

const content = JSON.parse(await readFile(new URL('../src/generated/content.json', import.meta.url), 'utf8'));
let bundle = '';
try {
  bundle = await readFile(new URL('../dist/main.js', import.meta.url), 'utf8');
} catch {
  console.log('dist/main.js 尚未构建，跳过内容版本核对（先跑 npm run build）');
  process.exit(0);
}
const embedded = bundle.match(/version:\s*"([0-9a-f]{64})"/)?.[1] ?? null;
if (embedded !== content.version) {
  console.error(`内容版本不一致：content.json 是 ${content.version}，dist/main.js 内嵌 ${embedded ?? '(未找到)'}`);
  console.error('要同步内容请显式跑 npm run sync:content，然后重新构建。');
  process.exit(1);
}
console.log(`内容版本一致：${content.version}（${fileURLToPath(new URL('../dist/main.js', import.meta.url))}）`);
