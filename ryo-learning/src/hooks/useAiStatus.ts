"use client";
import { useEffect, useState } from "react";

let cached: Promise<boolean> | null = null;

/** AI機能が使えるか（サーバーにAPIキーが設定されているか）。null=確認中 */
export function useAiStatus(): boolean | null {
  const [ok, setOk] = useState<boolean | null>(null);
  useEffect(() => {
    cached ??= fetch("/api/ai/status")
      .then((r) => r.json())
      .then((j) => Boolean(j.configured))
      .catch(() => {
        cached = null; // オフライン等は次回再確認
        return false;
      });
    let alive = true;
    cached.then((v) => alive && setOk(v));
    return () => {
      alive = false;
    };
  }, []);
  return ok;
}

export const AI_NOT_CONFIGURED = "AI機能は未設定です（サーバーに ANTHROPIC_API_KEY が設定されていません）。";
