/* scene.html から抽出した共通ユーティリティと未来都市シーン（W,H はグローバル） */
let HOLO_ALPHA = 0, HOLO_TITLE = 'LEGAS';
/* ---------- 共通ユーティリティ ---------- */
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;
function noise1(x, seed) { // 滑らかな1Dノイズ
  const i = Math.floor(x), f = x - i;
  const h = n => { const v = Math.sin((n + seed * 57.13) * 127.1) * 43758.5453; return v - Math.floor(v); };
  const u = f * f * (3 - 2 * f);
  return lerp(h(i), h(i + 1), u);
}
const MONO = '"JetBrains Mono","DejaVu Sans Mono",monospace';

function vignette(c, k) {
  const g = c.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, W * 0.7);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${k})`);
  c.globalCompositeOperation = 'source-over'; c.fillStyle = g; c.fillRect(0, 0, W, H);
}

/* ======================================================
   Scene B : 未来都市
   ====================================================== */
const BLOCK = 58, ROAD = 24, N = 10; // 街区グリッド（-N..N）
const city = (() => {
  const r = rng(2024), b = [];
  for (let i = -N; i <= N; i++) for (let j = -N; j <= N; j++) {
    const cx = i * (BLOCK + ROAD), cz = j * (BLOCK + ROAD);
    const d = Math.hypot(i, j);
    const hero = (Math.abs(i) <= 2 && Math.abs(j) <= 2 && r() < 0.6) || r() < 0.05;
    // 1街区に1〜4棟
    const split = hero ? 1 : (r() < 0.5 ? 2 : 4);
    const sub = split === 1 ? [[0, 0, 1]] : split === 2 ? [[-0.25, 0, 0.5], [0.25, 0, 0.5]] : [[-0.25, -0.25, 0.5], [0.25, -0.25, 0.5], [-0.25, 0.25, 0.5], [0.25, 0.25, 0.5]];
    for (const [ox, oz, s] of sub) {
      const w = BLOCK * s * (hero ? 0.62 : 0.82), dd = BLOCK * s * (hero ? 0.62 : 0.82);
      let h = hero ? 150 + r() * 170 * Math.max(0.3, 1 - d / 5) : 14 + r() * 60 * Math.max(0.25, 1 - d / 12);
      b.push({ x: cx + ox * BLOCK, z: cz + oz * BLOCK, w, d: dd, h, hero, seed: Math.floor(r() * 1e6), podium: hero });
    }
  }
  return b;
})();
// 道路のライト（車列）
const cars = (() => { const r = rng(77), a = [];
  for (let k = 0; k < 900; k++) {
    const axis = r() < 0.5 ? 'x' : 'z';
    const lane = Math.floor((r() * 2 - 1) * N) * (BLOCK + ROAD) + (BLOCK + ROAD) / 2;
    const dir = r() < 0.5 ? 1 : -1;
    a.push({ axis, lane: lane + dir * 4, dir, p: r(), sp: 0.02 + r() * 0.035, col: dir > 0 ? (r() < 0.8 ? '255,60,110' : '255,180,120') : (r() < 0.7 ? '210,235,255' : '90,220,255') });
  }
  return a; })();
// タワー間のデータリンク
const links = (() => { const r = rng(9), heroes = city.filter(b => b.hero), a = [];
  for (let k = 0; k < 16; k++) { const p = heroes[Math.floor(r() * heroes.length)], q = heroes[Math.floor(r() * heroes.length)]; if (p !== q) a.push({ p, q, ph: r() }); }
  return a; })();
const EXT = (N + 0.5) * (BLOCK + ROAD);

let cam;
function setCam(t) {
  const u = t / 9;
  const yaw = -0.6 + u * 0.38, dist = 900 - u * 150, height = 640 - u * 90;
  const target = [0, 130, 10 - u * 40];
  const pos = [target[0] + Math.sin(yaw) * dist, height, target[2] - Math.cos(yaw) * dist];
  const f = norm(sub3(target, pos)), rgt = norm(cross([0, 1, 0], f)), up = cross(f, rgt);
  cam = { pos, f, rgt, up, focal: 1150 };
}
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = a => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l]; };
function P(x, y, z) {
  const d = sub3([x, y, z], cam.pos), zc = dot(d, cam.f);
  if (zc < 5) return null;
  return [W / 2 + dot(d, cam.rgt) * cam.focal / zc, H / 2 - dot(d, cam.up) * cam.focal / zc, zc];
}
function poly(c, pts) { c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.closePath(); }
function line3(c, a, b) { const p = P(...a), q = P(...b); if (!p || !q) return; c.beginPath(); c.moveTo(p[0], p[1]); c.lineTo(q[0], q[1]); c.stroke(); }

function drawB(c, t) {
  setCam(t);
  c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1; c.filter = 'none';
  // 空・遠景の街明かり
  let g = c.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#050a16'); g.addColorStop(1, '#02040a');
  c.fillStyle = g; c.fillRect(0, 0, W, H);

  // 地面
  const gpts = [[-EXT * 1.6, 0, -EXT * 1.6], [EXT * 1.6, 0, -EXT * 1.6], [EXT * 1.6, 0, EXT * 1.6], [-EXT * 1.6, 0, EXT * 1.6]].map(p => P(...p)).filter(Boolean);
  if (gpts.length === 4) { c.fillStyle = '#060b14'; poly(c, gpts); c.fill(); }
  // 遠景の街明かり（地面上の粒）
  c.save(); c.globalCompositeOperation = 'lighter';
  const rr = rng(31);
  for (let i = 0; i < 2600; i++) {
    const x = (rr() * 2 - 1) * EXT * 1.6, z = (rr() * 2 - 1) * EXT * 1.6;
    if (Math.abs(x) < EXT && Math.abs(z) < EXT) { rr(); continue; }
    const p = P(x, 2, z); const warm = rr() < 0.4; if (!p) continue;
    c.fillStyle = warm ? 'rgba(255,190,120,0.5)' : 'rgba(170,210,255,0.45)';
    c.fillRect(p[0], p[1], 1.6, 1.6);
  }
  c.restore();

  // 道路
  c.save(); c.globalCompositeOperation = 'lighter';
  for (let k = -N; k <= N + 1; k++) {
    const v = k * (BLOCK + ROAD) - (BLOCK + ROAD) / 2;
    c.strokeStyle = 'rgba(60,140,220,0.2)'; c.lineWidth = 1.5;
    line3(c, [v, 0, -EXT * 1.4], [v, 0, EXT * 1.4]); line3(c, [-EXT * 1.4, 0, v], [EXT * 1.4, 0, v]);
  }
  // 大通り（光る帯）
  for (const v of [-(BLOCK + ROAD) * 2.5, (BLOCK + ROAD) * 1.5]) {
    for (const [lw, a] of [[10, 0.08], [3, 0.35]]) {
      c.lineWidth = lw; c.strokeStyle = `rgba(80,200,255,${a})`;
      line3(c, [v, 0.5, -EXT * 1.5], [v, 0.5, EXT * 1.5]); line3(c, [-EXT * 1.5, 0.5, v + (BLOCK + ROAD)], [EXT * 1.5, 0.5, v + (BLOCK + ROAD)]);
    }
  }
  // 車のライトトレイル
  c.lineCap = 'round';
  for (const car of cars) {
    const L = EXT * 2.6;
    const s = (((car.p + t * car.sp * car.dir) % 1) + 1) % 1 * L - L / 2;
    const tail = 45 * car.dir;
    const a = car.axis === 'x' ? [s, 1, car.lane] : [car.lane, 1, s];
    const b = car.axis === 'x' ? [s - tail, 1, car.lane] : [car.lane, 1, s - tail];
    const p = P(...a), q = P(...b); if (!p || !q) continue;
    const gr = c.createLinearGradient(p[0], p[1], q[0], q[1]);
    gr.addColorStop(0, `rgba(${car.col},0.95)`); gr.addColorStop(1, `rgba(${car.col},0)`);
    c.strokeStyle = gr; c.lineWidth = Math.max(1.4, 1500 / p[2]);
    c.beginPath(); c.moveTo(p[0], p[1]); c.lineTo(q[0], q[1]); c.stroke();
  }
  c.restore();

  // ビル（奥から描画）
  const order = city.map(b => ({ b, d: Math.hypot(b.x - cam.pos[0], b.z - cam.pos[2]) })).sort((a, b) => b.d - a.d);
  for (const { b } of order) drawBuilding(c, b, t);

  // データリンク（弧）
  c.save(); c.globalCompositeOperation = 'lighter';
  for (const L of links) {
    const A = [L.p.x, L.p.h, L.p.z], B = [L.q.x, L.q.h, L.q.z];
    const mid = [(A[0] + B[0]) / 2, Math.max(A[1], B[1]) + 90, (A[2] + B[2]) / 2];
    const pts = [];
    for (let i = 0; i <= 30; i++) {
      const u = i / 30, a = (1 - u) * (1 - u), bb = 2 * u * (1 - u), cc = u * u;
      const p = P(A[0] * a + mid[0] * bb + B[0] * cc, A[1] * a + mid[1] * bb + B[1] * cc, A[2] * a + mid[2] * bb + B[2] * cc);
      if (!p) { pts.length = 0; break; } pts.push(p);
    }
    if (!pts.length) continue;
    c.strokeStyle = 'rgba(120,220,255,0.35)'; c.lineWidth = 1.4;
    c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.stroke();
    const k = Math.floor(((t * 0.4 + L.ph) % 1) * 30), p = pts[k];
    const gr = c.createRadialGradient(p[0], p[1], 0, p[0], p[1], 14);
    gr.addColorStop(0, 'rgba(220,250,255,1)'); gr.addColorStop(1, 'rgba(80,200,255,0)');
    c.fillStyle = gr; c.beginPath(); c.arc(p[0], p[1], 14, 0, 7); c.fill();
  }
  c.restore();

  // ホログラムパネル
  drawHolo(c, t);

  // 大気のもや
  c.save();
  g = c.createLinearGradient(0, 0, 0, H * 0.45);
  g.addColorStop(0, 'rgba(10,30,60,0.55)'); g.addColorStop(1, 'rgba(10,30,60,0)');
  c.fillStyle = g; c.fillRect(0, 0, W, H * 0.45);
  c.restore();
  vignette(c, 0.7);
}

function drawBuilding(c, b, t) {
  const fogK = clamp(1.25 - Math.hypot(b.x - cam.pos[0], b.z - cam.pos[2]) / 1500, 0.25, 1);
  const x0 = b.x - b.w / 2, x1 = b.x + b.w / 2, z0 = b.z - b.d / 2, z1 = b.z + b.d / 2;
  const boxes = [];
  if (b.podium) boxes.push({ x0: b.x - BLOCK * 0.48, x1: b.x + BLOCK * 0.48, z0: b.z - BLOCK * 0.48, z1: b.z + BLOCK * 0.48, y0: 0, y1: 22, pod: true });
  boxes.push({ x0, x1, z0, z1, y0: 0, y1: b.h });
  for (const bx of boxes) {
    const faces = [
      { n: [0, 0, -1], c: [[bx.x0, bx.z0], [bx.x1, bx.z0]] },
      { n: [1, 0, 0], c: [[bx.x1, bx.z0], [bx.x1, bx.z1]] },
      { n: [0, 0, 1], c: [[bx.x1, bx.z1], [bx.x0, bx.z1]] },
      { n: [-1, 0, 0], c: [[bx.x0, bx.z1], [bx.x0, bx.z0]] },
    ];
    const vis = [], visF = [];
    for (const f of faces) {
      const mx = (f.c[0][0] + f.c[1][0]) / 2, mz = (f.c[0][1] + f.c[1][1]) / 2;
      if (dot(f.n, sub3(cam.pos, [mx, bx.y1 / 2, mz])) <= 0) continue;
      const q = [P(f.c[0][0], bx.y0, f.c[0][1]), P(f.c[1][0], bx.y0, f.c[1][1]), P(f.c[1][0], bx.y1, f.c[1][1]), P(f.c[0][0], bx.y1, f.c[0][1])];
      if (q.some(p => !p)) continue;
      vis.push(q); visF.push(f);
      const shade = (f.n[0] !== 0 ? 1 : 0.75) * fogK;
      const g = c.createLinearGradient(0, q[0][1], 0, q[3][1]);
      g.addColorStop(0, `rgba(${14 * shade},${30 * shade},${52 * shade},1)`);
      g.addColorStop(1, `rgba(${22 * shade},${44 * shade},${72 * shade},1)`);
      c.fillStyle = g; poly(c, q); c.fill();
      if (!bx.pod) windows(c, q, bx.y1, b, f.n[0] + 2 * f.n[2], shade);
      else { // 屋上緑化のある基壇の発光帯
        c.save(); c.globalCompositeOperation = 'lighter'; c.strokeStyle = 'rgba(90,220,255,0.7)'; c.lineWidth = 2;
        c.beginPath(); c.moveTo(q[3][0], q[3][1]); c.lineTo(q[2][0], q[2][1]); c.stroke(); c.restore();
      }
    }
    // 屋上
    const top = [P(bx.x0, bx.y1, bx.z0), P(bx.x1, bx.y1, bx.z0), P(bx.x1, bx.y1, bx.z1), P(bx.x0, bx.y1, bx.z1)];
    if (top.some(p => !p)) continue;
    c.fillStyle = bx.pod ? `rgba(${13*fogK},${42*fogK},${31*fogK},1)` : `rgba(${12*fogK},${26*fogK},${44*fogK},1)`; poly(c, top); c.fill();
    if (bx.pod) { // 緑のドット
      c.save(); c.globalCompositeOperation = 'lighter'; const r = rng(b.seed + 1);
      for (let i = 0; i < 40; i++) { const u = r(), v = r(); const p = P(lerp(bx.x0, bx.x1, u), bx.y1 + 1, lerp(bx.z0, bx.z1, v)); if (!p) continue;
        if (Math.abs(lerp(bx.x0, bx.x1, u) - b.x) < b.w / 2 + 2 && Math.abs(lerp(bx.z0, bx.z1, v) - b.z) < b.d / 2 + 2) continue;
        c.fillStyle = r() < 0.7 ? 'rgba(60,160,90,0.5)' : 'rgba(255,200,120,0.6)'; c.fillRect(p[0], p[1], 2, 2); }
      c.restore();
    }
    if (b.hero && !bx.pod) { // 発光エッジ
      c.save(); c.globalCompositeOperation = 'lighter';
      const pulse = 0.75 + 0.25 * Math.sin(t * 2 + b.seed);
      for (const [lw, a] of [[7, 0.12], [2, 0.9]]) {
        c.strokeStyle = `rgba(110,230,255,${a * pulse * fogK})`; c.lineWidth = lw;
        poly(c, top); c.stroke();
        for (const q of vis) { c.beginPath(); c.moveTo(q[0][0], q[0][1]); c.lineTo(q[3][0], q[3][1]); c.moveTo(q[1][0], q[1][1]); c.lineTo(q[2][0], q[2][1]); c.stroke(); }
      }
      // 上昇する光のパルス（見える面のみ）
      const yy = ((t * 60 + b.seed % 200) % (bx.y1 + 40));
      if (yy < bx.y1) { c.strokeStyle = 'rgba(160,240,255,0.6)'; c.lineWidth = 2;
        for (const f of visF) { const a = P(f.c[0][0], yy, f.c[0][1]), e = P(f.c[1][0], yy, f.c[1][1]); if (a && e) { c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(e[0], e[1]); c.stroke(); } } }
      c.restore();
    }
  }
}

function windows(c, q, h, b, fid, shade) {
  const r = rng(b.seed + fid * 131 + 7);
  const cols = b.hero ? 8 : Math.max(2, Math.round(b.w / 9)), rows = Math.max(2, Math.floor(h / 7));
  const bl = (u, v) => { // 双一次補間
    const ax = lerp(q[0][0], q[1][0], u), ay = lerp(q[0][1], q[1][1], u), bx = lerp(q[3][0], q[2][0], u), by = lerp(q[3][1], q[2][1], u);
    return [lerp(ax, bx, v), lerp(ay, by, v)];
  };
  const sz = Math.max(1, Math.abs(q[1][0] - q[0][0]) / cols * 0.35);
  c.save(); c.globalCompositeOperation = 'lighter';
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const v = r(); if (v > (b.hero ? 0.55 : 0.4)) continue;
    const p = bl((i + 0.5) / cols, (j + 0.5) / rows);
    c.fillStyle = v < 0.08 ? 'rgba(255,200,130,0.75)' : `rgba(170,215,255,${(0.25 + v) * shade})`;
    c.fillRect(p[0], p[1], sz, Math.max(1, sz * 0.8));
  }
  // 縦のライン（カーテンウォール）
  if (b.hero) {
    c.strokeStyle = 'rgba(90,180,255,0.18)'; c.lineWidth = 1;
    for (let i = 1; i < 4; i++) { const a = bl(i / 4, 0), bb = bl(i / 4, 1); c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(bb[0], bb[1]); c.stroke(); }
  }
  c.restore();
}

// ホログラムパネル：3D空間の板に2D描画をアフィン変換で貼る
const holoCanvas = mk(); holoCanvas.width = 1000; holoCanvas.height = 560;
const hc = holoCanvas.getContext('2d');
function drawHoloTexture(t) {
  const w = 1000, h = 560; hc.clearRect(0, 0, w, h);
  hc.fillStyle = 'rgba(40,120,200,0.18)'; hc.fillRect(0, 0, w, h);
  hc.strokeStyle = 'rgba(140,230,255,0.9)'; hc.lineWidth = 4; hc.strokeRect(6, 6, w - 12, h - 12);
  hc.lineWidth = 1.5; hc.strokeStyle = 'rgba(140,230,255,0.5)'; hc.strokeRect(20, 20, w - 40, h - 40);
  // 左：テキスト行
  hc.fillStyle = 'rgba(170,230,255,0.75)'; hc.font = `bold 30px ${MONO}`; hc.fillText(HOLO_TITLE, 46, 70);
  for (let i = 0; i < 10; i++) { const r = rng(i * 13 + Math.floor(t * 3) * (i === 3 ? 1 : 0)); hc.fillStyle = 'rgba(150,220,255,0.45)'; hc.fillRect(46, 100 + i * 20, 160 + r() * 140, 6); }
  hc.font = `22px ${MONO}`; hc.fillStyle = 'rgba(160,230,255,0.85)';
  const rev = (128.4 + t * 3.7).toFixed(1), prf = (18.2 + Math.sin(t) * 0.8).toFixed(2);
  hc.fillText(`売上高  ¥${rev}億`, 46, 340); hc.fillText(`営業利益 ${prf}%`, 46, 372);
  for (let i = 0; i < 5; i++) { hc.fillStyle = 'rgba(150,220,255,0.4)'; hc.fillRect(46, 400 + i * 22, 300 - i * 30, 8); }
  // 中央：円形ゲージ
  const gx = 470, gy = 200;
  hc.lineWidth = 6; hc.strokeStyle = 'rgba(140,230,255,0.85)';
  hc.beginPath(); hc.arc(gx, gy, 95, -1.57, -1.57 + 6.28 * (0.62 + 0.1 * Math.sin(t))); hc.stroke();
  hc.lineWidth = 2; hc.strokeStyle = 'rgba(140,230,255,0.4)';
  hc.beginPath(); hc.arc(gx, gy, 115, t, t + 4.5); hc.stroke(); hc.beginPath(); hc.arc(gx, gy, 70, -t * 1.4, -t * 1.4 + 3); hc.stroke();
  for (let i = 0; i < 36; i++) { const a = i / 36 * 6.28; hc.beginPath(); hc.moveTo(gx + Math.cos(a) * 125, gy + Math.sin(a) * 125); hc.lineTo(gx + Math.cos(a) * 133, gy + Math.sin(a) * 133); hc.stroke(); }
  hc.font = `bold 40px ${MONO}`; hc.textAlign = 'center'; hc.fillStyle = 'rgba(200,245,255,0.95)';
  hc.fillText(Math.round(62 + 10 * Math.sin(t)) + '%', gx, gy + 14); hc.textAlign = 'left';
  hc.beginPath(); hc.arc(gx, 440, 50, 0, 7); hc.stroke(); hc.beginPath(); hc.arc(gx, 440, 30, t * 2, t * 2 + 4); hc.stroke();
  // 右：チャート群
  const chart = (x, y, cw, ch, seed, type) => {
    hc.strokeStyle = 'rgba(140,230,255,0.35)'; hc.lineWidth = 1; hc.strokeRect(x, y, cw, ch);
    if (type === 'bar') {
      for (let i = 0; i < 26; i++) { const v = noise1(i * 0.5 + t * 1.2, seed) * 0.9 + 0.1; hc.fillStyle = 'rgba(150,230,255,0.8)'; hc.fillRect(x + 6 + i * (cw - 12) / 26, y + ch - v * (ch - 10), (cw - 12) / 26 - 3, v * (ch - 10)); }
    } else {
      hc.beginPath(); for (let i = 0; i <= 60; i++) { const xx = x + i * cw / 60, yy = y + ch - (noise1(i * 0.25 + t, seed) * 0.7 + 0.15) * ch; i ? hc.lineTo(xx, yy) : hc.moveTo(xx, yy); }
      hc.lineTo(x + cw, y + ch); hc.lineTo(x, y + ch); hc.closePath();
      const g = hc.createLinearGradient(0, y, 0, y + ch); g.addColorStop(0, 'rgba(150,230,255,0.7)'); g.addColorStop(1, 'rgba(150,230,255,0.05)');
      hc.fillStyle = g; hc.fill(); hc.strokeStyle = 'rgba(200,245,255,0.9)'; hc.lineWidth = 2; hc.stroke();
    }
  };
  chart(640, 50, 300, 140, 4, 'area'); chart(640, 215, 300, 120, 8, 'bar'); chart(640, 360, 300, 140, 12, 'area');
  // 走査線
  hc.fillStyle = 'rgba(160,230,255,0.05)'; for (let y = 0; y < h; y += 4) hc.fillRect(0, y, w, 1);
  const sy = (t * 160) % (h + 80) - 40; const g = hc.createLinearGradient(0, sy - 40, 0, sy + 40);
  g.addColorStop(0, 'rgba(160,240,255,0)'); g.addColorStop(0.5, 'rgba(160,240,255,0.18)'); g.addColorStop(1, 'rgba(160,240,255,0)');
  hc.fillStyle = g; hc.fillRect(0, sy - 40, w, 80);
}
function drawHolo(c, t) {
  drawHoloTexture(t);
  const cx = -10, cz = 30, hw = 230, hh = 130, y0 = 440 + Math.sin(t * 0.8) * 6, tilt = 0.12;
  // 板の向き：カメラ方向に少し向ける
  const ang = -0.35;
  const ux = Math.cos(ang), uz = Math.sin(ang);
  const corner = (sx, sy) => P(cx + ux * sx * hw - uz * sy * hh * tilt, y0 + sy * hh, cz + uz * sx * hw + ux * sy * hh * tilt);
  const tl = corner(-1, 1), tr = corner(1, 1), bl = corner(-1, -1);
  if (!tl || !tr || !bl) return;
  const appear = HOLO_ALPHA;
  c.save(); c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.95 * appear;
  c.setTransform((tr[0] - tl[0]) / 1000, (tr[1] - tl[1]) / 1000, (bl[0] - tl[0]) / 560, (bl[1] - tl[1]) / 560, tl[0], tl[1]);
  c.drawImage(holoCanvas, 0, 0);
  c.setTransform(1, 0, 0, 1, 0, 0);
  // 支柱となる光の線
  c.strokeStyle = 'rgba(120,220,255,0.35)'; c.lineWidth = 1.5;
  line3(c, [cx - ux * hw * 0.6, y0 - hh, cz - uz * hw * 0.6], [cx - ux * hw * 0.6, 260, cz - uz * hw * 0.6]);
  line3(c, [cx + ux * hw * 0.5, y0 - hh, cz + uz * hw * 0.5], [cx + ux * hw * 0.5, 280, cz + uz * hw * 0.5]);
  c.restore();
}

