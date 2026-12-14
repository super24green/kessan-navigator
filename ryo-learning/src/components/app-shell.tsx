"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useOnline } from "@/hooks/useOnline";
import { useApp } from "./providers";
import { IconBook, IconChart, IconHome, IconMore, IconStudy, IconWifiOff, IconNews, IconMap, IconSpark, IconSettings, IconCalc, IconPen } from "./icons";

const TABS = [
  { href: "/", label: "ホーム", icon: IconHome },
  { href: "/study", label: "学習", icon: IconStudy },
  { href: "/dictionary", label: "辞典", icon: IconBook },
  { href: "/stats", label: "分析", icon: IconChart },
  { href: "/more", label: "その他", icon: IconMore },
];

export const SIDE_EXTRA = [
  { href: "/drill", label: "数字感覚", icon: IconCalc },
  { href: "/practice", label: "実務シミュレーション", icon: IconPen },
  { href: "/map", label: "知識マップ", icon: IconMap },
  { href: "/news", label: "経済ニュース", icon: IconNews },
  { href: "/manage", label: "教材管理・AI生成", icon: IconSpark },
  { href: "/settings", label: "設定", icon: IconSettings },
];

const HIDE_NAV = ["/login", "/signup", "/auth"];

function isActive(path: string, href: string) {
  return href === "/" ? path === "/" : path === href || path.startsWith(href + "/");
}

export function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname() ?? "/";
  const online = useOnline();
  const { sync } = useApp();
  const hideNav = HIDE_NAV.some((p) => path.startsWith(p));
  const focusMode = path.startsWith("/study/run");

  return (
    <div className="min-h-dvh md:flex">
      {!hideNav && (
        <aside className="hidden md:flex md:w-60 lg:w-64 shrink-0 flex-col gap-1 border-r border-subtle p-4 sticky top-0 h-dvh">
          <Link href="/" className="mb-6 px-3 text-lg font-bold tracking-tight">
            RYO <span className="text-accent-600">LEARNING</span>
          </Link>
          {[...TABS.filter((t) => t.href !== "/more"), ...SIDE_EXTRA].map((t) => (
            <Link
              key={t.href}
              href={t.href}
              aria-current={isActive(path, t.href) ? "page" : undefined}
              className={`tap flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium ${
                isActive(path, t.href) ? "bg-accent-500/12 text-accent-700 dark:text-accent-200" : "text-muted hover:surface-2"
              }`}
            >
              <t.icon width={20} height={20} />
              {t.label}
            </Link>
          ))}
          <div className="mt-auto px-3 text-xs text-muted">
            {sync.mode === "local" ? "ローカルモード（この端末のみ保存）" : sync.userEmail ? "クラウド同期中" : "未ログイン"}
          </div>
        </aside>
      )}
      <div className="flex-1 min-w-0">
        {!online && (
          <div role="status" className="sticky top-0 z-30 flex items-center justify-center gap-2 bg-amber-500 px-3 py-1.5 text-xs font-semibold text-white">
            <IconWifiOff width={16} height={16} />
            オフライン：学習は続けられます。記録は接続時に同期します（AI・ニュースは利用不可）
          </div>
        )}
        <main className={`mx-auto w-full max-w-3xl px-4 pt-5 ${hideNav || focusMode ? "pb-10" : "pb-28 md:pb-10"}`}>{children}</main>
      </div>
      {!hideNav && !focusMode && (
        <nav aria-label="メインメニュー" className="md:hidden fixed inset-x-0 bottom-0 z-40 border-t border-subtle backdrop-blur-xl safe-bottom" style={{ background: "color-mix(in oklab, var(--surface) 85%, transparent)" }}>
          <ul className="grid grid-cols-5">
            {TABS.map((t) => {
              const active = isActive(path, t.href) || (t.href === "/more" && SIDE_EXTRA.some((s) => isActive(path, s.href)));
              return (
                <li key={t.href}>
                  <Link
                    href={t.href}
                    aria-current={active ? "page" : undefined}
                    className={`tap flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium ${active ? "text-accent-600 dark:text-accent-300" : "text-muted"}`}
                  >
                    <t.icon width={24} height={24} />
                    {t.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      )}
    </div>
  );
}
