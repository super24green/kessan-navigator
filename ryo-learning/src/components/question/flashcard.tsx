"use client";
import { Furi } from "@/components/furigana";
import { useRef, useState } from "react";
import type { FlashcardQuestion, Grade } from "@/lib/content/types";
import { GradeBar } from "./grade-bar";
import { Explanation } from "./explanation";
import type { OnAnswered } from "./types";

/**
 * 暗記カード：タップで裏返し、4段階で自己評価。
 * 裏返した後は左スワイプ＝忘れた、右スワイプ＝覚えている。
 */
export function FlashcardView({ q, onAnswered, intervals, termName }: { q: FlashcardQuestion; onAnswered: OnAnswered; intervals?: Partial<Record<Grade, string>>; termName?: string }) {
  const [flipped, setFlipped] = useState(false);
  const [dx, setDx] = useState(0);
  const start = useRef<{ x: number; y: number } | null>(null);

  const grade = (g: Grade) => onAnswered({ correct: g >= 3, grade: g });

  return (
    <div>
      <div
        className="flip-scene select-none"
        onPointerDown={(e) => (start.current = { x: e.clientX, y: e.clientY })}
        onPointerMove={(e) => flipped && start.current && setDx(e.clientX - start.current.x)}
        onPointerUp={(e) => {
          const s = start.current;
          start.current = null;
          const moved = s ? e.clientX - s.x : 0;
          setDx(0);
          if (flipped && Math.abs(moved) > 90) return grade(moved > 0 ? 3 : 1);
          if (Math.abs(moved) < 10) setFlipped((f) => !f);
        }}
        onPointerCancel={() => {
          start.current = null;
          setDx(0);
        }}
        style={{ transform: `translateX(${dx}px) rotate(${dx / 30}deg)`, transition: dx ? "none" : "transform 250ms var(--ease-spring)", touchAction: "pan-y" }}
      >
        <button
          type="button"
          aria-label={flipped ? "カードの表に戻す" : "カードを裏返して答えを見る"}
          aria-pressed={flipped}
          data-testid="flashcard"
          onKeyDown={(e) => {
            if (e.key === " " || e.key === "Enter") {
              e.preventDefault();
              setFlipped((f) => !f);
            }
          }}
          className={`flip-card relative block w-full min-h-[260px] text-left ${flipped ? "flipped" : ""}`}
        >
          <div className="flip-face absolute inset-0 card flex flex-col justify-center p-6">
            <p className="text-xs text-muted mb-2">問題</p>
            <p className="text-xl font-semibold leading-relaxed"><Furi text={q.prompt} /></p>
            <p className="mt-auto pt-6 text-center text-xs text-muted">タップして答えを見る</p>
          </div>
          <div className="flip-face flip-back absolute inset-0 card flex flex-col justify-center p-6 border-accent-300 dark:border-accent-700">
            <p className="text-xs text-muted mb-2">答え</p>
            <p className="text-lg font-semibold leading-relaxed whitespace-pre-wrap"><Furi text={q.answer} /></p>
            <p className="mt-auto pt-6 text-center text-xs text-muted">← 忘れた　｜　覚えている →</p>
          </div>
        </button>
      </div>
      {flipped ? (
        <div className="mt-4 animate-in">
          <GradeBar onGrade={grade} intervals={intervals} />
          <Explanation text={q.explanation} termId={q.termId} termName={termName} />
        </div>
      ) : (
        <button type="button" onClick={() => setFlipped(true)} className="tap mt-4 w-full rounded-2xl bg-accent-600 py-3.5 font-semibold text-white">
          答えを見る
        </button>
      )}
    </div>
  );
}
