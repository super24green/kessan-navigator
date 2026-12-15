import { seededRandom } from "../text";

export interface GraphNode {
  id: string;
  group: string;
  x: number;
  y: number;
}
export interface GraphEdge {
  source: string;
  target: string;
}

/**
 * 簡易な力学モデル（Fruchterman-Reingold）でノード配置を計算する。
 * 決定的（同じ入力なら同じ配置）。同じグループは中心付近に引き寄せて分野ごとにまとまるようにする。
 */
export function forceLayout(ids: { id: string; group: string }[], edges: GraphEdge[], opts: { width: number; height: number; iterations?: number; seed?: string }): GraphNode[] {
  const { width, height } = opts;
  const rand = seededRandom(opts.seed ?? "layout");
  const groups = [...new Set(ids.map((n) => n.group))];
  const centers = new Map(groups.map((g, i) => {
    const a = (i / groups.length) * Math.PI * 2;
    return [g, { x: width / 2 + Math.cos(a) * width * 0.3, y: height / 2 + Math.sin(a) * height * 0.3 }];
  }));
  const nodes = ids.map((n) => {
    const c = centers.get(n.group)!;
    return { ...n, x: c.x + (rand() - 0.5) * 80, y: c.y + (rand() - 0.5) * 80 };
  });
  const idx = new Map(nodes.map((n, i) => [n.id, i]));
  const links = edges.map((e) => [idx.get(e.source), idx.get(e.target)]).filter((p): p is [number, number] => p[0] !== undefined && p[1] !== undefined);
  const k = Math.sqrt((width * height) / Math.max(1, nodes.length)) * 0.75;
  const iterations = opts.iterations ?? 250;
  let temp = width / 8;
  const dx = new Float64Array(nodes.length);
  const dy = new Float64Array(nodes.length);
  for (let it = 0; it < iterations; it++) {
    dx.fill(0);
    dy.fill(0);
    for (let i = 0; i < nodes.length; i++) {
      for (let j = i + 1; j < nodes.length; j++) {
        let x = nodes[i].x - nodes[j].x;
        let y = nodes[i].y - nodes[j].y;
        let d2 = x * x + y * y;
        if (d2 < 0.01) {
          x = rand() - 0.5;
          y = rand() - 0.5;
          d2 = 0.01;
        }
        const d = Math.sqrt(d2);
        const f = (k * k) / d;
        dx[i] += (x / d) * f;
        dy[i] += (y / d) * f;
        dx[j] -= (x / d) * f;
        dy[j] -= (y / d) * f;
      }
    }
    for (const [a, b] of links) {
      const x = nodes[a].x - nodes[b].x;
      const y = nodes[a].y - nodes[b].y;
      const d = Math.max(0.01, Math.sqrt(x * x + y * y));
      const f = (d * d) / k;
      dx[a] -= (x / d) * f;
      dy[a] -= (y / d) * f;
      dx[b] += (x / d) * f;
      dy[b] += (y / d) * f;
    }
    for (let i = 0; i < nodes.length; i++) {
      // 分野の中心へ引き寄せる（ばねの力：距離²/k）。端に張り付かないよう枠での切り詰めはしない
      const c = centers.get(nodes[i].group)!;
      const gx = c.x - nodes[i].x;
      const gy = c.y - nodes[i].y;
      const gd = Math.sqrt(gx * gx + gy * gy);
      dx[i] += (gx * gd) / k * 0.6;
      dy[i] += (gy * gd) / k * 0.6;
      const d = Math.max(0.01, Math.sqrt(dx[i] * dx[i] + dy[i] * dy[i]));
      nodes[i].x += (dx[i] / d) * Math.min(d, temp);
      nodes[i].y += (dy[i] / d) * Math.min(d, temp);
    }
    temp = Math.max(1, temp * 0.97);
  }
  // 全体を表示領域に収まるよう縮尺（縦横比は保つ）
  const pad = 30;
  const xs = nodes.map((n) => n.x);
  const ys = nodes.map((n) => n.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const scale = Math.min((width - pad * 2) / Math.max(1, maxX - minX), (height - pad * 2) / Math.max(1, maxY - minY));
  const offX = (width - (maxX - minX) * scale) / 2;
  const offY = (height - (maxY - minY) * scale) / 2;
  for (const n of nodes) {
    n.x = offX + (n.x - minX) * scale;
    n.y = offY + (n.y - minY) * scale;
  }
  return nodes;
}
