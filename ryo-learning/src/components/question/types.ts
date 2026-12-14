import type { Grade } from "@/lib/content/types";

/** 問題を解き終えたときに親（セッション）へ返す結果 */
export interface AnswerOutcome {
  correct: boolean;
  grade: Grade;
}
export type OnAnswered = (o: AnswerOutcome) => void;
