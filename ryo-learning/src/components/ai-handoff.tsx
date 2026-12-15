"use client";
import { useState } from "react";
import { handoffUrl, MAX_URL_PROMPT, type AiApp } from "@/lib/ai/handoff";
import { containsSensitiveData } from "@/lib/security/sensitive";
import { aiErrorMessage } from "@/lib/ai/shared";
import { Notice } from "./ui";

const APPS: { id: AiApp; label: string }[] = [
  { id: "claude", label: "Claudeで開く" },
  { id: "chatgpt", label: "ChatGPTで開く" },
];

async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * 月額プランで使っている Claude・ChatGPT アプリに質問文を渡す（このアプリからは有料APIを使わない）。
 * 質問文はクリップボードにもコピーするので、アプリ側で自動入力されない場合は貼り付けて送信する。
 */
export function AiHandoff({ prompt, title = "AIアプリで聞く", compact = false }: { prompt: string; title?: string; compact?: boolean }) {
  const [msg, setMsg] = useState<string | null>(null);
  const [show, setShow] = useState(false);
  const sensitive = containsSensitiveData(prompt);
  if (sensitive) return <Notice tone="error">{aiErrorMessage("sensitive")}</Notice>;
  const long = prompt.length > MAX_URL_PROMPT;

  return (
    <div className={compact ? "space-y-2" : "space-y-2 rounded-2xl surface-2 p-3"} data-testid="ai-handoff">
      {!compact && <p className="text-sm font-semibold">{title}</p>}
      <div className="flex flex-wrap gap-2">
        {APPS.map((a) => (
          <a
            key={a.id}
            href={handoffUrl(a.id, prompt)}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => {
              copy(prompt).then((ok) => setMsg(ok ? (long ? "質問文をコピーしました。開いたアプリの入力欄に貼り付けて送信してください。" : "質問文をコピーしました。入力欄に入っていなければ、貼り付けて送信してください。") : "アプリを開きました。下の「質問文を表示」からコピーして貼り付けてください。"));
            }}
            className="tap inline-flex items-center rounded-xl bg-accent-600 px-3 py-2 text-sm font-semibold text-white"
          >
            {a.label}
          </a>
        ))}
        <button type="button" onClick={async () => setMsg((await copy(prompt)) ? "質問文をコピーしました。" : "コピーできませんでした。下の質問文を長押しして選択してください。")} className="tap rounded-xl surface px-3 py-2 text-sm border border-subtle">
          コピーのみ
        </button>
        <button type="button" onClick={() => setShow((v) => !v)} className="tap rounded-xl px-2 py-2 text-sm text-muted underline">
          {show ? "質問文を隠す" : "質問文を表示"}
        </button>
      </div>
      {msg && (
        <p className="text-xs text-muted" role="status">
          {msg}
        </p>
      )}
      {show && <textarea readOnly value={prompt} rows={8} className="w-full rounded-xl border border-subtle surface p-2 text-xs" aria-label="質問文" />}
      <p className="text-[11px] text-muted">お使いの Claude・ChatGPT の月額プランで回答します（このアプリから追加料金は発生しません）。AIの回答は参考情報です。</p>
    </div>
  );
}
