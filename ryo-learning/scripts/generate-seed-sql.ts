/**
 * 同梱の初期教材から Supabase 用の初期データ投入SQL（supabase/seed.sql）を生成する。
 *   npm run seed:sql
 * 何度実行しても同じ結果になる（on conflict で更新）。公式教材は owner_id = NULL。
 */
import { writeFileSync } from "node:fs";
import path from "node:path";
import { CATEGORIES, SEED_QUESTIONS, SEED_TERMS } from "../src/lib/content";
import { validateAll } from "../src/lib/content/validate";

const q = (v: unknown): string => {
  if (v === null || v === undefined) return "null";
  if (typeof v === "number") return String(v);
  if (typeof v === "boolean") return v ? "true" : "false";
  return `'${String(v).replace(/'/g, "''")}'`;
};
const arr = (a: string[]) => `array[${a.map(q).join(",")}]::text[]`;
const json = (v: unknown) => `${q(JSON.stringify(v))}::jsonb`;

const errors = validateAll(SEED_TERMS, SEED_QUESTIONS).filter((i) => i.severity === "error");
if (errors.length) {
  console.error(errors.slice(0, 20));
  throw new Error(`教材の検証エラー ${errors.length} 件`);
}

const out: string[] = ["-- 自動生成ファイル: scripts/generate-seed-sql.ts（手で編集しない）", "begin;"];

for (const c of CATEGORIES) {
  out.push(
    `insert into public.categories (id, name, short, description, target, sort_order, glyph) values (${[c.id, c.name, c.short, c.description, c.target, c.order, c.glyph].map(q).join(", ")}) on conflict (id) do update set name = excluded.name, short = excluded.short, description = excluded.description, target = excluded.target, sort_order = excluded.sort_order, glyph = excluded.glyph;`,
  );
}

for (const t of SEED_TERMS) {
  const cols = {
    key: q(t.id),
    owner_id: "null",
    category_id: q(t.category),
    term: q(t.term),
    reading: q(t.reading),
    summary: q(t.summary),
    detail: q(t.detail),
    purpose: q(t.purpose),
    example: q(t.example),
    usage: q(t.usage),
    pitfalls: q(t.pitfalls),
    related: arr(t.related),
    sources: json(t.sources),
    fiscal_year: q(t.fiscalYear),
    fiscal_year_kind: q(t.fiscalYearKind ?? null),
    valid_until: t.validUntil ? `${q(t.validUntil)}::date` : "null",
    previous: t.previous ? json(t.previous) : "null",
    last_verified: `${q(t.lastVerified)}::date`,
    level: q(t.level),
    status: q(t.status),
    version: q(t.version ?? 1),
  };
  const names = Object.keys(cols);
  out.push(
    `insert into public.terms (${names.join(", ")}) values (${Object.values(cols).join(", ")}) on conflict (owner_id, key) do update set ${names
      .filter((n) => n !== "key" && n !== "owner_id")
      .map((n) => `${n} = excluded.${n}`)
      .join(", ")};`,
  );
}

for (const qu of SEED_QUESTIONS) {
  const { id, category, termId, level, type, prompt, explanation, status, fiscalYear, version, custom: _c, updatedAt: _u, ...payload } = qu;
  const cols = {
    key: q(id),
    owner_id: "null",
    term_key: q(termId),
    category_id: q(category),
    type: q(type),
    level: q(level),
    prompt: q(prompt),
    explanation: q(explanation),
    payload: json(payload),
    status: q(status ?? null),
    fiscal_year: q(fiscalYear ?? null),
    version: q(version ?? 1),
  };
  const names = Object.keys(cols);
  out.push(
    `insert into public.questions (${names.join(", ")}) values (${Object.values(cols).join(", ")}) on conflict (owner_id, key) do update set ${names
      .filter((n) => n !== "key" && n !== "owner_id")
      .map((n) => `${n} = excluded.${n}`)
      .join(", ")};`,
  );
}
out.push("commit;");

const file = path.resolve(import.meta.dirname, "../supabase/seed.sql");
writeFileSync(file, out.join("\n") + "\n");
console.log(`seed.sql: ${CATEGORIES.length} categories, ${SEED_TERMS.length} terms, ${SEED_QUESTIONS.length} questions → ${file}`);
