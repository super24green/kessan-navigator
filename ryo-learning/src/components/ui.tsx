"use client";
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { STATUS_LABEL, type ReviewStatus } from "@/lib/content/types";

type Variant = "primary" | "secondary" | "ghost" | "danger";
const VARIANT: Record<Variant, string> = {
  primary: "bg-accent-600 text-white hover:bg-accent-700 shadow-sm shadow-accent-600/20",
  secondary: "surface-2 hover:brightness-95 dark:hover:brightness-110",
  ghost: "hover:surface-2",
  danger: "bg-red-600 text-white hover:bg-red-700",
};
const SIZE = { sm: "h-9 px-3 text-sm rounded-xl", md: "h-11 px-4 rounded-2xl", lg: "h-14 px-6 text-lg rounded-2xl" };

export function Button({ variant = "primary", size = "md", className = "", ...p }: ComponentProps<"button"> & { variant?: Variant; size?: keyof typeof SIZE }) {
  return (
    <button
      {...p}
      className={`tap inline-flex items-center justify-center gap-2 font-semibold disabled:opacity-40 disabled:pointer-events-none ${VARIANT[variant]} ${SIZE[size]} ${className}`}
    />
  );
}

export function LinkButton({ variant = "primary", size = "md", className = "", ...p }: ComponentProps<typeof Link> & { variant?: Variant; size?: keyof typeof SIZE }) {
  return <Link {...p} className={`tap inline-flex items-center justify-center gap-2 font-semibold ${VARIANT[variant]} ${SIZE[size]} ${className}`} />;
}

export function Card({ className = "", children, ...p }: ComponentProps<"div">) {
  return (
    <div {...p} className={`card p-4 ${className}`}>
      {children}
    </div>
  );
}

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: ReactNode; action?: ReactNode }) {
  return (
    <header className="mb-5 flex items-end justify-between gap-3 animate-in">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        {subtitle && <p className="text-muted text-sm mt-0.5">{subtitle}</p>}
      </div>
      {action}
    </header>
  );
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-center justify-between mt-6 mb-2">
      <h2 className="text-sm font-semibold text-muted tracking-wide">{children}</h2>
      {action}
    </div>
  );
}

const STATUS_STYLE: Record<ReviewStatus, string> = {
  verified: "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
  unverified: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  pending_review: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  needs_update: "bg-red-500/15 text-red-700 dark:text-red-300",
  rejected: "bg-zinc-500/15 text-zinc-600 dark:text-zinc-300",
};
export function StatusBadge({ status }: { status: ReviewStatus }) {
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[status]}`}>{STATUS_LABEL[status]}</span>;
}

export function Pill({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <span className={`inline-flex items-center rounded-full surface-2 px-2 py-0.5 text-xs text-muted ${className}`}>{children}</span>;
}

export function Notice({ tone = "info", children, className = "" }: { tone?: "info" | "warn" | "error" | "ok"; children: ReactNode; className?: string }) {
  const t = {
    info: "bg-accent-500/10 text-accent-800 dark:text-accent-200",
    warn: "bg-amber-500/12 text-amber-800 dark:text-amber-200",
    error: "bg-red-500/12 text-red-800 dark:text-red-200",
    ok: "bg-emerald-500/12 text-emerald-800 dark:text-emerald-200",
  }[tone];
  return (
    <div role={tone === "error" ? "alert" : "note"} className={`rounded-2xl px-4 py-3 text-sm leading-relaxed ${t} ${className}`}>
      {children}
    </div>
  );
}

export function Ring({ value, size = 64, stroke = 7, label }: { value: number; size?: number; stroke?: number; label?: ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  return (
    <div className="relative inline-grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--border)" strokeWidth={stroke} fill="none" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke="var(--color-accent-500)"
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - v)}
          style={{ transition: "stroke-dashoffset 600ms var(--ease-spring)" }}
        />
      </svg>
      <span className="absolute text-sm font-bold">{label}</span>
    </div>
  );
}

export function Loading({ label = "読み込み中…" }: { label?: string }) {
  return (
    <div className="py-16 text-center text-muted text-sm" role="status" aria-live="polite">
      <div className="mx-auto mb-3 h-6 w-6 animate-spin rounded-full border-2 border-accent-500 border-t-transparent" />
      {label}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="py-12 text-center">
      <p className="font-semibold">{title}</p>
      {children && <div className="text-muted text-sm mt-1">{children}</div>}
    </div>
  );
}

export const pct = (v: number | null | undefined, digits = 0) => (v == null ? "—" : `${(v * 100).toFixed(digits)}%`);
