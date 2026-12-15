"use client";
import { Furi } from "@/components/furigana";
import { useState } from "react";
import type { ClozeQuestion, Grade, NumericQuestion } from "@/lib/content/types";
import { gradeCloze, gradeNumeric } from "@/lib/learning/grading";
import { formatNumber } from "@/lib/text";
import { GradeBar } from "./grade-bar";
import { Explanation, Verdict } from "./explanation";
import type { OnAnswered } from "./types";

export function ClozeView({ q, onAnswered, intervals, termName }: { q: ClozeQuestion; onAnswered: OnAnswered; intervals?: Partial<Record<Grade, string>>; termName?: string }) {
  const [value, setValue] = useState("");
  const [result, setResult] = useState<boolean | null>(null);
  const [before, after] = q.prompt.split("＿＿");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (result === null && value.trim()) setResult(gradeCloze(q, value));
      }}
    >
      <p className="text-lg font-semibold leading-loose mb-4">
        <Furi text={before} />
        <span className="mx-1 inline-block min-w-16 border-b-2 border-accent-500 px-1 text-accent-600 dark:text-accent-300">{result === null ? "　" : q.accepted[0]}</span>
        {after !== undefined && <Furi text={after} />}
      </p>
      <label className="block text-sm text-muted mb-1" htmlFor={`cz-${q.id}`}>
        空欄に入る語句
      </label>
      <div className="flex gap-2">
        <input
          id={`cz-${q.id}`}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          disabled={result !== null}
          autoComplete="off"
          maxLength={100}
          className="h-12 flex-1 rounded-2xl border border-subtle surface px-4 text-lg outline-none focus:border-accent-500"
        />
        <button type="submit" disabled={result !== null || !value.trim()} className="tap h-12 rounded-2xl bg-accent-600 px-5 font-semibold text-white disabled:opacity-40">
          回答
        </button>
      </div>
      {result !== null && (
        <div className="mt-4 space-y-3">
          <Verdict correct={result}>正解：{q.accepted[0]}</Verdict>
          <Explanation text={q.explanation} termId={q.termId} termName={termName} />
          <GradeBar correct={result} intervals={intervals} onGrade={(g) => onAnswered({ correct: result, grade: g })} />
        </div>
      )}
    </form>
  );
}

export function NumericView({ q, onAnswered, intervals, termName }: { q: NumericQuestion; onAnswered: OnAnswered; intervals?: Partial<Record<Grade, string>>; termName?: string }) {
  const [value, setValue] = useState("");
  const [res, setRes] = useState<ReturnType<typeof gradeNumeric> | null>(null);
  const [invalid, setInvalid] = useState(false);
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (res) return;
        const r = gradeNumeric(q, value);
        if (r.parsed === null) return setInvalid(true);
        setInvalid(false);
        setRes(r);
      }}
    >
      <p className="text-lg font-semibold leading-relaxed mb-4"><Furi text={q.prompt} /></p>
      <label className="block text-sm text-muted mb-1" htmlFor={`nm-${q.id}`}>
        答え（{q.unit}）　「1.5万」「150,000」なども入力できます
      </label>
      <div className="flex gap-2">
        <div className="relative flex-1">
          <input
            id={`nm-${q.id}`}
            inputMode="decimal"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            disabled={!!res}
            autoComplete="off"
            maxLength={30}
            aria-invalid={invalid}
            className="h-12 w-full rounded-2xl border border-subtle surface pl-4 pr-14 text-lg tabular-nums outline-none focus:border-accent-500"
          />
          <span className="absolute right-4 top-1/2 -translate-y-1/2 text-muted">{q.unit}</span>
        </div>
        <button type="submit" disabled={!!res || !value.trim()} className="tap h-12 rounded-2xl bg-accent-600 px-5 font-semibold text-white disabled:opacity-40">
          回答
        </button>
      </div>
      {invalid && <p className="mt-2 text-sm text-red-600">数値として読み取れませんでした。数字で入力してください。</p>}
      {res && (
        <div className="mt-4 space-y-3">
          <Verdict correct={res.correct}>
            正解：{formatNumber(q.answer)}
            {q.unit}
            {!res.correct && res.diff !== null && `（あなたの答えとの差：${res.diff > 0 ? "+" : ""}${formatNumber(res.diff)}${q.unit}）`}
          </Verdict>
          <div className="rounded-2xl bg-accent-500/10 px-4 py-3 text-sm">
            <p className="font-semibold mb-1">暗算のしかた</p>
            <p className="whitespace-pre-wrap"><Furi text={q.method} /></p>
          </div>
          <Explanation text={q.explanation} termId={q.termId} termName={termName} />
          <GradeBar correct={res.correct} intervals={intervals} onGrade={(g) => onAnswered({ correct: res.correct, grade: g })} />
        </div>
      )}
    </form>
  );
}
