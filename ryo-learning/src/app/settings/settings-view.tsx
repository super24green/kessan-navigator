"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useApp } from "@/components/providers";
import { Button, Card, Notice, PageHeader, SectionTitle } from "@/components/ui";
import { CATEGORIES } from "@/lib/content/categories";
import { GOAL_OPTIONS, type NotifyPrefs } from "@/lib/settings";
import { exportAll, importAll, wipeLocal, type ImportSummary } from "@/lib/backup";
import { checkPushSupport, readEnv, urlBase64ToUint8Array, type PushSupport } from "@/lib/notify/support";
import { buildReminderIcs } from "@/lib/notify/ics";
import { publicConfig } from "@/lib/config";
import { PUSH_FLAG } from "@/components/local-notifier";
import { signOut } from "@/lib/account";
import { getAccessCode, setAccessCode, aiHeaders } from "@/lib/ai/access-client";
import { useAiAvailability } from "@/hooks/useAiStatus";
import { Furi } from "@/components/furigana";
import { toHiragana } from "@/lib/text";

const input = "rounded-xl border border-subtle surface px-3 py-2";

function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Seg<T extends string | number>({ value, options, onChange, label }: { value: T; options: { v: T; l: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex rounded-xl surface-2 p-1">
      {options.map((o) => (
        <button
          key={String(o.v)}
          role="radio"
          aria-checked={value === o.v}
          onClick={() => onChange(o.v)}
          className={`tap flex-1 rounded-lg px-2 py-2 text-sm font-medium ${value === o.v ? "surface shadow-sm text-accent" : "text-muted"}`}
        >
          {o.l}
        </button>
      ))}
    </div>
  );
}

function Toggle({ checked, onChange, label, testId }: { checked: boolean; onChange: (v: boolean) => void; label: string; testId?: string }) {
  return (
    <label className="flex items-center justify-between gap-3 py-2">
      <span className="text-sm">{label}</span>
      <input type="checkbox" role="switch" data-testid={testId} checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-5 w-9 accent-[var(--color-accent-500)]" />
    </label>
  );
}

export function SettingsView() {
  const { settings, updateSetting, sync, runSync, scheduler } = useApp();
  const router = useRouter();
  const [support, setSupport] = useState<PushSupport | null>(null);
  const [notifyMsg, setNotifyMsg] = useState<{ tone: "ok" | "error" | "info"; text: string } | null>(null);
  const [dataMsg, setDataMsg] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [wipeOnLogout, setWipeOnLogout] = useState(true);
  const [deleteText, setDeleteText] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const cloud = sync.mode === "cloud";
  const { status: aiStatus, reason: aiReason } = useAiAvailability();
  const [codeInput, setCodeInput] = useState("");
  const [aiMsg, setAiMsg] = useState<{ tone: "ok" | "error" | "info"; text: string } | null>(null);

  async function saveAccessCode() {
    setAccessCode(codeInput);
    setCodeInput("");
    if (!codeInput.trim()) return setAiMsg({ tone: "info", text: "この端末のアクセスコードを削除しました。" });
    // 正しいかどうかを、AIを呼ばずに確認する（コードが違えば 401、正しければ入力不正の 400）
    const r = await fetch("/api/ai/evaluate", { method: "POST", headers: aiHeaders(), body: "{}" }).catch(() => null);
    if (!r) return setAiMsg({ tone: "info", text: "保存しました（オフラインのため確認はしていません）。" });
    if (r.status === 401) setAiMsg({ tone: "error", text: "アクセスコードが違います。Vercel に設定した AI_ACCESS_CODE と同じ文字を入力してください。" });
    else if (r.status === 400) setAiMsg({ tone: "ok", text: "アクセスコードを確認しました。この端末で AI 機能が使えます。" });
    else setAiMsg({ tone: "info", text: "保存しました。" + ((await r.json().catch(() => ({})))?.message ?? "") });
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- ブラウザ環境の判定はマウント後にしか行えない
    setSupport(checkPushSupport(readEnv(cloud, Boolean(publicConfig.vapidPublicKey))));
  }, [cloud]);

  const setNotify = async (patch: Partial<NotifyPrefs>) => {
    const next = { ...settings.notify, ...patch };
    await updateSetting("notify", next);
    if (cloud && sync.userEmail) {
      // サーバー側の送信時刻も更新（失敗しても端末の設定は保存済み）
      fetch("/api/push/subscribe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prefs: next }) }).catch(() => undefined);
    }
  };

  async function enableNotifications() {
    setBusy(true);
    setNotifyMsg(null);
    try {
      if (typeof Notification === "undefined") throw new Error("このブラウザは通知に対応していません。カレンダー登録をお使いください。");
      const perm = await Notification.requestPermission();
      if (perm !== "granted") throw new Error("通知が許可されませんでした。端末の設定から許可できます。");
      const prefs = { ...settings.notify, enabled: true };
      await updateSetting("notify", prefs);
      const s = checkPushSupport(readEnv(cloud, Boolean(publicConfig.vapidPublicKey)));
      setSupport(s);
      if (s.ok) {
        const reg = await navigator.serviceWorker.register("/sw.js");
        await navigator.serviceWorker.ready;
        const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicConfig.vapidPublicKey) }));
        const res = await fetch("/api/push/subscribe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prefs, subscription: sub.toJSON() }) });
        if (!res.ok) throw new Error((await res.json().catch(() => ({})))?.message ?? "サーバーへの登録に失敗しました");
        localStorage.setItem(PUSH_FLAG, "1");
        setNotifyMsg({ tone: "ok", text: "通知を有効にしました。アプリを閉じていても設定時刻に届きます。" });
      } else {
        localStorage.removeItem(PUSH_FLAG);
        setNotifyMsg({ tone: "info", text: `アプリを開いている間の通知を有効にしました。${s.message}` });
      }
    } catch (e) {
      setNotifyMsg({ tone: "error", text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  }

  async function disableNotifications() {
    await setNotify({ enabled: false });
    const reg = await navigator.serviceWorker?.getRegistration();
    const sub = await reg?.pushManager?.getSubscription();
    if (sub) {
      await fetch("/api/push/subscribe", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => undefined);
      await sub.unsubscribe().catch(() => undefined);
    }
    localStorage.removeItem(PUSH_FLAG);
    setNotifyMsg({ tone: "info", text: "通知をオフにしました。" });
  }

  async function testPush() {
    setNotifyMsg(null);
    if (localStorage.getItem(PUSH_FLAG) === "1") {
      const r = await fetch("/api/push/test", { method: "POST" });
      const j = await r.json().catch(() => ({}));
      setNotifyMsg(r.ok ? { tone: "ok", text: `テスト通知を送信しました（${j.sent}/${j.total}台）` } : { tone: "error", text: j.message ?? "送信に失敗しました" });
    } else if (typeof Notification !== "undefined" && Notification.permission === "granted") {
      const reg = await navigator.serviceWorker?.getRegistration();
      if (reg) await reg.showNotification("RYO LEARNING", { body: "テスト通知です。", icon: "/icons/icon-192.png" });
      else new Notification("RYO LEARNING", { body: "テスト通知です。" });
      setNotifyMsg({ tone: "ok", text: "この端末にテスト通知を表示しました。" });
    } else setNotifyMsg({ tone: "error", text: "先に「通知を有効にする」を押してください。" });
  }

  async function doExport() {
    const data = await exportAll();
    download(`ryo-learning-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data, null, 1), "application/json");
    setDataMsg({ tone: "ok", text: `書き出しました（学習記録 ${data.data.logs.length} 件）` });
  }

  async function doImport(file: File) {
    setBusy(true);
    try {
      if (file.size > 30_000_000) throw new Error("ファイルが大きすぎます");
      const r: ImportSummary = await importAll(JSON.parse(await file.text()), scheduler);
      setDataMsg({ tone: "ok", text: `復元しました：学習記録 ${r.logsAdded} 件追加、データ ${r.rowsUpdated} 件更新${r.skipped ? `、${r.skipped} 件スキップ（個人情報の可能性または形式不正）` : ""}` });
      if (cloud) runSync();
    } catch (e) {
      setDataMsg({ tone: "error", text: `復元できませんでした：${e instanceof Error ? e.message : String(e)}` });
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function deleteAccount() {
    setBusy(true);
    const r = await fetch("/api/account/delete", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirm: deleteText }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      setBusy(false);
      return setDataMsg({ tone: "error", text: j.message ?? "削除に失敗しました" });
    }
    await signOut({ wipe: true });
    location.replace("/login?deleted=1"); // 状態を完全に破棄するため再読込
  }

  const n = settings.notify;
  return (
    <div className="space-y-5">
      <PageHeader title="設定" />

      <section aria-labelledby="s-learn">
        <SectionTitle>
          <span id="s-learn">学習</span>
        </SectionTitle>
        <Card className="space-y-4">
          <div>
            <p className="mb-2 text-sm font-medium">1日の目標（問）</p>
            <Seg label="1日の目標" value={settings.dailyGoal} options={GOAL_OPTIONS.map((v) => ({ v, l: `${v}問` }))} onChange={(v) => updateSetting("dailyGoal", v)} />
            <p className="mt-1 text-xs text-muted">復習が多い日は、目標の約2倍までに抑えて残りは翌日以降に回します。</p>
          </div>
          <FuriganaSettings />
          <label className="block text-sm font-medium">
            記憶の定着目標：{Math.round(settings.retention * 100)}%
            <input type="range" min={0.8} max={0.95} step={0.01} value={settings.retention} onChange={(e) => updateSetting("retention", Number(e.target.value))} className="mt-2 w-full accent-[var(--color-accent-500)]" />
            <span className="block text-xs font-normal text-muted">高くすると復習の間隔が短くなり、回数が増えます（推奨 90%）。</span>
          </label>
          <div>
            <p className="mb-2 text-sm font-medium">「今日の学習」に出す分野（未選択＝資格試験以外のすべて）</p>
            <div className="flex flex-wrap gap-2">
              {CATEGORIES.map((c) => {
                const on = settings.studyCategories.includes(c.id);
                return (
                  <button
                    key={c.id}
                    aria-pressed={on}
                    onClick={() => updateSetting("studyCategories", on ? settings.studyCategories.filter((x) => x !== c.id) : [...settings.studyCategories, c.id])}
                    className={`tap rounded-full px-3 py-1.5 text-sm ${on ? "bg-accent-500 text-white" : "surface-2"}`}
                  >
                    {c.name}
                  </button>
                );
              })}
            </div>
          </div>
          <label className="block text-sm font-medium">
            税制の表示年分
            <select value={settings.fiscalYearView ?? ""} onChange={(e) => updateSetting("fiscalYearView", e.target.value ? Number(e.target.value) : null)} className={`${input} mt-1 w-full`}>
              <option value="">最新（教材の適用年度）</option>
              {[2024, 2025, 2026, 2027].map((y) => (
                <option key={y} value={y}>
                  {y}年分（令和{y - 2018}年分）
                </option>
              ))}
            </select>
            <span className="block text-xs font-normal text-muted">改正前の内容がある用語は、選んだ年分の内容で表示します。</span>
          </label>
        </Card>
      </section>

      <section aria-labelledby="s-look">
        <SectionTitle>
          <span id="s-look">表示</span>
        </SectionTitle>
        <Card>
          <Seg
            label="テーマ"
            value={settings.theme}
            options={[
              { v: "system", l: "自動" },
              { v: "light", l: "ライト" },
              { v: "dark", l: "ダーク" },
            ]}
            onChange={(v) => updateSetting("theme", v)}
          />
        </Card>
      </section>

      {aiStatus?.needsCode && (
        <section aria-labelledby="s-ai">
          <SectionTitle>
            <span id="s-ai">AI</span>
          </SectionTitle>
          <Card className="space-y-3">
            <p className="text-sm">
              ログイン機能を使わない公開環境では、AI 機能（有料の API）を使える人を限定するため、アクセスコードが必要です。Vercel に設定した <code>AI_ACCESS_CODE</code> と同じ文字を入力してください。コードはこの端末だけに保存されます。
            </p>
            <p className="text-sm">状態：{aiReason ? <span className="text-amber-700 dark:text-amber-300">{aiReason}</span> : <span className="text-emerald-600">使えます</span>}</p>
            <div className="flex gap-2">
              <input
                type="password"
                autoComplete="off"
                aria-label="AIアクセスコード"
                placeholder={getAccessCode() ? "入力済み（変更する場合のみ入力）" : "アクセスコード"}
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value)}
                maxLength={200}
                className={`${input} flex-1`}
              />
              <Button onClick={saveAccessCode} disabled={!codeInput.trim()} data-testid="save-access-code">
                保存
              </Button>
            </div>
            {getAccessCode() && (
              <button type="button" className="text-sm text-muted underline" onClick={() => { setAccessCode(""); setAiMsg({ tone: "info", text: "この端末のアクセスコードを削除しました。" }); }}>
                この端末のコードを削除
              </button>
            )}
            {aiMsg && <Notice tone={aiMsg.tone}>{aiMsg.text}</Notice>}
          </Card>
        </section>
      )}

      <section aria-labelledby="s-notify">
        <SectionTitle>
          <span id="s-notify">通知</span>
        </SectionTitle>
        <Card className="space-y-3">
          {support && !support.ok && <Notice tone="info">{support.message}</Notice>}
          <div className="flex flex-wrap gap-2">
            {n.enabled ? (
              <Button variant="secondary" onClick={disableNotifications} data-testid="notify-off">
                通知をオフにする
              </Button>
            ) : (
              <Button onClick={enableNotifications} disabled={busy} data-testid="notify-on">
                通知を有効にする
              </Button>
            )}
            <Button variant="secondary" onClick={testPush} disabled={!n.enabled}>
              テスト通知
            </Button>
            <Button variant="secondary" onClick={() => download("ryo-learning-reminders.ics", buildReminderIcs(n, publicConfig.siteUrl || location.origin), "text/calendar")}>
              カレンダーに登録（.ics）
            </Button>
          </div>
          <div className="divide-y divide-[var(--border)]">
            <div className="flex items-center gap-3">
              <div className="flex-1">
                <Toggle label="朝：今日のニュース" checked={n.news} onChange={(v) => setNotify({ news: v })} />
              </div>
              <input type="time" aria-label="ニュース通知の時刻" value={n.newsTime} onChange={(e) => e.target.value && setNotify({ newsTime: e.target.value })} className={input} />
            </div>
            <div className="flex items-center gap-3">
              <div className="flex-1">
                <Toggle label="昼：新しい用語" checked={n.newCards} onChange={(v) => setNotify({ newCards: v })} />
              </div>
              <input type="time" aria-label="新しい用語通知の時刻" value={n.newTime} onChange={(e) => e.target.value && setNotify({ newTime: e.target.value })} className={input} />
            </div>
            <label className="flex items-center justify-between py-2 text-sm">
              昼に学ぶ新しい用語の数
              <input type="number" min={1} max={50} value={n.newCount} onChange={(e) => setNotify({ newCount: Math.min(50, Math.max(1, Number(e.target.value) || 5)) })} className={`${input} w-20`} />
            </label>
            <div className="flex items-center gap-3">
              <div className="flex-1">
                <Toggle label="夜：今日の復習" checked={n.review} onChange={(v) => setNotify({ review: v })} />
              </div>
              <input type="time" aria-label="復習通知の時刻" value={n.reviewTime} onChange={(e) => e.target.value && setNotify({ reviewTime: e.target.value })} className={input} />
            </div>
          </div>
          {notifyMsg && <Notice tone={notifyMsg.tone}>{notifyMsg.text}</Notice>}
          <p className="text-xs text-muted">通知には件数だけを表示し、学習内容は含めません。プッシュ通知が使えない端末では「カレンダーに登録」で毎日のリマインダーを設定できます。</p>
        </Card>
      </section>

      <section aria-labelledby="s-data">
        <SectionTitle>
          <span id="s-data">データ</span>
        </SectionTitle>
        <Card className="space-y-3">
          <div className="text-sm">
            {cloud ? (
              <>
                <p>
                  同期：{sync.running ? "同期中…" : sync.lastError ? <span className="text-red-600">エラー（{sync.lastError}）</span> : "正常"}
                  {sync.pending > 0 && `・未送信 ${sync.pending} 件`}
                </p>
                <p className="text-xs text-muted">最終同期：{sync.lastSyncAt ? new Date(sync.lastSyncAt).toLocaleString("ja-JP") : "未実施"}</p>
              </>
            ) : (
              <p>ローカルモード：データはこの端末だけに保存されています。定期的にバックアップを書き出してください。</p>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {cloud && (
              <Button variant="secondary" onClick={() => runSync()} disabled={sync.running}>
                今すぐ同期
              </Button>
            )}
            <Button variant="secondary" onClick={doExport} data-testid="export">
              バックアップを書き出す
            </Button>
            <Button variant="secondary" onClick={() => fileRef.current?.click()} disabled={busy}>
              バックアップから復元
            </Button>
            <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" data-testid="import-file" onChange={(e) => e.target.files?.[0] && doImport(e.target.files[0])} />
          </div>
          {dataMsg && <Notice tone={dataMsg.tone}>{dataMsg.text}</Notice>}
          {!cloud && (
            <Button
              variant="danger"
              onClick={async () => {
                if (confirm("この端末の学習記録・設定・自作教材をすべて削除します。元に戻せません。よろしいですか？")) {
                  await wipeLocal();
                  location.replace("/");
                }
              }}
            >
              この端末のデータをすべて削除
            </Button>
          )}
        </Card>
      </section>

      {cloud && (
        <section aria-labelledby="s-account">
          <SectionTitle>
            <span id="s-account">アカウント</span>
          </SectionTitle>
          <Card className="space-y-3">
            <p className="text-sm">ログイン中：{sync.userEmail ?? "—"}</p>
            <label className="flex gap-2 text-sm">
              <input type="checkbox" checked={wipeOnLogout} onChange={(e) => setWipeOnLogout(e.target.checked)} />
              ログアウト時にこの端末のデータを消す（共有端末では推奨）
            </label>
            {wipeOnLogout && sync.pending > 0 && <Notice tone="warn">未送信のデータが {sync.pending} 件あります。先に「今すぐ同期」を行ってください。</Notice>}
            <Button
              variant="secondary"
              onClick={async () => {
                await signOut({ wipe: wipeOnLogout });
                router.replace("/login");
                router.refresh();
              }}
            >
              ログアウト
            </Button>
            <details className="rounded-xl border border-red-300/50 p-3">
              <summary className="cursor-pointer text-sm font-semibold text-red-600">アカウントを削除</summary>
              <p className="mt-2 text-sm">アカウントと、サーバーに保存された学習記録・設定・自作教材をすべて削除します。元に戻せません。必要なら先にバックアップを書き出してください。</p>
              <label className="mt-2 block text-sm">
                確認のため「削除する」と入力
                <input value={deleteText} onChange={(e) => setDeleteText(e.target.value)} className={`${input} mt-1 w-full`} />
              </label>
              <Button variant="danger" className="mt-2" disabled={deleteText !== "削除する" || busy} onClick={deleteAccount}>
                完全に削除する
              </Button>
            </details>
          </Card>
        </section>
      )}
    </div>
  );
}

/** ふりがなの表示と、読めない言葉の読みの追加 */
function FuriganaSettings() {
  const { settings, updateSetting } = useApp();
  const [word, setWord] = useState("");
  const [reading, setReading] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const list = settings.customReadings ?? [];
  const add = () => {
    const w = word.trim();
    const r = toHiragana(reading.trim()).replace(/\s/g, "");
    if (!/\p{Script=Han}/u.test(w)) return setMsg("漢字を含む言葉を入力してください。");
    if (!/^[\p{Script=Hiragana}ー]+$/u.test(r)) return setMsg("読みはひらがな（またはカタカナ）で入力してください。");
    if (w.length > 30 || r.length > 60) return setMsg("長すぎます。言葉は30文字までにしてください。");
    updateSetting("customReadings", [...list.filter((x) => x.word !== w), { word: w, reading: r }].slice(-300));
    setWord("");
    setReading("");
    setMsg(`「${w}（${r}）」を追加しました。`);
  };
  return (
    <div className="space-y-2" data-testid="furigana-settings">
      <p className="text-sm font-medium">ふりがな</p>
      <Seg
        label="ふりがな"
        value={settings.furigana ?? "first"}
        options={[
          { v: "off", l: "なし" },
          { v: "first", l: "最初の1回" },
          { v: "all", l: "毎回" },
        ]}
        onChange={(v) => updateSetting("furigana", v)}
      />
      <p className="rounded-xl surface-2 px-3 py-2 text-sm leading-loose">
        例：<Furi text="減価償却費を損金に算入し、按分して計上する。" />
      </p>
      <p className="text-xs text-muted">難しい言葉・用語に読みを付けます。辞書にない言葉は下で追加できます（この端末とログイン中の他の端末で使えます）。</p>
      <div className="grid grid-cols-[1fr_1fr_auto] gap-2">
        <input value={word} onChange={(e) => setWord(e.target.value)} maxLength={30} placeholder="言葉（例：斟酌）" aria-label="読みを追加する言葉" className="h-10 min-w-0 rounded-xl border border-subtle surface px-2 text-sm" />
        <input value={reading} onChange={(e) => setReading(e.target.value)} maxLength={60} placeholder="読み（しんしゃく）" aria-label="読み" className="h-10 min-w-0 rounded-xl border border-subtle surface px-2 text-sm" />
        <Button type="button" size="sm" onClick={add} disabled={!word.trim() || !reading.trim()}>
          追加
        </Button>
      </div>
      {msg && (
        <p className="text-xs text-muted" role="status">
          {msg}
        </p>
      )}
      {list.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {list.map((x) => (
            <li key={x.word} className="flex items-center gap-1 rounded-full surface-2 py-1 pl-3 pr-1 text-sm">
              <ruby>
                {x.word}
                <rt>{x.reading}</rt>
              </ruby>
              <button type="button" aria-label={`「${x.word}」の読みを削除`} onClick={() => updateSetting("customReadings", list.filter((y) => y.word !== x.word))} className="tap grid h-6 w-6 place-items-center rounded-full text-muted">
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
