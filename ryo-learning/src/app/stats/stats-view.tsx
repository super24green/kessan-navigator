"use client";
import Link from "next/link";
import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Line, ComposedChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card, Loading, PageHeader, SectionTitle, pct } from "@/components/ui";
import { useStats } from "@/hooks/useStats";
import { CATEGORY_MAP } from "@/lib/content/categories";

type Period = "daily" | "weekly" | "monthly";
const PERIOD_LABEL: Record<Period, string> = { daily: "日別", weekly: "週別", monthly: "月別" };

function Kpi({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card className="p-3">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-0.5 text-2xl font-bold tabular-nums">{value}</p>
      {hint && <p className="text-[11px] text-muted leading-snug">{hint}</p>}
    </Card>
  );
}

export function StatsView() {
  const stats = useStats();
  const [period, setPeriod] = useState<Period>("daily");
  if (!stats) return <Loading />;
  const series = stats[period].map((p) => ({ ...p, accuracyPct: p.accuracy == null ? null : Math.round(p.accuracy * 100) }));
  const hours = Math.floor(stats.totalMinutes / 60);

  return (
    <div>
      <PageHeader title="学習分析" subtitle="正答率（その場で解けた割合）と定着率（長期記憶の推定）を分けて表示します" />
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        <Kpi label="総学習時間" value={hours ? `${hours}時間${stats.totalMinutes % 60}分` : `${stats.totalMinutes}分`} />
        <Kpi label="解いた問題数" value={`${stats.totalAnswers}`} hint={`異なる問題 ${stats.uniqueQuestions}問`} />
        <Kpi label="覚えた用語数" value={`${stats.masteredTerms}`} hint={`学習した用語 ${stats.learnedTerms}`} />
        <Kpi label="正答率" value={pct(stats.accuracy)} hint={`直近30日 ${pct(stats.accuracy30)}`} />
        <Kpi label="記憶定着率（推定）" value={pct(stats.retention)} hint="いま解いたら思い出せる確率の平均" />
        <Kpi label="連続学習日数" value={`${stats.streak}日`} />
      </div>

      <SectionTitle
        action={
          <div className="flex gap-1" role="group" aria-label="期間">
            {(Object.keys(PERIOD_LABEL) as Period[]).map((p) => (
              <button key={p} onClick={() => setPeriod(p)} aria-pressed={period === p} className={`tap rounded-full px-2.5 py-1 text-xs ${period === p ? "bg-accent-600 text-white" : "surface-2"}`}>
                {PERIOD_LABEL[p]}
              </button>
            ))}
          </div>
        }
      >
        学習量と正答率
      </SectionTitle>
      <Card className="h-64 p-2">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={series} margin={{ top: 10, right: 8, left: -18, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
            <XAxis dataKey="label" tick={{ fontSize: 11, fill: "var(--muted)" }} tickLine={false} axisLine={false} />
            <YAxis yAxisId="c" tick={{ fontSize: 11, fill: "var(--muted)" }} tickLine={false} axisLine={false} allowDecimals={false} />
            <YAxis yAxisId="a" orientation="right" domain={[0, 100]} hide />
            <Tooltip contentStyle={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 12, fontSize: 12 }} formatter={(v, n) => (n === "正答率" ? `${v}%` : String(v))} />
            <Bar yAxisId="c" dataKey="count" name="問題数" fill="var(--color-accent-400)" radius={[6, 6, 0, 0]} />
            <Line yAxisId="a" dataKey="accuracyPct" name="正答率" stroke="var(--color-accent-700)" strokeWidth={2} dot={false} connectNulls />
          </ComposedChart>
        </ResponsiveContainer>
      </Card>

      <SectionTitle>今後7日間の復習予定</SectionTitle>
      <Card className="h-44 p-2">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={stats.forecast.map((f) => ({ ...f, label: `${Number(f.day.slice(5, 7))}/${Number(f.day.slice(8))}` }))} margin={{ top: 10, right: 8, left: -18, bottom: 0 }}>
            <XAxis dataKey="label" tick={{ fontSize: 11, fill: "var(--muted)" }} tickLine={false} axisLine={false} />
            <YAxis tick={{ fontSize: 11, fill: "var(--muted)" }} tickLine={false} axisLine={false} allowDecimals={false} />
            <Tooltip contentStyle={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 12, fontSize: 12 }} />
            <Bar dataKey="count" name="復習予定" fill="var(--color-accent-500)" radius={[6, 6, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </Card>

      <SectionTitle>分野別の理解度</SectionTitle>
      <Card className="p-0 overflow-hidden">
        <table className="w-full text-sm">
          <caption className="sr-only">分野別の理解度</caption>
          <thead className="surface-2 text-xs text-muted">
            <tr>
              <th className="px-3 py-2 text-left font-medium">分野</th>
              <th className="px-2 py-2 text-right font-medium">学習</th>
              <th className="px-2 py-2 text-right font-medium">正答率</th>
              <th className="px-2 py-2 text-right font-medium">定着率</th>
              <th className="px-3 py-2 text-left font-medium w-1/4">理解度</th>
            </tr>
          </thead>
          <tbody>
            {stats.categories.map((c) => (
              <tr key={c.id} className="border-t border-subtle">
                <td className="px-3 py-2">
                  <Link href={`/study/run?mode=category&cat=${c.id}`} className="hover:text-accent-600">
                    {c.name}
                  </Link>
                </td>
                <td className="px-2 py-2 text-right tabular-nums">
                  {c.attempted}/{c.total}
                </td>
                <td className="px-2 py-2 text-right tabular-nums">{pct(c.accuracy)}</td>
                <td className="px-2 py-2 text-right tabular-nums">{pct(c.retention)}</td>
                <td className="px-3 py-2">
                  <div className="h-2 rounded-full surface-2 overflow-hidden" title={pct(c.understanding)}>
                    <div className="h-full bg-accent-500" style={{ width: `${c.understanding * 100}%` }} />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <p className="mt-1 text-xs text-muted">理解度＝学習済みの割合×定着率。正答率が高くても定着率が低い分野は、時間が経つと忘れやすい状態です。</p>

      <SectionTitle>苦手ランキング</SectionTitle>
      <Card>
        {stats.weak.length ? (
          <ol className="space-y-2">
            {stats.weak.map((w, i) => (
              <li key={w.termId} className="flex items-center gap-3">
                <span className="w-5 text-right font-bold text-muted tabular-nums">{i + 1}</span>
                <Link href={`/term/${w.termId}`} className="flex-1 font-medium hover:text-accent-600">
                  {w.term}
                </Link>
                <span className="text-xs text-muted">
                  {CATEGORY_MAP[w.category].short}・誤答{w.wrong}/{w.answers}
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="text-sm text-muted">苦手な用語はまだありません。</p>
        )}
      </Card>
    </div>
  );
}
