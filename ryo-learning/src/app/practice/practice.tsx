"use client";
import { aiHeaders } from "@/lib/ai/access-client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useApp } from "@/components/providers";
import { Button, Card, Loading, Notice, PageHeader, Pill } from "@/components/ui";
import { GradeBar } from "@/components/question/grade-bar";
import { useOnline } from "@/hooks/useOnline";
import { CATEGORY_MAP } from "@/lib/content/categories";
import { LEVEL_LABEL, type Grade, type SimulationQuestion } from "@/lib/content/types";
import { aiErrorMessage } from "@/lib/ai/shared";
import { useAiAvailability } from "@/hooks/useAiStatus";
import type { Evaluation } from "@/lib/ai/schemas";
import { getDeviceId, recordReview } from "@/lib/db/local";
import { containsSensitiveData } from "@/lib/security/sensitive";
import { uuid } from "@/lib/id";
import { AiHandoff } from "@/components/ai-handoff";
import { Furi } from "@/components/furigana";
import { evaluatePrompt } from "@/lib/ai/handoff";

const SCORE_LABEL: Record<keyof Evaluation["scores"], string> = { accuracy: "正確性", clarity: "わかりやすさ", coverage: "抜け漏れ", terminology: "専門用語", practicality: "実務の注意点" };

export function Practice() {
  const { content, scheduler } = useApp();
  const params = useSearchParams();
  const router = useRouter();
  const id = params.get("id");
  if (!content) return <Loading />;
  const sims = content.questions.filter((q): q is SimulationQuestion => q.type === "simulation");
  const q = id ? sims.find((s) => s.id === id) : undefined;

  if (!q)
    return (
      <div>
        <PageHeader title="実務シミュレーション" subtitle="顧問先への説明を自分の言葉で書き、模範解答・AI評価と比べます" />
        <ul className="space-y-2">
          {sims.map((s) => (
            <li key={s.id}>
              <Link href={`/practice?id=${s.id}`} className="card tap block p-4">
                <span className="flex gap-1.5 mb-1">
                  <Pill>{CATEGORY_MAP[s.category].name}</Pill>
                  <Pill>{LEVEL_LABEL[s.level]}</Pill>
                </span>
                <span className="font-medium">{s.prompt}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    );
  return <SimulationRunner key={q.id} q={q} onDone={() => router.push("/practice")} scheduler={scheduler} />;
}

function SimulationRunner({ q, onDone, scheduler }: { q: SimulationQuestion; onDone: () => void; scheduler: { retention?: number } }) {
  const online = useOnline();
  const { status: aiStatus, reason: aiReason } = useAiAvailability();
  const aiOk = aiStatus === undefined ? null : aiReason === null;
  const [answer, setAnswer] = useState("");
  const [revealed, setRevealed] = useState(false);
  const [checked, setChecked] = useState<boolean[]>(q.keyPoints.map(() => false));
  const [ev, setEv] = useState<Evaluation | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [started] = useState(() => Date.now());

  async function evaluate() {
    setError(null);
    if (containsSensitiveData(answer)) return setError(aiErrorMessage("sensitive"));
    if (!online) return setError(aiErrorMessage("offline"));
    setBusy(true);
    try {
      const res = await fetch("/api/ai/evaluate", {
        method: "POST",
        headers: aiHeaders(),
        body: JSON.stringify({ questionId: q.id, answer, ...(q.custom ? { scenario: q.scenario, prompt: q.prompt, keyPoints: q.keyPoints, modelAnswer: q.modelAnswer } : {}) }),
      });
      const j = await res.json();
      if (!res.ok) throw Object.assign(new Error(j.message), { code: j.error });
      setEv(j);
      setRevealed(true);
    } catch (e) {
      setError(aiErrorMessage((e as { code?: string }).code, (e as Error).message));
    } finally {
      setBusy(false);
    }
  }

  async function finish(g: Grade) {
    await recordReview(
      { id: uuid(), questionId: q.id, grade: g, correct: g >= 3, reviewedAt: new Date().toISOString(), durationMs: Math.min(600000, Date.now() - started), deviceId: await getDeviceId() },
      scheduler,
    );
    onDone();
  }

  const coverage = checked.filter(Boolean).length / q.keyPoints.length;
  return (
    <div className="space-y-4">
      <PageHeader title="実務シミュレーション" subtitle={`${CATEGORY_MAP[q.category].name}・${LEVEL_LABEL[q.level]}`} />
      <Card>
        <p className="text-xs text-muted mb-1">状況</p>
        <p className="mb-3"><Furi text={q.scenario} /></p>
        <p className="text-xs text-muted mb-1">課題</p>
        <p className="font-semibold"><Furi text={q.prompt} /></p>
      </Card>
      <div>
        <label htmlFor="sim-answer" className="text-sm font-semibold">
          あなたの説明
        </label>
        <textarea
          id="sim-answer"
          value={answer}
          onChange={(e) => setAnswer(e.target.value)}
          rows={8}
          maxLength={4000}
          disabled={revealed}
          placeholder="顧問先に話すつもりで書いてみましょう（実在の会社名・個人情報は書かない）"
          className="mt-1 w-full rounded-2xl border border-subtle surface p-3 leading-relaxed outline-none focus:border-accent-500"
        />
        <p className="text-right text-xs text-muted">{answer.length}/4000</p>
      </div>
      {!revealed && aiOk === false && (
        <div className="space-y-2">
          <p className="text-xs text-muted" data-testid="handoff-mode">
            AI評価は、お使いの Claude / ChatGPT アプリで受けられます（追加料金なし）。模範解答での自己採点もできます。
          </p>
          {answer.trim().length >= 10 ? <AiHandoff prompt={evaluatePrompt(q, answer)} title="AIアプリで評価してもらう" /> : <p className="text-xs text-muted">10文字以上書くと、AIアプリ用の評価依頼文を作れます。</p>}
          <Button variant="secondary" className="w-full" onClick={() => setRevealed(true)} disabled={answer.trim().length < 10}>
            模範解答で自己採点
          </Button>
        </div>
      )}
      {!revealed && aiOk !== false && (
        <div className="grid grid-cols-2 gap-2">
          <Button onClick={evaluate} disabled={busy || answer.trim().length < 10 || aiOk === null}>
            {busy ? "AIが評価中…" : "AIに評価してもらう"}
          </Button>
          <Button variant="secondary" onClick={() => setRevealed(true)} disabled={answer.trim().length < 10}>
            模範解答で自己採点
          </Button>
        </div>
      )}
      {error && <Notice tone="error">{error}</Notice>}
      {ev && (
        <Card className="animate-in space-y-3">
          <Notice tone="warn">AIの評価は参考です。最終的な正誤は模範解答と根拠資料で確認してください。</Notice>
          <div className="grid grid-cols-5 gap-1 text-center">
            {(Object.keys(SCORE_LABEL) as (keyof Evaluation["scores"])[]).map((k) => (
              <div key={k} className="rounded-xl surface-2 py-2">
                <p className="text-lg font-bold">{ev.scores[k]}</p>
                <p className="text-[10px] text-muted leading-tight">{SCORE_LABEL[k]}</p>
              </div>
            ))}
          </div>
          {[
            ["良い点", ev.good],
            ["不足しているポイント", ev.missing],
            ["誤り・不正確な点", ev.errors],
          ].map(([t, list]) =>
            (list as string[]).length ? (
              <div key={t as string}>
                <p className="text-sm font-semibold">{t as string}</p>
                <ul className="list-disc pl-5 text-sm">
                  {(list as string[]).map((x, i) => (
                    <li key={i}>{x}</li>
                  ))}
                </ul>
              </div>
            ) : null,
          )}
          <div>
            <p className="text-sm font-semibold">改善した説明例</p>
            <p className="text-sm whitespace-pre-wrap">{ev.improved}</p>
          </div>
        </Card>
      )}
      {revealed && (
        <Card className="animate-in space-y-3">
          <p className="font-semibold">押さえるべきポイント（書けたものにチェック）</p>
          <ul className="space-y-2">
            {q.keyPoints.map((k, i) => (
              <li key={i}>
                <label className="flex gap-2 text-sm">
                  <input type="checkbox" checked={checked[i]} onChange={(e) => setChecked((c) => c.map((x, j) => (j === i ? e.target.checked : x)))} className="mt-1 h-4 w-4 accent-[var(--color-accent-600)]" />
                  <Furi text={k} />
                </label>
              </li>
            ))}
          </ul>
          <p className="text-sm text-muted">網羅率 {Math.round(coverage * 100)}%</p>
          <details>
            <summary className="cursor-pointer text-sm font-semibold">模範解答</summary>
            <p className="mt-2 text-sm whitespace-pre-wrap"><Furi text={q.modelAnswer} /></p>
            <p className="mt-2 text-sm text-muted"><Furi text={q.explanation} /></p>
          </details>
          <p className="text-sm font-semibold">自己評価して記録</p>
          <GradeBar onGrade={finish} />
        </Card>
      )}
    </div>
  );
}
