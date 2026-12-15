"use client";
import { aiHeaders } from "@/lib/ai/access-client";
import { useAiAvailability } from "@/hooks/useAiStatus";
import { useEffect, useRef, useState } from "react";
import type { Term } from "@/lib/content/types";
import { AI_DISCLAIMER, TUTOR_MODES, aiErrorMessage, type TutorMode } from "@/lib/ai/shared";
import { getConversationsForTerm, saveConversation } from "@/lib/db/local";
import type { AiConversation, AiMessage } from "@/lib/db/schema";
import { uuid } from "@/lib/id";
import { containsSensitiveData } from "@/lib/security/sensitive";
import { useOnline } from "@/hooks/useOnline";
import { Button, Notice } from "./ui";
import { IconChat } from "./icons";
import { AiHandoff } from "./ai-handoff";
import { tutorPrompt } from "@/lib/ai/handoff";

export interface LearnerContext {
  answers: number;
  wrong: number;
  /** 最近間違えた問題文 */
  recentMistakes: string[];
}

/** 教材画面から呼び出すAIチューター（会話は端末に保存し、同期される） */
export function AiTutor({ term, related, learner }: { term: Term; related: Term[]; learner: LearnerContext }) {
  const online = useOnline();
  const { status: aiStatus, reason: aiReason } = useAiAvailability();
  const aiOk = aiStatus === undefined ? null : aiReason === null;
  const [conv, setConv] = useState<AiConversation | null>(null);
  const [input, setInput] = useState("");
  const [compareId, setCompareId] = useState(related[0]?.id ?? "");
  const [streaming, setStreaming] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [handoff, setHandoff] = useState<string | null>(null);
  /** API が使えないときは、契約中の Claude・ChatGPT アプリに質問を渡す（追加料金なし） */
  const handoffMode = aiOk === false;

  useEffect(() => {
    getConversationsForTerm(term.id).then((cs) => setConv(cs.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0] ?? null));
    return () => abortRef.current?.abort();
  }, [term.id]);

  async function ask(mode: TutorMode, text?: string) {
    setError(null);
    if (!online && !handoffMode) return setError(aiErrorMessage("offline"));
    const question = (text ?? "").trim();
    if (mode === "free" && !question) return;
    if (question && containsSensitiveData(question)) return setError(aiErrorMessage("sensitive"));
    if (handoffMode) {
      setHandoff(tutorPrompt({ term, mode, question, compare: mode === "difference" ? related.find((r) => r.id === compareId) : undefined, learner }));
      setInput("");
      return;
    }
    const label = mode === "free" ? question : mode === "difference" ? `「${related.find((r) => r.id === compareId)?.term ?? ""}」との違いを説明して` : TUTOR_MODES[mode];
    const history = (conv?.messages ?? []).slice(-6);
    const userMsg: AiMessage = { role: "user", content: label, at: new Date().toISOString() };
    setBusy(true);
    setStreaming("");
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      const res = await fetch("/api/ai/tutor", {
        method: "POST",
        headers: aiHeaders(),
        body: JSON.stringify({ termId: term.id, term: term.custom ? term : undefined, mode, question, compareTermId: mode === "difference" ? compareId : undefined, history, learner }),
        signal: ctrl.signal,
      });
      if (!res.ok || !res.body) {
        const j = await res.json().catch(() => ({}));
        throw Object.assign(new Error(j.message), { code: j.error });
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let acc = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        acc += dec.decode(value, { stream: true });
        setStreaming(acc);
      }
      const marker = acc.indexOf("\u0000ERROR:");
      if (marker >= 0) throw Object.assign(new Error("stream"), { code: acc.slice(marker + 7).trim() });
      const now = new Date().toISOString();
      const next: Omit<AiConversation, "synced"> = {
        id: conv?.id ?? uuid(),
        termId: term.id,
        title: term.term,
        messages: [...(conv?.messages ?? []), userMsg, { role: "assistant" as const, content: acc, at: now }].slice(-40),
        updatedAt: now,
      };
      await saveConversation(next);
      setConv({ ...next, synced: 0 });
      setInput("");
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
      setError(aiErrorMessage((e as { code?: string }).code, (e as Error).message));
    } finally {
      setBusy(false);
      setStreaming("");
    }
  }

  return (
    <section aria-labelledby="tutor-title" className="card p-4">
      <h2 id="tutor-title" className="flex items-center gap-2 font-semibold">
        <IconChat width={20} height={20} className="text-accent-500" />
        AIチューター
      </h2>
      <p className="mt-1 text-xs text-muted">{AI_DISCLAIMER}</p>
      {handoffMode && (
        <p className="mt-2 text-xs text-muted" data-testid="handoff-mode">
          ボタンを押すと質問文を作り、お使いの Claude / ChatGPT アプリで開きます（追加料金なし）。
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        {(["simpler", "numbers", "journal", "client"] as TutorMode[]).map((m) => (
          <Button key={m} variant="secondary" size="sm" disabled={busy || aiOk === null} onClick={() => ask(m)}>
            {TUTOR_MODES[m]}
          </Button>
        ))}
      </div>
      {related.length > 0 && (
        <div className="mt-2 flex gap-2">
          <select aria-label="比較する用語" value={compareId} onChange={(e) => setCompareId(e.target.value)} className="h-9 flex-1 rounded-xl border border-subtle surface px-2 text-sm">
            {related.map((r) => (
              <option key={r.id} value={r.id}>
                {r.term}
              </option>
            ))}
          </select>
          <Button variant="secondary" size="sm" disabled={busy || aiOk === null} onClick={() => ask("difference")}>
            との違い
          </Button>
        </div>
      )}
      {handoff && (
        <div className="mt-3">
          <AiHandoff prompt={handoff} />
        </div>
      )}
      <div className="mt-3 space-y-3 max-h-[28rem] overflow-y-auto" aria-live="polite">
        {conv?.messages.map((m, i) => (
          <div key={i} className={`rounded-2xl px-3 py-2 text-sm whitespace-pre-wrap ${m.role === "user" ? "ml-8 bg-accent-500/12" : "mr-4 surface-2"}`}>
            {m.content}
          </div>
        ))}
        {streaming && <div className="mr-4 rounded-2xl surface-2 px-3 py-2 text-sm whitespace-pre-wrap">{streaming}</div>}
        {busy && !streaming && <p className="text-sm text-muted">考えています…</p>}
      </div>
      {error && (
        <Notice tone="error" className="mt-3">
          {error}
        </Notice>
      )}
      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          ask("free", input);
        }}
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          maxLength={500}
          placeholder="わからない点を質問（実在の顧問先名・個人情報は入力しない）"
          aria-label="AIへの質問"
          className="h-11 flex-1 rounded-2xl border border-subtle surface px-3 text-sm"
        />
        <Button type="submit" disabled={busy || !input.trim() || aiOk === null}>
          {handoffMode ? "質問文を作る" : "送信"}
        </Button>
      </form>
    </section>
  );
}
