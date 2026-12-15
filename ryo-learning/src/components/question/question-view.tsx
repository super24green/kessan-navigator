"use client";
import type { Grade, Question } from "@/lib/content/types";
import { FlashcardView } from "./flashcard";
import { ChoiceView, TrueFalseView } from "./choice";
import { ClozeView, NumericView } from "./input";
import { JournalView } from "./journal";
import type { OnAnswered } from "./types";

/** 問題形式に応じた画面を出し分ける（key を変えると状態がリセットされる） */
export function QuestionView({ q, onAnswered, intervals, termName }: { q: Question; onAnswered: OnAnswered; intervals?: Partial<Record<Grade, string>>; termName?: string }) {
  const p = { onAnswered, intervals, termName };
  switch (q.type) {
    case "flashcard":
      return <FlashcardView q={q} {...p} />;
    case "choice":
      return <ChoiceView q={q} {...p} />;
    case "truefalse":
      return <TrueFalseView q={q} {...p} />;
    case "cloze":
      return <ClozeView q={q} {...p} />;
    case "numeric":
      return <NumericView q={q} {...p} />;
    case "journal":
      return <JournalView q={q} {...p} />;
    default:
      return <p className="text-muted">この形式は実務シミュレーション画面で解きます。</p>;
  }
}
