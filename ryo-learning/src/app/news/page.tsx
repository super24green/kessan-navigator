"use client";
import { aiHeaders } from "@/lib/ai/access-client";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/components/providers";
import { Button, Card, Loading, Notice, PageHeader, Pill } from "@/components/ui";
import { useOnline } from "@/hooks/useOnline";
import { useLive } from "@/hooks/useLive";
import { cacheNews, getCachedNews } from "@/lib/db/local";
import type { NewsArticle } from "@/lib/db/schema";
import { generateToReview } from "@/lib/ai/client-generate";
import { useAiAvailability } from "@/hooks/useAiStatus";
import { AiHandoff } from "@/components/ai-handoff";
import { newsPrompt } from "@/lib/ai/handoff";

export default function NewsPage() {
  const online = useOnline();
  const cached = useLive(getCachedNews, ["news"]);
  const [state, setState] = useState<{ loading: boolean; error: string | null; origin: string | null; ids: string[] }>({ loading: false, error: null, origin: null, ids: [] });

  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const res = await fetch("/api/news", { cache: "no-store", headers: aiHeaders() });
      const j = await res.json();
      if (!res.ok) throw new Error(j.message ?? "取得に失敗しました");
      await cacheNews(j.articles);
      setState({ loading: false, error: j.errors?.length && j.origin === "sample" ? "取得元に接続できなかったため、教材用サンプルを表示しています。" : null, origin: j.origin, ids: j.articles.map((a: NewsArticle) => a.id) });
    } catch (e) {
      setState((s) => ({ ...s, loading: false, error: (e as Error).message }));
    }
  }, []);

  useEffect(() => {
    if (online) load();
  }, [online, load]);

  const list = cached ? (state.ids.length ? state.ids.map((id) => cached.find((a) => a.id === id)).filter((a): a is NewsArticle => !!a) : cached.slice(0, 6)) : undefined;

  return (
    <div>
      <PageHeader
        title="経済ニュース"
        subtitle="公的機関の発表から1日3件。事実と予測を分けて解説します"
        action={
          <Button size="sm" variant="secondary" onClick={load} disabled={!online || state.loading}>
            更新
          </Button>
        }
      />
      {!online && <Notice tone="warn" className="mb-3">オフラインです。保存済みのニュースを表示しています（最新の取得にはネット接続が必要です）。</Notice>}
      {state.error && <Notice tone="warn" className="mb-3">{state.error}</Notice>}
      {state.loading && !list?.length && <Loading label="ニュースを取得しています…" />}
      <div className="space-y-4">
        {list?.map((a) => (
          <Article key={a.id} a={a} />
        ))}
      </div>
      <p className="mt-6 text-xs text-muted leading-relaxed">
        記事本文は転載せず、見出し・発表元・日付・リンクのみを表示しています。詳細は必ずリンク先の原文で確認してください。解説はAIが見出しと公式概要から作成した参考情報で、事実（発表内容）と予測・見通しを区別して表示しています。
      </p>
    </div>
  );
}

function Article({ a }: { a: NewsArticle }) {
  const { content } = useApp();
  const online = useOnline();
  const [msg, setMsg] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [ask, setAsk] = useState(false);
  const { status: aiStatus, reason: aiReason } = useAiAvailability();
  /** API 未設定時は Claude・ChatGPT アプリに解説を頼む（追加料金なし） */
  const handoffMode = aiStatus !== undefined && aiReason !== null;
  const e = a.explainer;
  return (
    <Card id={a.id} className="animate-in scroll-mt-20">
      <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted">
        <span>{a.source}</span>・<time dateTime={a.publishedAt}>{new Date(a.publishedAt).toLocaleDateString("ja-JP")}</time>
        {a.sample && <Pill className="!bg-amber-500/15 !text-amber-700 dark:!text-amber-300">教材用サンプル（実際のニュースではありません）</Pill>}
      </div>
      <h2 className="mt-1 text-lg font-bold leading-snug">{a.title}</h2>
      {!a.sample && (
        <a href={a.url} target="_blank" rel="noopener noreferrer" className="text-sm text-accent-600 dark:text-accent-300 break-all">
          原文を開く（{new URL(a.url).hostname}）
        </a>
      )}
      {e ? (
        <div className="mt-3 space-y-2 text-sm">
          {[
            ["何が起きたか", e.what],
            ["なぜ起きたか", e.why],
            ["誰が得をするか", e.winners],
            ["誰が負担するか", e.payers],
            ["生活への影響", e.dailyLife],
            ["税務・会計実務との関係", e.practice],
            ["％を金額にすると", e.numbers],
          ].map(([k, v]) => (
            <div key={k}>
              <p className="text-xs font-semibold text-muted">{k}</p>
              <p>{v}</p>
            </div>
          ))}
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="rounded-xl bg-emerald-500/10 p-3">
              <p className="text-xs font-semibold">事実（発表内容）</p>
              <ul className="list-disc pl-4">{e.facts.map((f, i) => <li key={i}>{f}</li>)}</ul>
            </div>
            <div className="rounded-xl bg-amber-500/10 p-3">
              <p className="text-xs font-semibold">予測・見通し（確定ではない）</p>
              <ul className="list-disc pl-4">{e.forecasts.length ? e.forecasts.map((f, i) => <li key={i}>{f}</li>) : <li>なし</li>}</ul>
            </div>
          </div>
          {!a.sample && <p className="text-xs text-muted">AIによる参考解説です。数値・内容は原文で確認してください。</p>}
        </div>
      ) : (
        <div className="mt-2 space-y-2">
          <p className="text-sm text-muted">{handoffMode && !a.sample ? "解説は、お使いの Claude / ChatGPT アプリで読めます（追加料金なし）。" : "解説は未作成です（AI機能が未設定、または生成に失敗しました）。原文と関連用語で確認しましょう。"}</p>
          {handoffMode && !a.sample && (ask ? <AiHandoff prompt={newsPrompt(a)} title="AIアプリで解説を読む" /> : (
            <Button size="sm" onClick={() => setAsk(true)}>
              AIアプリで解説してもらう
            </Button>
          ))}
        </div>
      )}
      {a.relatedTermIds.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {a.relatedTermIds.map((id) => {
            const t = content?.termMap.get(id);
            return t ? (
              <Link key={id} href={`/term/${id}`} className="tap rounded-full surface-2 px-3 py-1 text-xs">
                {t.term}
              </Link>
            ) : null;
          })}
        </div>
      )}
      {!a.sample && handoffMode && <p className="mt-3 text-xs text-muted">この記事を教材にするときは、「教材管理 → AI教材生成」のテーマに見出しを入れてください。</p>}
      {!a.sample && !handoffMode && (
        <div className="mt-3">
          <Button
            size="sm"
            variant="secondary"
            disabled={busy || !online}
            onClick={async () => {
              setBusy(true);
              setMsg(null);
              try {
                const r = await generateToReview({ category: "economy", topic: a.title, count: 3, existingTerms: content?.terms.map((t) => t.term) ?? [], kind: "news", sourceUrl: a.url });
                setMsg({ tone: "ok", text: `関連教材の案を${r.count}件作成し、「教材管理」の確認待ちに追加しました。` });
              } catch (err) {
                setMsg({ tone: "error", text: (err as Error).message });
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "作成中…" : "この記事から関連教材を作る"}
          </Button>
          {msg && <Notice tone={msg.tone} className="mt-2">{msg.text}</Notice>}
        </div>
      )}
    </Card>
  );
}
