"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { getSupabase } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/config";
import { Button, Card, Notice } from "@/components/ui";

const input = "mt-1 w-full rounded-xl border border-subtle surface px-3 py-3 text-base";

/** 内部パスだけを許可（オープンリダイレクト防止） */
export function safeNext(next: string | null): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return "/";
  return next;
}

function messageOf(err: string): string {
  if (/Invalid login credentials/i.test(err)) return "メールアドレスまたはパスワードが違います。";
  if (/Email not confirmed/i.test(err)) return "メールアドレスの確認が済んでいません。届いたメールのリンクを開いてください。";
  if (/already registered|already exists/i.test(err)) return "このメールアドレスは登録済みです。ログインしてください。";
  if (/Password should be/i.test(err)) return "パスワードは8文字以上にしてください。";
  if (/rate limit/i.test(err)) return "試行回数が多すぎます。しばらく待ってからお試しください。";
  return "処理できませんでした。時間をおいて再度お試しください。";
}

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const params = useSearchParams();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(params.get("deleted") ? "アカウントを削除しました。" : params.get("error") ? "ログインできませんでした。もう一度お試しください。" : null);
  const next = safeNext(params.get("next"));

  if (!isSupabaseConfigured()) {
    return (
      <Card className="space-y-3">
        <Notice tone="info">サーバー（Supabase）が未設定のため、ローカルモードで動作しています。データはこの端末だけに保存され、ログインは不要です。</Notice>
        <Button onClick={() => router.replace("/")}>学習をはじめる</Button>
      </Card>
    );
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const sb = getSupabase()!;
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      if (mode === "login") {
        const { error } = await sb.auth.signInWithPassword({ email, password });
        if (error) throw error;
        router.replace(next);
        router.refresh();
      } else {
        if (password.length < 8) throw new Error("Password should be at least 8");
        const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: `${location.origin}/auth/callback?next=${encodeURIComponent(next)}` } });
        if (error) throw error;
        if (data.session) {
          router.replace(next);
          router.refresh();
        } else setInfo("確認メールを送信しました。メール内のリンクを開くと登録が完了します。");
      }
    } catch (err) {
      setError(messageOf(err instanceof Error ? err.message : String(err)));
    } finally {
      setBusy(false);
    }
  }

  async function reset() {
    if (!email) return setError("パスワード再設定用にメールアドレスを入力してください。");
    const { error } = await getSupabase()!.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/auth/callback?next=/settings` });
    if (error) setError(messageOf(error.message));
    else setInfo("パスワード再設定のメールを送信しました。");
  }

  return (
    <Card>
      <form onSubmit={submit} className="space-y-4">
        <label className="block text-sm font-medium">
          メールアドレス
          <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={input} />
        </label>
        <label className="block text-sm font-medium">
          パスワード{mode === "signup" && "（8文字以上）"}
          <input type="password" required minLength={mode === "signup" ? 8 : undefined} autoComplete={mode === "login" ? "current-password" : "new-password"} value={password} onChange={(e) => setPassword(e.target.value)} className={input} />
        </label>
        {error && <Notice tone="error">{error}</Notice>}
        {info && <Notice tone="ok">{info}</Notice>}
        <Button type="submit" disabled={busy} className="w-full" size="lg">
          {busy ? "処理中…" : mode === "login" ? "ログイン" : "登録する"}
        </Button>
      </form>
      <div className="mt-4 flex justify-between text-sm">
        {mode === "login" ? (
          <>
            <Link href={`/signup${next !== "/" ? `?next=${encodeURIComponent(next)}` : ""}`} className="text-accent-600 underline">
              新規登録
            </Link>
            <button onClick={reset} className="text-muted underline">
              パスワードを忘れた
            </button>
          </>
        ) : (
          <Link href="/login" className="text-accent-600 underline">
            登録済みの方はログイン
          </Link>
        )}
      </div>
    </Card>
  );
}

export function AuthPage({ mode }: { mode: "login" | "signup" }) {
  return (
    <div className="mx-auto max-w-sm space-y-6 pt-10">
      <div className="text-center">
        <div className="mx-auto mb-3 grid h-16 w-16 place-items-center rounded-2xl bg-gradient-to-br from-accent-400 to-accent-700 text-xl font-bold text-white">RYO</div>
        <h1 className="text-2xl font-bold">RYO LEARNING</h1>
        <p className="text-sm text-muted">会計・税務・経済を毎日少しずつ</p>
      </div>
      <AuthForm mode={mode} />
      <p className="text-center text-xs text-muted">
        顧問先名・マイナンバー・給与明細などの実データは登録しないでください。
        <br />
        <Link href="/privacy" className="underline">
          データの取り扱い
        </Link>
      </p>
    </div>
  );
}
