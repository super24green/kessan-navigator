"use client";
import { useEffect, useState } from "react";
import { getAccessCode } from "@/lib/ai/access-client";

export interface AiServerStatus {
  configured: boolean;
  keySet: boolean;
  needsCode: boolean;
  codeSet: boolean;
}

let cached: Promise<AiServerStatus | null> | null = null;
export function fetchAiStatus(): Promise<AiServerStatus | null> {
  cached ??= fetch("/api/ai/status")
    .then((r) => r.json() as Promise<AiServerStatus>)
    .catch(() => {
      cached = null; // オフライン等は次回再確認
      return null;
    });
  return cached;
}

/** この端末で AI 機能を使えない理由（使えるなら null） */
export function aiUnavailableReason(s: AiServerStatus | null, localCode: string): string | null {
  if (!s) return "AI機能の状態を確認できませんでした（オフラインの可能性があります）。";
  if (!s.keySet) return "AI機能は未設定です（サーバーに ANTHROPIC_API_KEY が設定されていません）。";
  if (s.needsCode && !s.codeSet) return "AI機能を使うには、サーバー（Vercel）に AI_ACCESS_CODE の設定が必要です。";
  if (s.needsCode && !localCode) return "AIアクセスコードが未入力です。「設定」→「AI」で入力すると使えます。";
  return null;
}

/** AI機能の状態。reason が null なら利用可。loading 中は status=undefined */
export function useAiAvailability(): { status: AiServerStatus | null | undefined; reason: string | null } {
  const [status, setStatus] = useState<AiServerStatus | null | undefined>(undefined);
  const [code, setCode] = useState("");
  useEffect(() => {
    let alive = true;
    fetchAiStatus().then((s) => alive && setStatus(s));
    const read = () => setCode(getAccessCode());
    read();
    window.addEventListener("ryo-ai-access", read);
    return () => {
      alive = false;
      window.removeEventListener("ryo-ai-access", read);
    };
  }, []);
  return { status, reason: status === undefined ? null : aiUnavailableReason(status, code) };
}

/** 互換用：使えるか（null=確認中） */
export function useAiStatus(): boolean | null {
  const { status, reason } = useAiAvailability();
  return status === undefined ? null : reason === null;
}
