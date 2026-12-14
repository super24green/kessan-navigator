"use client";
import { GRADE_LABEL, type Grade } from "@/lib/content/types";

const STYLE: Record<Grade, string> = {
  1: "bg-red-500/12 text-red-700 dark:text-red-300",
  2: "bg-amber-500/14 text-amber-700 dark:text-amber-300",
  3: "bg-accent-500/14 text-accent-700 dark:text-accent-200",
  4: "bg-emerald-500/14 text-emerald-700 dark:text-emerald-300",
};

/**
 * 理解度ボタン。correct=false なら「忘れた」だけ、true なら 2〜4、undefined（暗記カード）なら4段階。
 * intervals を渡すと次回の復習間隔を表示する。
 */
export function GradeBar({ onGrade, correct, intervals }: { onGrade: (g: Grade) => void; correct?: boolean; intervals?: Partial<Record<Grade, string>> }) {
  const grades: Grade[] = correct === undefined ? [1, 2, 3, 4] : correct ? [2, 3, 4] : [1];
  return (
    <div className={`grid gap-2 ${grades.length === 4 ? "grid-cols-4" : grades.length === 3 ? "grid-cols-3" : "grid-cols-1"}`} role="group" aria-label="理解度">
      {grades.map((g) => (
        <button
          key={g}
          type="button"
          onClick={() => onGrade(g)}
          data-grade={g}
          className={`tap rounded-2xl px-1 py-3 text-sm font-semibold leading-tight ${STYLE[g]}`}
        >
          {grades.length === 1 ? "次へ（復習に回す）" : GRADE_LABEL[g]}
          {intervals?.[g] && <span className="block text-[11px] font-normal opacity-75 mt-0.5">{intervals[g]}</span>}
        </button>
      ))}
    </div>
  );
}
