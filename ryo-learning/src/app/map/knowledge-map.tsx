"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { useApp } from "@/components/providers";
import { Card, Loading, PageHeader, StatusBadge } from "@/components/ui";
import { useLearningData } from "@/hooks/useStats";
import { CATEGORIES, CATEGORY_MAP } from "@/lib/content/categories";
import type { CategoryId } from "@/lib/content/types";
import { forceLayout } from "@/lib/graph/layout";
import { retrievability } from "@/lib/learning/scheduler";

const W = 1200;
const H = 900;
const HUES: Record<CategoryId, number> = { nencho: 280, payroll: 250, bookkeeping: 210, monthly: 180, closing: 150, corporate: 30, consumption: 0, analysis: 320, economy: 100, lifeins: 60, taxplan: 15, boki3: 230 };

export function KnowledgeMap() {
  const { content } = useApp();
  const { cards } = useLearningData();
  const params = useSearchParams();
  const [selected, setSelected] = useState<string | null>(params.get("focus"));
  const [cat, setCat] = useState<CategoryId | null>(null);
  const [view, setView] = useState({ x: 0, y: 0, s: 1 });
  const drag = useRef<{ x: number; y: number; vx: number; vy: number; moved: boolean } | null>(null);

  const graph = useMemo(() => {
    if (!content) return null;
    const terms = content.terms.filter((t) => !cat || t.category === cat);
    const ids = new Set(terms.map((t) => t.id));
    const seen = new Set<string>();
    const edges = terms.flatMap((t) =>
      t.related
        .filter((r) => ids.has(r))
        .map((r) => ({ source: t.id, target: r }))
        .filter((e) => {
          const k = [e.source, e.target].sort().join("|");
          if (seen.has(k)) return false;
          seen.add(k);
          return true;
        }),
    );
    const nodes = forceLayout(terms.map((t) => ({ id: t.id, group: t.category })), edges, { width: W, height: H, iterations: cat ? 300 : 220, seed: cat ?? "all" });
    return { nodes, edges, pos: new Map(nodes.map((n) => [n.id, n])) };
  }, [content, cat]);

  // 用語ごとの定着度（関連問題の想起確率の平均）
  const mastery = useMemo(() => {
    const m = new Map<string, number>();
    if (!content || !cards) return m;
    const byTerm = new Map<string, number[]>();
    for (const c of cards) {
      const q = content.questionMap.get(c.questionId);
      if (!q) continue;
      byTerm.set(q.termId, [...(byTerm.get(q.termId) ?? []), retrievability(c)]);
    }
    for (const [t, rs] of byTerm) m.set(t, rs.reduce((a, b) => a + b, 0) / rs.length);
    return m;
  }, [content, cards]);

  if (!content || !graph) return <Loading label="知識マップを作成しています…" />;
  const sel = selected ? content.termMap.get(selected) : undefined;
  const neighbors = new Set(sel ? [sel.id, ...sel.related, ...content.terms.filter((t) => t.related.includes(sel.id)).map((t) => t.id)] : []);

  return (
    <div>
      <PageHeader title="知識マップ" subtitle="用語のつながりを図で確認。円が濃いほど記憶が定着しています" />
      <div className="mb-2 flex gap-1.5 overflow-x-auto pb-1 -mx-4 px-4">
        <button onClick={() => setCat(null)} aria-pressed={!cat} className={`tap shrink-0 rounded-full px-3 py-1 text-xs ${!cat ? "bg-accent-600 text-white" : "surface-2"}`}>
          すべて
        </button>
        {CATEGORIES.map((c) => (
          <button key={c.id} onClick={() => setCat(c.id)} aria-pressed={cat === c.id} className={`tap shrink-0 rounded-full px-3 py-1 text-xs ${cat === c.id ? "bg-accent-600 text-white" : "surface-2"}`}>
            {c.short}
          </button>
        ))}
      </div>
      <div className="card relative overflow-hidden p-0" style={{ touchAction: "none" }}>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="block h-[60vh] w-full select-none"
          role="img"
          aria-label="用語の関係図"
          onWheel={(e) => setView((v) => ({ ...v, s: Math.min(4, Math.max(0.5, v.s * (e.deltaY < 0 ? 1.1 : 0.9))) }))}
          onPointerDown={(e) => {
            (e.target as Element).setPointerCapture?.(e.pointerId);
            drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y, moved: false };
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d) return;
            const mx = e.clientX - d.x;
            const my = e.clientY - d.y;
            if (Math.abs(mx) + Math.abs(my) > 4) d.moved = true;
            setView((v) => ({ ...v, x: d.vx + mx * 1.5, y: d.vy + my * 1.5 }));
          }}
          onPointerUp={(e) => {
            const d = drag.current;
            drag.current = null;
            if (d && !d.moved) {
              const id = (e.target as Element).closest("[data-node]")?.getAttribute("data-node");
              setSelected(id ?? null);
            }
          }}
        >
          <g transform={`translate(${view.x} ${view.y}) translate(${W / 2} ${H / 2}) scale(${view.s}) translate(${-W / 2} ${-H / 2})`}>
            {graph.edges.map((e) => {
              const a = graph.pos.get(e.source)!;
              const b = graph.pos.get(e.target)!;
              const hi = sel && neighbors.has(e.source) && neighbors.has(e.target) && (e.source === sel.id || e.target === sel.id);
              return <line key={e.source + e.target} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={hi ? "var(--color-accent-500)" : "var(--border)"} strokeWidth={hi ? 2.5 : 1} />;
            })}
            {graph.nodes.map((n) => {
              const t = content.termMap.get(n.id)!;
              const m = mastery.get(n.id) ?? 0;
              const dim = sel && !neighbors.has(n.id);
              return (
                <g key={n.id} data-node={n.id} opacity={dim ? 0.25 : 1} style={{ cursor: "pointer" }}>
                  <circle cx={n.x} cy={n.y} r={n.id === selected ? 13 : 9} fill={`oklch(${0.85 - m * 0.3} ${0.05 + m * 0.15} ${HUES[t.category]})`} stroke={n.id === selected ? "var(--color-accent-600)" : "var(--surface)"} strokeWidth={2} />
                  {(view.s > 1.2 || cat || neighbors.has(n.id)) && (
                    <text x={n.x} y={n.y - 14} textAnchor="middle" fontSize={13} fill="var(--text)" style={{ pointerEvents: "none" }}>
                      {t.term.length > 12 ? t.term.slice(0, 12) + "…" : t.term}
                    </text>
                  )}
                </g>
              );
            })}
          </g>
        </svg>
        <div className="absolute right-2 top-2 flex flex-col gap-1">
          <button aria-label="拡大" onClick={() => setView((v) => ({ ...v, s: Math.min(4, v.s * 1.25) }))} className="tap h-9 w-9 rounded-full surface-2 text-lg">
            ＋
          </button>
          <button aria-label="縮小" onClick={() => setView((v) => ({ ...v, s: Math.max(0.5, v.s / 1.25) }))} className="tap h-9 w-9 rounded-full surface-2 text-lg">
            −
          </button>
          <button aria-label="表示をリセット" onClick={() => setView({ x: 0, y: 0, s: 1 })} className="tap h-9 w-9 rounded-full surface-2 text-xs">
            ⟲
          </button>
        </div>
      </div>
      {sel ? (
        <Card className="mt-3 animate-in">
          <div className="flex items-center gap-2">
            <span className="text-xs text-muted">{CATEGORY_MAP[sel.category].name}</span>
            <StatusBadge status={sel.status} />
          </div>
          <p className="mt-1 text-lg font-bold">{sel.term}</p>
          <p className="text-sm text-muted">{sel.summary}</p>
          <p className="mt-1 text-xs text-muted">定着度 {Math.round((mastery.get(sel.id) ?? 0) * 100)}%・関連 {neighbors.size - 1}語</p>
          <Link href={`/term/${sel.id}`} className="mt-2 inline-block font-semibold text-accent-600 dark:text-accent-300">
            詳しく見る →
          </Link>
        </Card>
      ) : (
        <p className="mt-2 text-sm text-muted">用語の点をタップすると概要を表示します。ドラッグで移動、ボタンで拡大縮小できます。</p>
      )}
    </div>
  );
}
