"use client";
import { useAiAvailability } from "@/hooks/useAiStatus";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useApp } from "@/components/providers";
import { Button, Card, LinkButton, Loading, Notice, PageHeader, Pill, StatusBadge } from "@/components/ui";
import { useLive } from "@/hooks/useLive";
import { useOnline } from "@/hooks/useOnline";
import { decideReview, getReviews, saveTerm } from "@/lib/db/local";
import type { ContentReview } from "@/lib/db/schema";
import { CATEGORIES, CATEGORY_MAP } from "@/lib/content/categories";
import { detectStale } from "@/lib/content/lifecycle";
import { LEVEL_LABEL, QUESTION_TYPE_LABEL, type CategoryId } from "@/lib/content/types";
import { generateToReview, importGeneratedToReview } from "@/lib/ai/client-generate";
import { generatePrompt } from "@/lib/ai/handoff";
import { AiHandoff } from "@/components/ai-handoff";
import { containsSensitiveData, SENSITIVE_NOTICE } from "@/lib/security/sensitive";

type Tab = "queue" | "stale" | "generate" | "custom";

interface LawCandidate {
  id: string;
  title: string;
  source: string;
  url: string;
  publishedAt: string;
  matchedKeywords: string[];
  affectedTermIds: string[];
}

export default function ManagePage() {
  const { content } = useApp();
  const [tab, setTab] = useState<Tab>("queue");
  const pending = useLive(() => getReviews("pending"), ["reviews"]);
  const decided = useLive(async () => (await getReviews()).filter((r) => r.status !== "pending").slice(0, 20), ["reviews"]);
  if (!content) return <Loading />;
  const stale = detectStale(content.terms);
  const custom = content.terms.filter((t) => content.customIds.has(t.id));

  return (
    <div>
      <PageHeader title="教材管理" subtitle="AI生成・法改正の候補は承認するまで教材に反映されません" action={<LinkButton href="/manage/edit" size="sm">＋ 教材を追加</LinkButton>} />
      <div className="mb-4 flex gap-2 overflow-x-auto pb-1 -mx-4 px-4" role="tablist">
        {(
          [
            ["queue", `確認待ち ${pending?.length ?? 0}`],
            ["stale", `要確認 ${stale.length}`],
            ["generate", "AI教材生成"],
            ["custom", `追加・編集 ${custom.length}`],
          ] as [Tab, string][]
        ).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`tap shrink-0 rounded-full px-3 py-1.5 text-sm font-medium ${tab === k ? "bg-accent-600 text-white" : "surface-2"}`}>
            {l}
          </button>
        ))}
      </div>
      {tab === "queue" && (
        <div className="space-y-3">
          {pending?.length ? pending.map((r) => <ReviewCard key={r.id} r={r} />) : <p className="text-sm text-muted">確認待ちの教材はありません。</p>}
          {decided && decided.length > 0 && (
            <details className="card p-4">
              <summary className="cursor-pointer text-sm font-semibold">処理済みの履歴</summary>
              <ul className="mt-2 space-y-1 text-sm">
                {decided.map((r) => (
                  <li key={r.id}>
                    {r.status === "approved" ? "承認" : "却下"}：{r.title}（{r.decidedAt ? new Date(r.decidedAt).toLocaleDateString("ja-JP") : ""}）
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
      {tab === "stale" && <StaleTab stale={stale} />}
      {tab === "generate" && <GenerateTab onDone={() => setTab("queue")} />}
      {tab === "custom" && (
        <ul className="space-y-2">
          {custom.length ? (
            custom.map((t) => (
              <li key={t.id}>
                <Link href={`/term/${t.id}`} className="card tap flex items-center justify-between p-3">
                  <span>
                    <span className="font-medium">{t.term}</span>
                    <span className="block text-xs text-muted">
                      {CATEGORY_MAP[t.category].name}・v{t.version ?? 1}
                    </span>
                  </span>
                  <StatusBadge status={t.status} />
                </Link>
              </li>
            ))
          ) : (
            <p className="text-sm text-muted">追加・編集した教材はありません。</p>
          )}
        </ul>
      )}
    </div>
  );
}

function ReviewCard({ r }: { r: ContentReview }) {
  const [verified, setVerified] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const kindLabel = { ai_generated: "AI生成", law_change: "法改正", news: "ニュース由来", user_edit: "編集" }[r.kind];
  const allHaveSources = r.terms.every((t) => t.sources.length > 0);
  return (
    <Card>
      <div className="flex items-center gap-2">
        <Pill>{kindLabel}</Pill>
        <span className="text-xs text-muted">{new Date(r.createdAt).toLocaleString("ja-JP")}</span>
      </div>
      <p className="mt-1 font-semibold">{r.title}</p>
      {r.notes.length > 0 && (
        <Notice tone="warn" className="mt-2">
          <ul className="list-disc pl-4 space-y-0.5">
            {r.notes.slice(0, 12).map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
        </Notice>
      )}
      <ul className="mt-3 space-y-2">
        {r.terms.map((t) => {
          const qs = r.questions.filter((q) => q.termId === t.id);
          return (
            <li key={t.id}>
              <details className="rounded-xl surface-2 p-3">
                <summary className="cursor-pointer">
                  <span className="font-medium">{t.term}</span> <span className="text-xs text-muted">{LEVEL_LABEL[t.level]}・根拠 {t.sources.length}件</span>
                </summary>
                <div className="mt-2 space-y-1 text-sm">
                  <p>{t.summary}</p>
                  <p className="text-muted">{t.detail}</p>
                  <p>例：{t.example}</p>
                  <p>注意：{t.pitfalls}</p>
                  {t.sources.map((s) => (
                    <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer" className="block text-accent-600 break-all">
                      {s.title}（{s.publisher}）
                    </a>
                  ))}
                  {qs.map((q) => (
                    <p key={q.id} className="text-xs text-muted">
                      問題（{QUESTION_TYPE_LABEL[q.type]}）：{q.prompt}
                    </p>
                  ))}
                </div>
              </details>
            </li>
          );
        })}
      </ul>
      <label className="mt-3 flex items-start gap-2 text-sm">
        <input type="checkbox" checked={verified} disabled={!allHaveSources} onChange={(e) => setVerified(e.target.checked)} className="mt-1 h-4 w-4" />
        根拠資料と内容を照合済み（確認済みとして登録）{!allHaveSources && "：根拠資料のない教材があるため選べません"}
      </label>
      {err && <Notice tone="error" className="mt-2">{err}</Notice>}
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Button
          onClick={() => decideReview(r.id, "approved", { markVerified: verified }).catch((e) => setErr(e.message))}
          data-testid="approve"
        >
          承認して追加
        </Button>
        <Button variant="secondary" onClick={() => decideReview(r.id, "rejected").catch((e) => setErr(e.message))}>
          却下
        </Button>
      </div>
      <p className="mt-2 text-xs text-muted">承認しても「確認済み」にしない限り、教材には「未確認」の表示が付きます。</p>
    </Card>
  );
}

function StaleTab({ stale }: { stale: ReturnType<typeof detectStale> }) {
  const { content } = useApp();
  const online = useOnline();
  const [cands, setCands] = useState<LawCandidate[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!online) return;
    fetch("/api/law-candidates")
      .then((r) => r.json())
      .then((j) => {
        setCands(j.items ?? []);
        if (j.error) setErr(typeof j.error === "string" && j.error !== "failed" ? j.error : "法改正候補を取得できませんでした");
      })
      .catch(() => setErr("法改正候補を取得できませんでした"));
  }, [online]);
  return (
    <div className="space-y-4">
      <section>
        <h2 className="mb-2 text-sm font-semibold text-muted">期限切れ・古い可能性のある教材</h2>
        {stale.length ? (
          <ul className="space-y-2">
            {stale.map((s) => (
              <li key={s.term.id} className="card p-3">
                <Link href={`/term/${s.term.id}`} className="font-medium">
                  {s.term.term}
                </Link>
                <p className="text-sm text-red-600 dark:text-red-300">{s.message}</p>
                <Link href={`/manage/edit?id=${s.term.id}&nextYear=1`} className="text-sm text-accent-600">
                  新しい年度版を作成 →
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">期限切れの教材はありません。</p>
        )}
      </section>
      <section>
        <h2 className="mb-2 text-sm font-semibold text-muted">法改正の候補（公的機関の新着から自動検出）</h2>
        {!online && <p className="text-sm text-muted">オフラインのため取得できません。</p>}
        {err && <Notice tone="warn">{err}</Notice>}
        {cands === null && online && !err && <Loading label="確認しています…" />}
        {cands?.length === 0 && <p className="text-sm text-muted">現在、候補はありません。</p>}
        <ul className="space-y-2">
          {cands?.map((c) => (
            <li key={c.id} className="card p-3">
              <p className="text-xs text-muted">
                {c.source}・{new Date(c.publishedAt).toLocaleDateString("ja-JP")}・キーワード：{c.matchedKeywords.join("、")}
              </p>
              <a href={c.url} target="_blank" rel="noopener noreferrer" className="font-medium text-accent-600 break-all">
                {c.title}
              </a>
              {c.affectedTermIds.length > 0 && (
                <div className="mt-2">
                  <p className="text-xs text-muted">影響する可能性のある教材：</p>
                  <div className="flex flex-wrap gap-1.5 mt-1">
                    {c.affectedTermIds.map((id) => {
                      const t = content?.termMap.get(id);
                      if (!t) return null;
                      return (
                        <button
                          key={id}
                          onClick={() => saveTerm({ ...t, status: "needs_update" }, `法改正候補: ${c.title}`)}
                          disabled={t.status === "needs_update"}
                          className="tap rounded-full surface-2 px-3 py-1 text-xs disabled:opacity-50"
                          title="この教材を「要更新」にする"
                        >
                          {t.term}
                          {t.status === "needs_update" ? "（要更新済み）" : "を要更新にする"}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xs text-muted">候補は見出しからの自動検出です。教材は自動では変更されません。内容を原文で確認し、必要に応じて「要更新」や新年度版の作成を行ってください。</p>
      </section>
    </div>
  );
}

function GenerateTab({ onDone }: { onDone: () => void }) {
  const { content } = useApp();
  const online = useOnline();
  const [category, setCategory] = useState<CategoryId>("corporate");
  const [topic, setTopic] = useState("");
  const [level, setLevel] = useState<"" | "1" | "2" | "3">("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const { status: aiStatus, reason: aiReason } = useAiAvailability();
  /** API が使えないときは Claude・ChatGPT アプリで作って貼り付ける（追加料金なし） */
  const handoffMode = aiStatus !== undefined && aiReason !== null;
  const [prompt, setPrompt] = useState<string | null>(null);
  const [pasted, setPasted] = useState("");
  const COUNT = handoffMode ? 5 : 10;
  return (
    <div className="space-y-3">
      <form
        className="space-y-3"
        onSubmit={async (e) => {
          e.preventDefault();
          setMsg(null);
          if (containsSensitiveData(topic)) return setMsg({ tone: "error", text: SENSITIVE_NOTICE });
          const lv = level ? (Number(level) as 1 | 2 | 3) : undefined;
          if (handoffMode) {
            setPrompt(generatePrompt({ category, topic, level: lv, count: COUNT, existing: content?.terms.filter((t) => t.category === category).map((t) => t.term) ?? [] }));
            return;
          }
          setBusy(true);
          try {
            const r = await generateToReview({ category, topic, level: lv, count: COUNT, existingTerms: content?.terms.map((t) => t.term) ?? [] });
            setMsg({ tone: "ok", text: `${r.count}件の教材案を作成しました。確認待ちに追加しています。` });
            setTimeout(onDone, 1200);
          } catch (err) {
            setMsg({ tone: "error", text: (err as Error).message });
          } finally {
            setBusy(false);
          }
        }}
      >
        {handoffMode ? (
          <Notice>
            お使いの Claude / ChatGPT アプリで{COUNT}件の教材案を作ります（追加料金なし）。①依頼文を作ってアプリで開く ②返ってきた回答を下に貼り付ける ③「確認待ち」に登録、の順です。承認するまで学習には出ません。
          </Notice>
        ) : (
          <Notice>AIで10件の教材案を作ります。生成結果は「確認待ち」に入り、あなたが内容と根拠資料を確認して承認するまで学習には出ません。API利用料金が発生します。</Notice>
        )}
        <label className="block text-sm">
          分野
          <select value={category} onChange={(e) => setCategory(e.target.value as CategoryId)} className="mt-1 h-11 w-full rounded-xl border border-subtle surface px-3">
            {CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className="block text-sm">
          テーマ
          <input value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={200} required placeholder="例：役員給与の実務ポイント" className="mt-1 h-11 w-full rounded-xl border border-subtle surface px-3" />
        </label>
        <label className="block text-sm">
          難易度
          <select value={level} onChange={(e) => setLevel(e.target.value as typeof level)} className="mt-1 h-11 w-full rounded-xl border border-subtle surface px-3">
            <option value="">混在</option>
            <option value="1">初級</option>
            <option value="2">中級</option>
            <option value="3">実務応用</option>
          </select>
        </label>
        <Button type="submit" disabled={busy || aiStatus === undefined || (!handoffMode && !online) || !topic.trim()} className="w-full">
          {handoffMode ? "① AIアプリ用の依頼文を作る" : busy ? "生成中…（1〜2分かかることがあります）" : "10件の教材案を生成"}
        </Button>
      </form>
      {handoffMode && prompt && (
        <>
          <AiHandoff prompt={prompt} title="② AIアプリで開く" />
          <label className="block text-sm font-semibold">
            ③ AIの回答を貼り付け
            <textarea
              value={pasted}
              onChange={(e) => setPasted(e.target.value)}
              rows={6}
              maxLength={200000}
              placeholder="AIの回答（JSON）をそのまま貼り付けてください"
              className="mt-1 w-full rounded-xl border border-subtle surface p-2 text-xs font-normal"
            />
          </label>
          <Button
            type="button"
            className="w-full"
            disabled={busy || !pasted.trim()}
            onClick={async () => {
              setMsg(null);
              setBusy(true);
              try {
                const r = await importGeneratedToReview(pasted, { category, topic, terms: content?.terms ?? [], count: 20 });
                setMsg({ tone: "ok", text: `${r.count}件の教材案を確認待ちに追加しました。内容と根拠資料を確認して承認してください。` });
                setPasted("");
                setTimeout(onDone, 1500);
              } catch (err) {
                setMsg({ tone: "error", text: (err as Error).message });
              } finally {
                setBusy(false);
              }
            }}
          >
            確認待ちに登録
          </Button>
        </>
      )}
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
    </div>
  );
}
