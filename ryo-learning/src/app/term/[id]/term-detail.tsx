"use client";
import { Furi } from "@/components/furigana";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useApp } from "@/components/providers";
import { AiTutor } from "@/components/ai-tutor";
import { Empty, LinkButton, Loading, Notice, Pill, StatusBadge } from "@/components/ui";
import { IconBack, IconStar } from "@/components/icons";
import { useLive } from "@/hooks/useLive";
import { useLearningData } from "@/hooks/useStats";
import { addHistory, getBookmarks, getVersions, toggleBookmark } from "@/lib/db/local";
import { CATEGORY_MAP } from "@/lib/content/categories";
import { LEVEL_LABEL, type Term } from "@/lib/content/types";
import { currentTaxYear, detectStale, termForYear } from "@/lib/content/lifecycle";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section className="py-3 border-t border-subtle first:border-t-0">
      <h2 className="text-xs font-semibold text-muted mb-1">{label}</h2>
      <div className="leading-relaxed whitespace-pre-wrap">{children}</div>
    </section>
  );
}

export function TermDetail({ id }: { id: string }) {
  const { content, settings } = useApp();
  const bookmarks = useLive(getBookmarks, ["bookmarks"]);
  const versions = useLive(() => getVersions(id), ["versions"], [id]);
  const { logs } = useLearningData();
  const term = content?.termMap.get(id);
  const [year, setYear] = useState<number | null>(null);

  useEffect(() => {
    if (term) addHistory(term.id);
  }, [term]);

  const learner = useMemo(() => {
    if (!content || !logs) return { answers: 0, wrong: 0, recentMistakes: [] };
    const qids = new Set(content.questions.filter((q) => q.termId === id).map((q) => q.id));
    const mine = logs.filter((l) => qids.has(l.questionId)).sort((a, b) => b.reviewedAt.localeCompare(a.reviewedAt));
    return {
      answers: mine.length,
      wrong: mine.filter((l) => !l.correct).length,
      recentMistakes: [...new Set(mine.filter((l) => !l.correct).map((l) => l.questionId))].slice(0, 3).map((q) => content.questionMap.get(q)?.prompt ?? "").filter(Boolean),
    };
  }, [content, logs, id]);

  if (!content) return <Loading />;
  if (!term)
    return (
      <Empty title="用語が見つかりません">
        <Link href="/dictionary" className="text-accent-600">
          辞典に戻る
        </Link>
      </Empty>
    );

  const viewYear = year ?? settings.fiscalYearView ?? term.fiscalYear;
  const view = termForYear(term, viewYear);
  const stale = detectStale([term])[0];
  const bookmarked = !!bookmarks?.some((b) => b.termId === term.id);
  const related = term.related.map((r) => content.termMap.get(r)).filter((t): t is Term => !!t);
  const qCount = content.questions.filter((q) => q.termId === term.id).length;
  const years = term.fiscalYear !== null ? [term.fiscalYear, ...(term.previous ? [term.previous.fiscalYear] : [])] : [];

  return (
    <article className="animate-in">
      <div className="mb-3 flex items-center justify-between">
        <button onClick={() => history.back()} className="tap -ml-2 flex items-center gap-1 rounded-xl px-2 py-1 text-sm text-muted">
          <IconBack width={18} height={18} />
          戻る
        </button>
        <button
          onClick={() => toggleBookmark(term.id)}
          aria-pressed={bookmarked}
          aria-label={bookmarked ? "お気に入りから外す" : "お気に入りに追加"}
          className={`tap grid h-10 w-10 place-items-center rounded-full surface-2 ${bookmarked ? "text-amber-500" : "text-muted"}`}
        >
          <IconStar filled={bookmarked} />
        </button>
      </div>

      <header>
        <div className="flex flex-wrap gap-1.5 mb-2">
          <Pill>{CATEGORY_MAP[term.category].name}</Pill>
          <Pill>{LEVEL_LABEL[term.level]}</Pill>
          <StatusBadge status={term.status} />
          {term.custom && <Pill>追加・編集した教材</Pill>}
        </div>
        <h1 className="text-2xl font-bold tracking-tight">{term.term}</h1>
        <p className="text-sm text-muted">{term.reading}</p>
      </header>

      {years.length > 0 && (
        <div className="mt-3 flex items-center gap-2" role="group" aria-label="適用年度の切り替え">
          <span className="text-xs text-muted">適用年度</span>
          {years.map((y) => (
            <button key={y} onClick={() => setYear(y)} aria-pressed={view.year === y || (!view.showingPrevious && y === term.fiscalYear && view.year === term.fiscalYear)} className={`tap rounded-full px-3 py-1 text-sm ${(view.showingPrevious ? y !== term.fiscalYear : y === term.fiscalYear) ? "bg-accent-600 text-white" : "surface-2"}`}>
              {y}年{term.fiscalYearKind === "fiscal" ? "度" : "分"}
              {y === term.fiscalYear ? "（現行）" : "（改正前）"}
            </button>
          ))}
        </div>
      )}

      <div className="mt-3 space-y-2">
        {term.status !== "verified" && (
          <Notice tone="warn">
            この教材は{term.status === "unverified" ? "根拠資料との照合が未完了" : term.status === "needs_update" ? "更新が必要な状態" : "確認待ち"}です。実務で使う前に、下の根拠資料で最新の内容を確認してください。
          </Notice>
        )}
        {stale && <Notice tone="error">{stale.message}</Notice>}
        {term.fiscalYear !== null && term.fiscalYear < currentTaxYear() && term.fiscalYearKind === "calendar" && !stale && <Notice tone="warn">{term.fiscalYear}年分の内容です。</Notice>}
        {view.unavailable && <Notice tone="warn">選択した年度の内容はこの教材に登録されていません。</Notice>}
      </div>

      <div className="card mt-4 px-4 py-1">
        {view.showingPrevious ? (
          <Field label={`改正前（${view.year}年）の内容`}>
            <span className="rounded bg-amber-500/12 px-1"><Furi text={view.previousSummary} /></span>
            <span className="block mt-2 text-sm text-muted">現行（{term.fiscalYear}年）：<Furi text={term.summary} /></span>
          </Field>
        ) : (
          <Field label="定義">
            <span className="text-lg font-medium"><Furi text={term.summary} /></span>
          </Field>
        )}
        <Field label="詳しい解説"><Furi text={term.detail} /></Field>
        <Field label="制度の目的"><Furi text={term.purpose} /></Field>
        <Field label="具体的な金額例">
          <span className="block rounded-xl bg-accent-500/8 px-3 py-2"><Furi text={term.example} /></span>
        </Field>
        <Field label="実務での使用場面"><Furi text={term.usage} /></Field>
        <Field label="間違えやすいポイント">
          <span className="block rounded-xl bg-red-500/8 px-3 py-2"><Furi text={term.pitfalls} /></span>
        </Field>
        {term.previous && !view.showingPrevious && (
          <Field label={`改正前（${term.previous.fiscalYear}年）との比較`}>
            <span className="text-sm"><Furi text={term.previous.summary} /></span>
          </Field>
        )}
        <Field label="関連用語">
          <span className="flex flex-wrap gap-2">
            {related.map((r) => (
              <Link key={r.id} href={`/term/${r.id}`} className="tap rounded-full surface-2 px-3 py-1 text-sm">
                {r.term}
              </Link>
            ))}
            <Link href={`/map?focus=${term.id}`} className="tap rounded-full border border-accent-400 px-3 py-1 text-sm text-accent-600">
              知識マップで見る
            </Link>
          </span>
        </Field>
        <Field label="根拠資料・参照URL">
          {term.sources.length ? (
            <ul className="space-y-1">
              {term.sources.map((s) => (
                <li key={s.url}>
                  <a href={s.url} target="_blank" rel="noopener noreferrer" className="text-accent-600 dark:text-accent-300 underline-offset-2 hover:underline break-all">
                    {s.title}
                  </a>
                  <span className="text-xs text-muted">（{s.publisher}）</span>
                </li>
              ))}
            </ul>
          ) : (
            <span className="text-red-600">根拠資料が登録されていません</span>
          )}
        </Field>
        <Field label="教材情報">
          <span className="grid grid-cols-2 gap-1 text-sm">
            <span className="text-muted">適用年度</span>
            <span>{term.fiscalYear ? `${term.fiscalYear}年${term.fiscalYearKind === "fiscal" ? "度" : "分"}` : "年度共通"}</span>
            <span className="text-muted">最終確認日</span>
            <span>{term.lastVerified}</span>
            {term.validUntil && (
              <>
                <span className="text-muted">有効期限</span>
                <span>{term.validUntil}</span>
              </>
            )}
            <span className="text-muted">確認状態</span>
            <span>
              <StatusBadge status={term.status} />
            </span>
            <span className="text-muted">版</span>
            <span>
              v{term.version ?? 1}
              {versions?.length ? `（変更履歴 ${versions.length}件）` : ""}
            </span>
          </span>
        </Field>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2">
        <LinkButton href={`/study/run?mode=term&term=${term.id}`} className={qCount ? "" : "pointer-events-none opacity-40"}>
          この用語の問題（{qCount}）
        </LinkButton>
        <LinkButton href={`/manage/edit?id=${term.id}`} variant="secondary">
          編集・年度更新
        </LinkButton>
      </div>

      {versions && versions.length > 0 && (
        <details className="card mt-4 p-4">
          <summary className="cursor-pointer font-semibold">変更履歴</summary>
          <ul className="mt-2 space-y-2 text-sm">
            {versions.map((v) => (
              <li key={v.id} className="border-t border-subtle pt-2">
                v{v.version}・{new Date(v.changedAt).toLocaleString("ja-JP")}・{v.reason}
                <span className="block text-muted line-clamp-2">{"summary" in v.snapshot ? v.snapshot.summary : v.snapshot.prompt}</span>
              </li>
            ))}
          </ul>
        </details>
      )}

      <div className="mt-4">
        <AiTutor term={term} related={related} learner={learner} />
      </div>
    </article>
  );
}
