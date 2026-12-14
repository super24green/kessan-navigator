"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useDeferredValue, useMemo, useState } from "react";
import { useApp } from "@/components/providers";
import { Empty, Loading, PageHeader, StatusBadge } from "@/components/ui";
import { IconSearch } from "@/components/icons";
import { useLive } from "@/hooks/useLive";
import { getBookmarks, getHistory } from "@/lib/db/local";
import { CATEGORIES, CATEGORY_MAP } from "@/lib/content/categories";
import type { CategoryId, Term } from "@/lib/content/types";

const MATCH_LABEL = { term: "", reading: "読み一致", summary: "定義に一致", detail: "解説に一致", similar: "似た用語" } as const;
type Tab = "search" | "bookmarks" | "history";

export function Dictionary() {
  const { content } = useApp();
  const params = useSearchParams();
  const router = useRouter();
  const [query, setQuery] = useState(params.get("q") ?? "");
  const [cat, setCat] = useState<CategoryId | null>((params.get("cat") as CategoryId) ?? null);
  const [tab, setTab] = useState<Tab>("search");
  const deferred = useDeferredValue(query);
  const bookmarks = useLive(getBookmarks, ["bookmarks"]);
  const history = useLive(() => getHistory(50), ["history"]);

  const hits = useMemo(() => (content ? content.index.search(deferred, { category: cat, limit: 80 }) : []), [content, deferred, cat]);
  if (!content) return <Loading />;

  const list = (terms: Term[]) =>
    terms.length ? (
      <ul className="divide-y divide-[var(--border)] card p-0 overflow-hidden">
        {terms.map((t) => (
          <TermRow key={t.id} t={t} />
        ))}
      </ul>
    ) : null;

  return (
    <div>
      <PageHeader title="用語辞典" subtitle={`${content.terms.length}語収録・読み仮名や部分一致でも検索できます`} />
      <div className="relative">
        <IconSearch className="absolute left-4 top-1/2 -translate-y-1/2 text-muted" width={18} height={18} />
        <input
          type="search"
          autoFocus
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setTab("search");
            router.replace(`/dictionary?q=${encodeURIComponent(e.target.value)}`, { scroll: false });
          }}
          placeholder="用語・読み仮名・キーワード"
          aria-label="用語を検索"
          className="h-12 w-full rounded-2xl border border-subtle surface pl-11 pr-4 outline-none focus:border-accent-500"
        />
      </div>
      <div className="mt-3 flex gap-2 overflow-x-auto pb-1 -mx-4 px-4" role="tablist" aria-label="表示切替">
        {(
          [
            ["search", "検索"],
            ["bookmarks", `お気に入り ${bookmarks?.length ?? 0}`],
            ["history", "閲覧履歴"],
          ] as [Tab, string][]
        ).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`tap shrink-0 rounded-full px-3 py-1.5 text-sm font-medium ${tab === k ? "bg-accent-600 text-white" : "surface-2"}`}>
            {l}
          </button>
        ))}
      </div>
      {tab === "search" && (
        <>
          <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1 -mx-4 px-4" aria-label="分野で絞り込み">
            <button onClick={() => setCat(null)} aria-pressed={!cat} className={`tap shrink-0 rounded-full border px-3 py-1 text-xs ${!cat ? "border-accent-500 text-accent-600" : "border-subtle text-muted"}`}>
              すべて
            </button>
            {CATEGORIES.map((c) => (
              <button key={c.id} onClick={() => setCat(c.id)} aria-pressed={cat === c.id} className={`tap shrink-0 rounded-full border px-3 py-1 text-xs ${cat === c.id ? "border-accent-500 text-accent-600" : "border-subtle text-muted"}`}>
                {c.short}
              </button>
            ))}
          </div>
          <p className="mt-3 mb-2 text-xs text-muted" aria-live="polite">
            {hits.length}件
          </p>
          {hits.length ? (
            <ul className="card p-0 overflow-hidden divide-y divide-[var(--border)]" data-testid="search-results">
              {hits.map((h) => (
                <TermRow key={h.term.id} t={h.term} note={MATCH_LABEL[h.matched]} />
              ))}
            </ul>
          ) : (
            <Empty title="見つかりませんでした">別の言い方や読み仮名でも検索してみてください。</Empty>
          )}
        </>
      )}
      {tab === "bookmarks" && (
        <div className="mt-3">{list((bookmarks ?? []).map((b) => content.termMap.get(b.termId)).filter((t): t is Term => !!t)) ?? <Empty title="お気に入りはまだありません">用語の詳細画面で☆を押すと登録できます。</Empty>}</div>
      )}
      {tab === "history" && (
        <div className="mt-3">{list((history ?? []).map((h) => content.termMap.get(h.termId)).filter((t): t is Term => !!t)) ?? <Empty title="閲覧履歴はまだありません" />}</div>
      )}
    </div>
  );
}

function TermRow({ t, note }: { t: Term; note?: string }) {
  return (
    <li>
      <Link href={`/term/${t.id}`} className="tap flex items-start gap-3 px-4 py-3 hover:surface-2">
        <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-accent-500/10 text-sm font-bold text-accent-700 dark:text-accent-200">{CATEGORY_MAP[t.category].glyph}</span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2">
            <span className="font-semibold">{t.term}</span>
            {t.status !== "verified" && <StatusBadge status={t.status} />}
          </span>
          <span className="block text-xs text-muted">{t.reading}{note ? `・${note}` : ""}</span>
          <span className="mt-0.5 block text-sm text-muted line-clamp-2">{t.summary}</span>
        </span>
      </Link>
    </li>
  );
}
