"use client";
import { Furi } from "@/components/furigana";
import Link from "next/link";
import type { ReactNode } from "react";

export function Verdict({ correct, children }: { correct: boolean; children?: ReactNode }) {
  return (
    <div role="status" aria-live="polite" className={`animate-in rounded-2xl px-4 py-3 font-semibold ${correct ? "bg-emerald-500/14 text-emerald-700 dark:text-emerald-300" : "bg-red-500/12 text-red-700 dark:text-red-300"}`}>
      {correct ? "正解" : "不正解"}
      {children && <div className="mt-1 text-sm font-normal">{children}</div>}
    </div>
  );
}

export function Explanation({ text, termId, termName }: { text: string; termId?: string; termName?: string }) {
  return (
    <div className="animate-in mt-3 rounded-2xl surface-2 px-4 py-3 text-sm leading-relaxed">
      <p className="font-semibold mb-1">解説</p>
      <p className="whitespace-pre-wrap"><Furi text={text} /></p>
      {termId && (
        <Link href={`/term/${termId}`} className="mt-2 inline-block text-accent-600 dark:text-accent-300 font-medium">
          「{termName ?? "用語"}」の教材を見る →
        </Link>
      )}
    </div>
  );
}
