"use client";
import Link from "next/link";
import { SIDE_EXTRA } from "@/components/app-shell";
import { Card, PageHeader } from "@/components/ui";
import { useApp } from "@/components/providers";

const DESC: Record<string, string> = {
  "/drill": "パーセント・増減率・税額の暗算練習",
  "/practice": "顧問先対応を想定した記述問題（AI評価つき）",
  "/map": "用語のつながりをネットワーク図で確認",
  "/news": "今日の経済ニュース3本と用語解説",
  "/manage": "確認待ち教材・法改正チェック・AI生成",
  "/settings": "目標・通知・テーマ・バックアップ・アカウント",
};

export default function MorePage() {
  const { sync } = useApp();
  return (
    <div className="space-y-4">
      <PageHeader title="その他" subtitle={sync.mode === "local" ? "ローカルモード（この端末だけに保存）" : sync.userEmail ?? undefined} />
      <Card className="divide-y divide-[var(--border)] p-0">
        {SIDE_EXTRA.map((t) => (
          <Link key={t.href} href={t.href} className="tap flex items-center gap-3 px-4 py-3.5">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-accent-500/12 text-accent-600">
              <t.icon width={20} height={20} />
            </span>
            <span className="flex-1">
              <span className="block font-medium">{t.label}</span>
              <span className="block text-xs text-muted">{DESC[t.href]}</span>
            </span>
            <span aria-hidden className="text-muted">›</span>
          </Link>
        ))}
      </Card>
      <p className="text-center text-xs text-muted">
        <Link href="/privacy" className="underline">
          データの取り扱い
        </Link>
      </p>
    </div>
  );
}
