"use client";
/** AIアクセスコード（この端末だけに保存。サーバーへはヘッダーで送る） */
const KEY = "ryo-ai-access-code";
export const ACCESS_HEADER = "x-ryo-access-code";

export function getAccessCode(): string {
  try {
    return localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}
export function setAccessCode(code: string) {
  const v = code.trim();
  if (v) localStorage.setItem(KEY, v);
  else localStorage.removeItem(KEY);
  window.dispatchEvent(new Event("ryo-ai-access"));
}
export function aiHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const code = getAccessCode();
  return { "Content-Type": "application/json", ...(code ? { [ACCESS_HEADER]: code } : {}), ...extra };
}
