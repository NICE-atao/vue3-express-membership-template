/**
 * 测试运行器：依次执行所有 e2e 测试文件，汇总结果。
 * 用法：npm test（需先启动后端：cd server && npm run dev）
 */
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const suites = ["e2e-core.mjs", "e2e-features.mjs"];

let failed = 0;
for (const file of suites) {
  console.log(`\n──────── ${file} ────────\n`);
  const r = spawnSync(process.execPath, ["--no-warnings", path.join(here, file)], {
    stdio: "inherit",
  });
  if (r.status !== 0) failed++;
}

console.log(
  failed
    ? `\n❌ ${failed} 个测试套件存在失败项`
    : "\n✅ 全部测试套件通过"
);
process.exitCode = failed ? 1 : 0;