"use client";
import Link from "next/link";
import { useApp } from "@/components/providers";
import { Card, LinkButton, Loading, PageHeader, SectionTitle } from "@/components/ui";
import { useStats } from "@/hooks/useStats";
import { CATEGORIES, EXAM_CATEGORIES } from "@/lib/content/categories";
import { EXAM_SIZE } from "@/lib/learning/plan";
import { QUESTION_TYPE_LABEL, type QuestionType } from "@/lib/content/types";

const TYPES: QuestionType[] = ["flashcard", "choice", "truefalse", "cloze", "journal", "numeric"];

export default function StudyMenu() {
  const { content } = useApp();
  const stats = useStats();
  if (!content || !stats) return <Loading />;
  return (
    <div>
      <PageHeader title="学習" subtitle={`教材 ${content.questions.length}問・用語 ${content.terms.length}件`} />
      <div className="grid gap-3">
        <LinkButton href="/study/run?mode=auto" size="lg">
          今日の学習（自動で出題）
        </LinkButton>
        <div className="grid grid-cols-2 gap-3">
          <LinkButton href="/study/run?mode=review" variant="secondary">
            復習だけ（{stats.dueNow}問）
          </LinkButton>
          <LinkButton href="/study/run?mode=weak" variant="secondary">
            苦手を集中練習
          </LinkButton>
        </div>
      </div>

      <SectionTitle>資格の範囲で学ぶ</SectionTitle>
      <p className="-mt-1 mb-2 text-xs text-muted">試験を受けなくても使えます。「今日の学習」とは別枠です（設定の「「今日の学習」に出す分野」で選んだ場合だけ混ざります）。</p>
      <div className="grid gap-2">
        {EXAM_CATEGORIES.map((c) => {
          const s = stats.categories.find((x) => x.id === c.id)!;
          return (
            <Card key={c.id} data-testid={`exam-${c.id}`}>
              <div className="flex items-center gap-3">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-amber-500/15 text-lg font-bold text-amber-700 dark:text-amber-300">{c.glyph}</span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{c.exam!.name}</span>
                  <span className="block text-xs text-muted">
                    {s.attempted}/{s.total}問 学習済み・理解度 {Math.round(s.understanding * 100)}%
                  </span>
                </span>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <LinkButton href={`/study/run?mode=category&cat=${c.id}`} variant="secondary" size="sm">
                  順番に学習
                </LinkButton>
                <LinkButton href={`/study/run?mode=exam&cat=${c.id}`} size="sm">
                  模擬テスト（{EXAM_SIZE}問）
                </LinkButton>
              </div>
              <p className="mt-2 text-[11px] text-muted leading-relaxed">{c.exam!.note}</p>
            </Card>
          );
        })}
      </div>

      <SectionTitle>分野別</SectionTitle>
      <div className="grid gap-2 sm:grid-cols-2">
        {CATEGORIES.filter((c) => !c.exam).map((c) => {
          const s = stats.categories.find((x) => x.id === c.id)!;
          return (
            <Link key={c.id} href={`/study/run?mode=category&cat=${c.id}`} className="card tap flex items-center gap-3 p-3">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-accent-500/12 text-lg font-bold text-accent-700 dark:text-accent-200">{c.glyph}</span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{c.name}</span>
                <span className="block text-xs text-muted">
                  {s.attempted}/{s.total}問 学習済み・理解度 {Math.round(s.understanding * 100)}%
                </span>
                <span className="mt-1 block h-1.5 rounded-full surface-2 overflow-hidden">
                  <span className="block h-full bg-accent-500" style={{ width: `${s.understanding * 100}%` }} />
                </span>
              </span>
            </Link>
          );
        })}
      </div>

      <SectionTitle>形式別</SectionTitle>
      <div className="flex flex-wrap gap-2">
        {TYPES.map((t) => (
          <LinkButton key={t} href={`/study/run?mode=type&type=${t}`} variant="secondary" size="sm">
            {QUESTION_TYPE_LABEL[t]}
          </LinkButton>
        ))}
      </div>

      <SectionTitle>トレーニング</SectionTitle>
      <div className="grid grid-cols-2 gap-3">
        <Card>
          <Link href="/drill" className="block">
            <p className="font-semibold">数字感覚トレーニング</p>
            <p className="text-xs text-muted">ランダム生成の計算問題を何度でも</p>
          </Link>
        </Card>
        <Card>
          <Link href="/practice" className="block">
            <p className="font-semibold">実務シミュレーション</p>
            <p className="text-xs text-muted">自由記述＋AI評価（参考）</p>
          </Link>
        </Card>
      </div>
    </div>
  );
}
