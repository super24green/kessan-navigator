"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useApp } from "@/components/providers";
import { Button, Loading, Notice, PageHeader } from "@/components/ui";
import { CATEGORIES } from "@/lib/content/categories";
import { STATUS_LABEL, type LegalSource, type ReviewStatus, type Term } from "@/lib/content/types";
import { createNextYearVersion } from "@/lib/content/lifecycle";
import { validateTerm } from "@/lib/content/validate";
import { deleteCustomTerm, saveQuestion, saveTerm } from "@/lib/db/local";
import { SENSITIVE_NOTICE, containsSensitiveData } from "@/lib/security/sensitive";
import { uuid } from "@/lib/id";

const today = () => new Date().toISOString().slice(0, 10);
const blank = (): Term => ({
  id: `my-${uuid().slice(0, 8)}`, category: "bookkeeping", term: "", reading: "", summary: "", detail: "", purpose: "", example: "", usage: "", related: [],
  pitfalls: "", sources: [], fiscalYear: null, lastVerified: today(), level: 1, status: "unverified", custom: true, version: 1,
});

const TEXT_FIELDS: [keyof Term, string, number][] = [
  ["summary", "簡潔な定義", 2],
  ["detail", "詳しい解説", 5],
  ["purpose", "制度の目的", 2],
  ["example", "具体的な金額例（架空の数字で）", 3],
  ["usage", "実務での使用場面", 2],
  ["pitfalls", "間違えやすいポイント", 3],
];

export function TermEditor() {
  const { content } = useApp();
  const params = useSearchParams();
  const router = useRouter();
  const id = params.get("id");
  const [t, setT] = useState<Term | null>(null);
  const [reason, setReason] = useState("");
  const [checkedSources, setCheckedSources] = useState(false);
  const [card, setCard] = useState({ prompt: "", answer: "" });
  const [errors, setErrors] = useState<string[]>([]);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!content || t) return;
    const base = id ? content.termMap.get(id) : undefined;
    /* eslint-disable react-hooks/set-state-in-effect -- 教材の読み込み完了後に一度だけ編集用の下書きを作る */
    if (base && params.get("nextYear") === "1") {
      const y = (base.fiscalYear ?? new Date().getFullYear() - 1) + 1;
      setT({ ...createNextYearVersion(base, y), custom: true });
      setReason(`${y}年版の作成`);
    } else setT(base ? { ...base } : blank());
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [content, id, params, t]);

  if (!content || !t) return <Loading />;
  const isNew = !id;
  const set = <K extends keyof Term>(k: K, v: Term[K]) => setT({ ...t, [k]: v });
  const setSource = (i: number, patch: Partial<LegalSource>) => set("sources", t.sources.map((s, j) => (j === i ? { ...s, ...patch } : s)));

  async function save() {
    if (!t) return;
    const status: ReviewStatus = t.status === "verified" && !(checkedSources && t.sources.length) ? "unverified" : t.status;
    const next: Term = { ...t, status, custom: true, lastVerified: status === "verified" ? today() : t.lastVerified };
    const issues = validateTerm(next, new Set(content!.terms.map((x) => x.id).concat(next.id))).filter((i) => i.severity === "error");
    if (containsSensitiveData(`${card.prompt}\n${card.answer}`)) issues.push({ field: "暗記カード", message: "個人情報", severity: "error" } as (typeof issues)[number]);
    if (issues.length) return setErrors(issues.map((i) => (i.message.includes("個人情報") ? SENSITIVE_NOTICE : `${i.field}: ${i.message}`)));
    setErrors([]);
    await saveTerm(next, reason || (isNew ? "新規作成" : "編集"));
    if (card.prompt.trim() && card.answer.trim()) {
      await saveQuestion({ id: `${next.id}-fc-${uuid().slice(0, 4)}`, type: "flashcard", category: next.category, termId: next.id, level: next.level, prompt: card.prompt, answer: card.answer, explanation: next.summary, custom: true }, "暗記カード追加");
    }
    setSaved(true);
    setTimeout(() => router.push(`/term/${next.id}`), 600);
  }

  const input = "mt-1 w-full rounded-xl border border-subtle surface px-3 py-2";
  return (
    <div className="space-y-3">
      <PageHeader title={isNew ? "教材を追加" : `編集：${t.term}`} subtitle="変更前の内容は履歴として保存されます" />
      <Notice tone="warn">{SENSITIVE_NOTICE} 顧問先の実データ（申告書・給与明細など）は教材にしないでください。</Notice>
      <div className="grid grid-cols-2 gap-3">
        <label className="text-sm">
          用語
          <input value={t.term} onChange={(e) => set("term", e.target.value)} maxLength={200} className={input} />
        </label>
        <label className="text-sm">
          読み仮名（ひらがな）
          <input value={t.reading} onChange={(e) => set("reading", e.target.value)} maxLength={200} className={input} />
        </label>
        <label className="text-sm">
          分野
          <select value={t.category} onChange={(e) => set("category", e.target.value as Term["category"])} className={input}>
            {CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          難易度
          <select value={t.level} onChange={(e) => set("level", Number(e.target.value) as Term["level"])} className={input}>
            <option value={1}>初級</option>
            <option value={2}>中級</option>
            <option value={3}>実務応用</option>
          </select>
        </label>
      </div>
      {TEXT_FIELDS.map(([k, label, rows]) => (
        <label key={k} className="block text-sm">
          {label}
          <textarea value={String(t[k] ?? "")} onChange={(e) => set(k, e.target.value as never)} rows={rows} maxLength={8000} className={input} />
        </label>
      ))}
      <fieldset className="card p-3 space-y-2">
        <legend className="px-1 text-sm font-semibold">根拠資料（https のURL）</legend>
        {t.sources.map((s, i) => (
          <div key={i} className="grid gap-1 sm:grid-cols-[1fr_1fr_8rem_auto]">
            <input aria-label="資料名" placeholder="資料名" value={s.title} onChange={(e) => setSource(i, { title: e.target.value })} className={input} />
            <input aria-label="URL" placeholder="https://" value={s.url} onChange={(e) => setSource(i, { url: e.target.value })} className={input} />
            <input aria-label="発行元" placeholder="国税庁など" value={s.publisher} onChange={(e) => setSource(i, { publisher: e.target.value })} className={input} />
            <button type="button" onClick={() => set("sources", t.sources.filter((_, j) => j !== i))} className="tap mt-1 rounded-xl surface-2 px-3 text-sm">
              削除
            </button>
          </div>
        ))}
        <Button type="button" size="sm" variant="secondary" onClick={() => set("sources", [...t.sources, { title: "", url: "", publisher: "" }])}>
          ＋ 根拠資料を追加
        </Button>
      </fieldset>
      <fieldset className="card p-3 grid grid-cols-2 gap-3">
        <legend className="px-1 text-sm font-semibold">年度・有効期限</legend>
        <label className="text-sm">
          適用年度（空欄＝年度共通）
          <input type="number" value={t.fiscalYear ?? ""} onChange={(e) => set("fiscalYear", e.target.value ? Number(e.target.value) : null)} className={input} />
        </label>
        <label className="text-sm">
          年度の種類
          <select value={t.fiscalYearKind ?? "calendar"} onChange={(e) => set("fiscalYearKind", e.target.value as Term["fiscalYearKind"])} className={input}>
            <option value="calendar">暦年（〇年分）</option>
            <option value="fiscal">事業年度・年度</option>
          </select>
        </label>
        <label className="text-sm">
          有効期限（経過措置の終了日など）
          <input type="date" value={t.validUntil ?? ""} onChange={(e) => set("validUntil", e.target.value || null)} className={input} />
        </label>
        <label className="text-sm">
          関連用語ID（カンマ区切り）
          <input value={t.related.join(",")} onChange={(e) => set("related", e.target.value.split(",").map((s) => s.trim()).filter(Boolean))} className={input} />
        </label>
        <label className="col-span-2 text-sm">
          改正前の内容（年・概要）
          <div className="flex gap-2">
            <input type="number" placeholder="年" value={t.previous?.fiscalYear ?? ""} onChange={(e) => set("previous", e.target.value ? { fiscalYear: Number(e.target.value), summary: t.previous?.summary ?? "" } : null)} className={`${input} w-28`} />
            <input placeholder="改正前の概要" value={t.previous?.summary ?? ""} onChange={(e) => t.previous && set("previous", { ...t.previous, summary: e.target.value })} className={input} />
          </div>
        </label>
      </fieldset>
      <fieldset className="card p-3 space-y-2">
        <legend className="px-1 text-sm font-semibold">確認状態</legend>
        <select value={t.status} onChange={(e) => set("status", e.target.value as ReviewStatus)} className={input}>
          {(["unverified", "verified", "needs_update"] as ReviewStatus[]).map((s) => (
            <option key={s} value={s}>
              {STATUS_LABEL[s]}
            </option>
          ))}
        </select>
        {t.status === "verified" && (
          <label className="flex gap-2 text-sm">
            <input type="checkbox" checked={checkedSources} onChange={(e) => setCheckedSources(e.target.checked)} className="mt-1" />
            根拠資料と照合し、内容が正しいことを確認した（未チェック・根拠資料なしの場合は「未確認」で保存）
          </label>
        )}
      </fieldset>
      <fieldset className="card p-3 space-y-2">
        <legend className="px-1 text-sm font-semibold">暗記カードを追加（任意）</legend>
        <input placeholder="問題（表）" value={card.prompt} onChange={(e) => setCard({ ...card, prompt: e.target.value })} maxLength={500} className={input} />
        <input placeholder="答え（裏）" value={card.answer} onChange={(e) => setCard({ ...card, answer: e.target.value })} maxLength={1000} className={input} />
      </fieldset>
      <label className="block text-sm">
        変更理由（履歴に残ります）
        <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder="例：令和9年分の改正を反映" className={input} />
      </label>
      {errors.length > 0 && (
        <Notice tone="error">
          <ul className="list-disc pl-4">
            {errors.map((e, i) => (
              <li key={i}>{e}</li>
            ))}
          </ul>
        </Notice>
      )}
      {saved && <Notice tone="ok">保存しました。</Notice>}
      <div className="flex gap-2">
        <Button onClick={save} className="flex-1">
          保存
        </Button>
        {!isNew && content.customIds.has(t.id) && (t.id.startsWith("my-") || t.id.startsWith("ai-")) && (
          <Button
            variant="danger"
            onClick={async () => {
              if (confirm("この教材を削除しますか？（履歴は残ります）")) {
                await deleteCustomTerm(t.id);
                router.push("/manage");
              }
            }}
          >
            削除
          </Button>
        )}
      </div>
    </div>
  );
}
