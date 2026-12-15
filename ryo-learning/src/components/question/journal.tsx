"use client";
import { Furi } from "@/components/furigana";
import { useState } from "react";
import { TAX_CATEGORIES, type Grade, type JournalQuestion, type TaxCategory } from "@/lib/content/types";
import { gradeJournal, type JournalLineInput, type JournalResult } from "@/lib/learning/grading";
import { parseJapaneseNumber } from "@/lib/text";
import { GradeBar } from "./grade-bar";
import { Explanation, Verdict } from "./explanation";
import type { OnAnswered } from "./types";

interface Row {
  side: "debit" | "credit";
  account: string;
  amount: string;
  tax: TaxCategory | "";
}
const emptyRow = (side: Row["side"]): Row => ({ side, account: "", amount: "", tax: "" });
const VERDICT = { ok: "○ 正しい", amount: "× 金額が違います", tax: "△ 税区分が違います", missing: "× この行がありません" } as const;
const yenFmt = (n: number) => n.toLocaleString("ja-JP");

/** 仕訳トレーニング：借方・貸方・勘定科目・金額・消費税区分を入力し、行の順序を問わず採点 */
export function JournalView({ q, onAnswered, intervals, termName }: { q: JournalQuestion; onAnswered: OnAnswered; intervals?: Partial<Record<Grade, string>>; termName?: string }) {
  const [rows, setRows] = useState<Row[]>([emptyRow("debit"), emptyRow("credit")]);
  const [result, setResult] = useState<JournalResult | null>(null);
  const [error, setError] = useState("");

  const update = (i: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const inputs: JournalLineInput[] = rows.map((r) => ({ side: r.side, account: r.account, amount: parseJapaneseNumber(r.amount), tax: r.tax }));
  const debit = inputs.filter((l) => l.side === "debit").reduce((s, l) => s + (l.amount ?? 0), 0);
  const credit = inputs.filter((l) => l.side === "credit").reduce((s, l) => s + (l.amount ?? 0), 0);

  const submit = () => {
    const filled = rows.filter((r) => r.account);
    if (!filled.some((r) => r.side === "debit") || !filled.some((r) => r.side === "credit")) return setError("借方と貸方の両方を入力してください。");
    if (filled.some((r) => parseJapaneseNumber(r.amount) === null || (!q.noTax && !r.tax))) return setError(q.noTax ? "入力した行の金額を入力してください。" : "入力した行の金額と税区分を入力してください。");
    setError("");
    setResult(gradeJournal(q, inputs));
  };

  return (
    <div>
      <p className="text-lg font-semibold leading-relaxed"><Furi text={q.prompt} /></p>
      <div className="mt-3 rounded-2xl surface-2 px-4 py-3 text-sm space-y-2">
        <p>
          <span className="font-semibold">取引の背景：</span>
          <Furi text={q.background} />
        </p>
        {q.assumptions.length > 0 && <div>
          <span className="font-semibold">前提条件：</span>
          <ul className="list-disc pl-5">
            {q.assumptions.map((a) => (
              <li key={a}><Furi text={a} /></li>
            ))}
          </ul>
        </div>}
      </div>

      <div className="mt-4 space-y-3" aria-label="仕訳入力">
        {rows.map((r, i) => (
          <fieldset key={i} disabled={!!result} className="card p-3 grid grid-cols-[auto_1fr] gap-2 items-center">
            <legend className="sr-only">{i + 1}行目</legend>
            <div className="flex rounded-xl surface-2 p-0.5 text-sm font-semibold" role="radiogroup" aria-label="借方・貸方">
              {(["debit", "credit"] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  role="radio"
                  aria-checked={r.side === s}
                  onClick={() => update(i, { side: s })}
                  className={`tap rounded-lg px-3 py-1.5 ${r.side === s ? "surface shadow-sm text-accent-700 dark:text-accent-200" : "text-muted"}`}
                >
                  {s === "debit" ? "借方" : "貸方"}
                </button>
              ))}
            </div>
            <select aria-label="勘定科目" value={r.account} onChange={(e) => update(i, { account: e.target.value })} className="h-10 rounded-xl border border-subtle surface px-2">
              <option value="">勘定科目を選択</option>
              {q.accountOptions.map((a) => (
                <option key={a}>{a}</option>
              ))}
            </select>
            <input
              aria-label="金額"
              inputMode="numeric"
              placeholder="金額"
              value={r.amount}
              onChange={(e) => update(i, { amount: e.target.value })}
              className="h-10 rounded-xl border border-subtle surface px-3 tabular-nums col-span-1 w-32"
            />
            <div className="flex gap-2">
              {!q.noTax && <select aria-label="消費税区分" value={r.tax} onChange={(e) => update(i, { tax: e.target.value as TaxCategory })} className="h-10 flex-1 rounded-xl border border-subtle surface px-2">
                <option value="">税区分</option>
                {TAX_CATEGORIES.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>}
              {q.noTax && <span className="flex-1" />}
              {rows.length > 2 && (
                <button type="button" aria-label="この行を削除" onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))} className="tap h-10 w-10 rounded-xl surface-2 text-muted">
                  ×
                </button>
              )}
            </div>
          </fieldset>
        ))}
      </div>
      {!result && (
        <>
          <div className="mt-2 flex gap-2">
            <button type="button" onClick={() => setRows((r) => [...r, emptyRow("debit")])} className="tap rounded-xl surface-2 px-3 py-2 text-sm">
              ＋借方の行
            </button>
            <button type="button" onClick={() => setRows((r) => [...r, emptyRow("credit")])} className="tap rounded-xl surface-2 px-3 py-2 text-sm">
              ＋貸方の行
            </button>
          </div>
          <p className={`mt-3 text-sm tabular-nums ${debit === credit && debit > 0 ? "text-emerald-600" : "text-muted"}`}>
            借方合計 {yenFmt(debit)}　貸方合計 {yenFmt(credit)} {debit === credit && debit > 0 ? "（一致）" : "（貸借を一致させましょう）"}
          </p>
          {error && <p className="mt-2 text-sm text-red-600" role="alert">{error}</p>}
          <button type="button" onClick={submit} className="tap mt-3 w-full rounded-2xl bg-accent-600 py-3.5 font-semibold text-white">
            採点する
          </button>
        </>
      )}
      {result && (
        <div className="mt-4 space-y-3">
          <Verdict correct={result.correct}>部分点 {Math.round(result.score * 100)}%{!result.balanced && "・貸借が一致していません"}</Verdict>
          <div className="card overflow-hidden p-0">
            <table className="w-full text-sm">
              <caption className="sr-only">正解の仕訳</caption>
              <thead className="surface-2 text-muted">
                <tr>
                  <th className="px-3 py-2 text-left font-medium">正解</th>
                  <th className="px-3 py-2 text-right font-medium">金額</th>
                  <th className="px-3 py-2 text-left font-medium">判定</th>
                </tr>
              </thead>
              <tbody>
                {result.expected.map((e, i) => (
                  <tr key={i} className="border-t border-subtle">
                    <td className="px-3 py-2">
                      <span className="text-muted">{e.line.side === "debit" ? "借" : "貸"}</span> {e.line.account}
                      {!q.noTax && <span className="block text-xs text-muted">{e.line.tax}</span>}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{yenFmt(e.line.amount)}</td>
                    <td className={`px-3 py-2 ${e.verdict === "ok" ? "text-emerald-600" : "text-red-600"}`}>{VERDICT[e.verdict]}</td>
                  </tr>
                ))}
                {result.extra.map((x, i) => (
                  <tr key={`x${i}`} className="border-t border-subtle text-red-600">
                    <td className="px-3 py-2">
                      {x.side === "debit" ? "借" : "貸"} {x.account}
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">{yenFmt(x.amount ?? 0)}</td>
                    <td className="px-3 py-2">× 不要な行</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {q.alternatives && (
            <div className="rounded-2xl bg-accent-500/10 px-4 py-3 text-sm">
              <p className="font-semibold mb-1">ほかに考えられる処理</p>
              <p>{q.alternatives}</p>
            </div>
          )}
          <Explanation text={q.explanation} termId={q.termId} termName={termName} />
          <GradeBar correct={result.correct} intervals={intervals} onGrade={(g) => onAnswered({ correct: result.correct, grade: g })} />
        </div>
      )}
    </div>
  );
}
