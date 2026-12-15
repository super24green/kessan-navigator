"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useApp } from "@/components/providers";
import { Card, LinkButton, Loading, Ring, SectionTitle, Pill, pct } from "@/components/ui";
import { IconFlame, IconSearch, IconNews, IconCalc, IconPen } from "@/components/icons";
import { useStats } from "@/hooks/useStats";
import { useLive } from "@/hooks/useLive";
import { getActiveSession, getCachedNews } from "@/lib/db/local";
import { CATEGORY_MAP } from "@/lib/content/categories";

export default function HomePage() {
  const { content, settings } = useApp();
  const stats = useStats();
  const router = useRouter();
  const [q, setQ] = useState("");
  const active = useLive(getActiveSession, ["sessions"]);
  const news = useLive(getCachedNews, ["news"]);

  if (!content || !stats) return <Loading />;
  const goal = settings.dailyGoal;
  const done = stats.today.done;
  const achieved = Math.min(1, done / goal);
  const resumable = active && active.position < active.items.length;
  const weakCats = [...stats.categories].filter((c) => c.attempted > 0).sort((a, b) => (a.retention ?? 0) - (b.retention ?? 0)).slice(0, 2);
  const hour = new Date().getHours();
  const greet = hour < 11 ? "おはようございます" : hour < 18 ? "こんにちは" : "おつかれさまです";

  return (
    <div className="space-y-4">
      <header className="animate-in">
        <p className="text-sm text-muted">{new Date().toLocaleDateString("ja-JP", { month: "long", day: "numeric", weekday: "short" })}</p>
        <h1 className="text-2xl font-bold tracking-tight">{greet}</h1>
      </header>

      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          router.push(`/dictionary?q=${encodeURIComponent(q)}`);
        }}
        className="relative animate-in"
      >
        <IconSearch className="absolute left-4 top-1/2 -translate-y-1/2 text-muted" width={18} height={18} />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="用語をすばやく検索（例：げんかしょうきゃく）"
          aria-label="用語検索"
          className="h-12 w-full rounded-2xl border border-subtle surface pl-11 pr-4 outline-none focus:border-accent-500"
        />
      </form>

      <Card className="animate-in flex items-center gap-5 p-5">
        <Ring value={achieved} size={92} stroke={9} label={<span className="text-lg tabular-nums">{done}/{goal}</span>} />
        <div className="flex-1 min-w-0">
          <p className="text-sm text-muted">今日の目標</p>
          <p className="text-lg font-bold">{done >= goal ? "目標達成！" : `あと${goal - done}問`}</p>
          <p className="text-sm text-muted mt-0.5">
            復習 {stats.dueNow}問・達成率 {Math.round(achieved * 100)}%
          </p>
        </div>
      </Card>

      <LinkButton href={resumable ? "/study/run?resume=1" : done >= goal ? "/study/run?mode=more" : "/study/run?mode=auto"} size="lg" className="w-full" data-testid="start-study">
        {resumable ? `前回の続きから（${active!.position + 1}/${active!.items.length}問目）` : done >= goal ? `もう1セット（${goal}問）` : "学習開始"}
      </LinkButton>
      {resumable && (
        <Link href="/study/run?mode=auto" className="block text-center text-sm text-muted -mt-2" onClick={() => undefined}>
          新しく今日の学習を始める
        </Link>
      )}

      <div className="grid grid-cols-3 gap-3">
        <Card className="text-center p-3">
          <IconFlame className="mx-auto text-orange-500" />
          <p className="mt-1 text-xl font-bold tabular-nums">{stats.streak}</p>
          <p className="text-xs text-muted">連続日数</p>
        </Card>
        <Card className="text-center p-3">
          <p className="text-xl font-bold tabular-nums mt-1">{stats.today.newTerms}</p>
          <p className="text-xs text-muted mt-1">今日の新しい用語</p>
        </Card>
        <Card className="text-center p-3">
          <p className="text-xl font-bold tabular-nums mt-1">{pct(stats.retention)}</p>
          <p className="text-xs text-muted mt-1">記憶定着率</p>
        </Card>
      </div>

      <SectionTitle action={<Link href="/study/run?mode=weak" className="text-sm text-accent-600 dark:text-accent-300">苦手を復習</Link>}>苦手分野</SectionTitle>
      <Card>
        {stats.weak.length === 0 && weakCats.length === 0 ? (
          <p className="text-sm text-muted">まだデータがありません。学習を進めると、間違えやすい用語がここに表示されます。</p>
        ) : (
          <ul className="space-y-2">
            {stats.weak.slice(0, 3).map((w) => (
              <li key={w.termId}>
                <Link href={`/term/${w.termId}`} className="flex items-center justify-between gap-2">
                  <span className="font-medium truncate">{w.term}</span>
                  <Pill>{CATEGORY_MAP[w.category].short}・誤答{w.wrong}</Pill>
                </Link>
              </li>
            ))}
            {weakCats.map((c) => (
              <li key={c.id} className="flex items-center justify-between text-sm">
                <span>{c.name}</span>
                <span className="text-muted">定着率 {pct(c.retention)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <SectionTitle action={<Link href="/news" className="text-sm text-accent-600 dark:text-accent-300">すべて見る</Link>}>今日の経済ニュース</SectionTitle>
      <Card>
        {news?.length ? (
          <ul className="space-y-3">
            {news.slice(0, 3).map((n) => (
              <li key={n.id}>
                <Link href={`/news#${n.id}`} className="flex gap-3">
                  <IconNews className="mt-0.5 shrink-0 text-accent-500" width={18} height={18} />
                  <span>
                    <span className="font-medium leading-snug">{n.title}</span>
                    <span className="block text-xs text-muted">
                      {n.source}・{new Date(n.publishedAt).toLocaleDateString("ja-JP")}
                      {n.sample && "・教材用サンプル"}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted">
            <Link href="/news" className="text-accent-600 dark:text-accent-300">ニュース画面</Link>を開くと最新のニュースを取得します（ネット接続が必要です）。
          </p>
        )}
      </Card>

      <SectionTitle>トレーニング</SectionTitle>
      <div className="grid grid-cols-2 gap-3">
        <Link href="/drill" className="card tap p-4">
          <IconCalc className="text-accent-500" />
          <p className="mt-2 font-semibold">数字感覚</p>
          <p className="text-xs text-muted">%→円・増減率を暗算</p>
        </Link>
        <Link href="/practice" className="card tap p-4">
          <IconPen className="text-accent-500" />
          <p className="mt-2 font-semibold">実務シミュレーション</p>
          <p className="text-xs text-muted">顧問先への説明を練習</p>
        </Link>
      </div>
    </div>
  );
}
