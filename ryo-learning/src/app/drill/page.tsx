"use client";
import { useState } from "react";
import { PageHeader, Pill } from "@/components/ui";
import { NumericView } from "@/components/question/input";
import { DRILL_LABEL, generateDrill, type DrillKind } from "@/lib/learning/numeric";
import { uuid } from "@/lib/id";

const KINDS = Object.keys(DRILL_LABEL) as DrillKind[];

/** 数字感覚トレーニング：毎回ランダムに生成（記録は件数・正答率のみ画面内で表示） */
export default function DrillPage() {
  const [kind, setKind] = useState<DrillKind | "mix">("mix");
  const [seed, setSeed] = useState(() => uuid());
  const [score, setScore] = useState({ done: 0, correct: 0 });
  const q = generateDrill(kind, seed);
  return (
    <div>
      <PageHeader title="数字感覚トレーニング" subtitle="％→円、ポイント差、増減率、利益率、税込・税抜を暗算で" />
      <div className="mb-4 flex gap-1.5 overflow-x-auto pb-1 -mx-4 px-4" role="group" aria-label="問題の種類">
        {(["mix", ...KINDS] as const).map((k) => (
          <button
            key={k}
            onClick={() => {
              setKind(k);
              setSeed(uuid());
            }}
            aria-pressed={kind === k}
            className={`tap shrink-0 rounded-full px-3 py-1.5 text-sm ${kind === k ? "bg-accent-600 text-white" : "surface-2"}`}
          >
            {k === "mix" ? "ミックス" : DRILL_LABEL[k]}
          </button>
        ))}
      </div>
      <p className="mb-3 text-sm text-muted" aria-live="polite">
        <Pill>
          {score.done}問中 {score.correct}問正解
        </Pill>
      </p>
      <div key={seed} className="animate-in">
        <NumericView
          q={q}
          onAnswered={(o) => {
            setScore((s) => ({ done: s.done + 1, correct: s.correct + (o.correct ? 1 : 0) }));
            setSeed(uuid());
          }}
        />
      </div>
    </div>
  );
}
