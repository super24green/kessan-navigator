/* 教材の件数・検証結果のレポート。エラーがあれば終了コード1。 */
import { CATEGORIES, SEED_QUESTIONS, SEED_TERMS } from "../src/lib/content";
import { validateAll } from "../src/lib/content/validate";

const issues = validateAll(SEED_TERMS, SEED_QUESTIONS);
const errors = issues.filter((i) => i.severity === "error");
const warnings = issues.filter((i) => i.severity !== "error");

console.log("カテゴリ別件数（問題数/目標・用語数・難易度 初/中/実務・形式）");
let total = 0;
for (const c of CATEGORIES) {
  const qs = SEED_QUESTIONS.filter((q) => q.category === c.id);
  const ts = SEED_TERMS.filter((t) => t.category === c.id);
  total += qs.length;
  const lv = [1, 2, 3].map((l) => qs.filter((q) => q.level === l).length).join("/");
  const types: Record<string, number> = {};
  for (const q of qs) types[q.type] = (types[q.type] ?? 0) + 1;
  const mark = qs.length === c.target ? "OK" : "NG";
  console.log(`${mark} ${c.name}: ${qs.length}/${c.target} 用語${ts.length} 難易度${lv} ${JSON.stringify(types)}`);
}
console.log(`合計 ${total} 問 / 用語 ${SEED_TERMS.length}`);
for (const w of warnings) console.log(`WARN ${w.id} ${w.field}: ${w.message}`);
for (const e of errors) console.log(`ERROR ${e.id} ${e.field}: ${e.message}`);
console.log(`エラー ${errors.length} 件 / 警告 ${warnings.length} 件`);
const countOk = CATEGORIES.every((c) => SEED_QUESTIONS.filter((q) => q.category === c.id).length === c.target);
if (errors.length > 0 || !countOk) process.exit(1);
