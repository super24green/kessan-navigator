"use client";
import { Furi } from "@/components/furigana";
import { useMemo, useState } from "react";
import type { ChoiceQuestion, Grade, TrueFalseQuestion } from "@/lib/content/types";
import { seededRandom, shuffle } from "@/lib/text";
import { GradeBar } from "./grade-bar";
import { Explanation, Verdict } from "./explanation";
import type { OnAnswered } from "./types";

/** 四択：回答後、すべての選択肢について「なぜ正しい/誤りか」を表示 */
export function ChoiceView({ q, onAnswered, intervals, termName, seed }: { q: ChoiceQuestion; onAnswered: OnAnswered; intervals?: Partial<Record<Grade, string>>; termName?: string; seed?: string }) {
  const choices = useMemo(() => shuffle(q.choices, seededRandom(q.id + (seed ?? ""))), [q, seed]);
  const [picked, setPicked] = useState<number | null>(null);
  const answered = picked !== null;
  const correct = answered && choices[picked].correct;

  return (
    <div>
      <p className="text-lg font-semibold leading-relaxed mb-4"><Furi text={q.prompt} /></p>
      <ul className="space-y-2" role="list">
        {choices.map((c, i) => {
          const state = !answered ? "idle" : c.correct ? "right" : i === picked ? "wrong" : "dim";
          return (
            <li key={i}>
              <button
                type="button"
                disabled={answered}
                onClick={() => setPicked(i)}
                data-choice={i}
                className={`tap w-full text-left rounded-2xl border px-4 py-3 transition-colors ${
                  state === "right"
                    ? "border-emerald-500 bg-emerald-500/10"
                    : state === "wrong"
                      ? "border-red-500 bg-red-500/10"
                      : "border-subtle surface hover:border-accent-400"
                } disabled:pointer-events-none`}
              >
                <span className="flex gap-3">
                  <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full surface-2 text-xs font-bold">{"ABCD"[i]}</span>
                  <span className="font-medium"><Furi text={c.text} /></span>
                </span>
                {answered && (
                  <span className={`mt-2 block pl-9 text-sm ${state === "right" ? "text-emerald-700 dark:text-emerald-300" : "text-muted"}`}>
                    {c.correct ? "○ " : "× "}
                    <Furi text={c.reason} />
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      {answered && (
        <div className="mt-4 space-y-3">
          <Verdict correct={correct} />
          <Explanation text={q.explanation} termId={q.termId} termName={termName} />
          <GradeBar correct={correct} intervals={intervals} onGrade={(g) => onAnswered({ correct, grade: g })} />
        </div>
      )}
    </div>
  );
}

export function TrueFalseView({ q, onAnswered, intervals, termName }: { q: TrueFalseQuestion; onAnswered: OnAnswered; intervals?: Partial<Record<Grade, string>>; termName?: string }) {
  const [picked, setPicked] = useState<boolean | null>(null);
  const answered = picked !== null;
  const correct = answered && picked === q.answer;
  return (
    <div>
      <p className="text-lg font-semibold leading-relaxed mb-5"><Furi text={q.prompt} /></p>
      <div className="grid grid-cols-2 gap-3">
        {[true, false].map((v) => (
          <button
            key={String(v)}
            type="button"
            disabled={answered}
            onClick={() => setPicked(v)}
            aria-label={v ? "正しい（○）" : "誤り（×）"}
            className={`tap h-24 rounded-3xl text-4xl font-bold border ${
              answered && v === q.answer ? "border-emerald-500 bg-emerald-500/10 text-emerald-600" : answered && v === picked ? "border-red-500 bg-red-500/10 text-red-600" : "border-subtle surface"
            } disabled:pointer-events-none`}
          >
            {v ? "○" : "×"}
          </button>
        ))}
      </div>
      {answered && (
        <div className="mt-4 space-y-3">
          <Verdict correct={correct}>正解は「{q.answer ? "○（正しい）" : "×（誤り）"}」</Verdict>
          <Explanation text={q.explanation} termId={q.termId} termName={termName} />
          <GradeBar correct={correct} intervals={intervals} onGrade={(g) => onAnswered({ correct, grade: g })} />
        </div>
      )}
    </div>
  );
}
