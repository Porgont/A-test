// 版本号递增 + 打时间戳。用法：
//   node test/bump-version.mjs minor   → 1.0 → 1.1（新增功能）
//   node test/bump-version.mjs patch   → 1.1 → 1.1.1（仅修复问题）
//   node test/bump-version.mjs major   → 1.3 → 2.0（设计大变动用这个）
//   node test/bump-version.mjs set 1.4 → 直接设成 1.4
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { nextVersion } from "./release-version.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const file = join(here, "..", "src", "version.json");
const cur = JSON.parse(readFileSync(file, "utf8"));

const mode = process.argv[2] || "minor";
const next = nextVersion(cur.version, mode, process.argv[3]);

const d = new Date();
const pad = (n) => String(n).padStart(2, "0");
const stamp = d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + " " + pad(d.getHours()) + ":" + pad(d.getMinutes());

writeFileSync(file, JSON.stringify({ version: next, updated: stamp }, null, 2) + "\n");
console.log("版本 " + cur.version + " → " + next + "   更新于 " + stamp);
