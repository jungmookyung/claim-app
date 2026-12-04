/* 첨부 서류 정리 — 서류 모서리 찾기 → 반듯하게 펴기 → 흑백 선명하게 (모두 폰 화면 안에서 처리)
   window.DocFix.auto(img) → {quad, conf, kind, angle}
     kind 'edge'   = 서류 테두리를 찾아 반듯하게 폄
          'deskew' = 테두리가 안 보임(서류가 화면에 꽉 참) → 글줄 기울기만 바로잡음 (angle 도)
          'full'   = 사진 그대로
   window.DocFix.render(img, quad, {bw:true, maxSide:1800}) → canvas
   window.DocFix.editor(img, quad, opts) → Promise<{quad, bw} | null>   (모서리 맞추기 화면) */
(function () {
  'use strict';

  // ---------- 모서리 자동 찾기
  // 1) 사진을 긴 변 512px로 줄이고, 글씨·표 선을 지운 밝기 지도(닫힘 연산)와 색 지도를 만든다
  // 2) 테두리 후보 직선을 찾고(허프 변환), 직선 4개로 만들 수 있는 사각형마다
  //    변을 따라 테두리가 실제로 이어지는지 · 안팎 밝기·색이 갈리는지 · 크기를 점수로 매긴다
  // 3) 사진 끝에 잘린 서류는 사진 가장자리를 한 변으로 쓴다
  // 4) 믿을 만한 사각형이 없으면(서류가 화면에 꽉 참) 글줄 기울기만 바로잡는다
  const WORK = 512, D2R = Math.PI / 180, ACCEPT = 0.3;
  const CFG = { minArea: 0.04, minSide: 0.07, sep: 0.08, densGate: 0.02, minV: 0.05, quota: 8 }; // 합성 사진 200장으로 맞춘 값

  function filt(src, w, h, r, mx) { // 정사각형 최대/최소 필터 (가로→세로)
    const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
    for (let y = 0; y < h; y++) { const o = y * w;
      for (let x = 0; x < w; x++) { const a = x > r ? x - r : 0, b = x + r < w ? x + r : w - 1; let m = src[o + a];
        if (mx) { for (let k = a + 1; k <= b; k++) if (src[o + k] > m) m = src[o + k]; }
        else { for (let k = a + 1; k <= b; k++) if (src[o + k] < m) m = src[o + k]; }
        tmp[o + x] = m; } }
    for (let y = 0; y < h; y++) { const a = y > r ? y - r : 0, b = y + r < h ? y + r : h - 1;
      for (let x = 0; x < w; x++) { let m = tmp[a * w + x];
        if (mx) { for (let k = a + 1; k <= b; k++) { const v = tmp[k * w + x]; if (v > m) m = v; } }
        else { for (let k = a + 1; k <= b; k++) { const v = tmp[k * w + x]; if (v < m) m = v; } }
        out[y * w + x] = m; } }
    return out;
  }
  function blur(src, w, h, r) { // 상자 흐림 (누적합)
    const tmp = new Float32Array(w * h), out = new Float32Array(w * h), P = new Float64Array(Math.max(w, h) + 1);
    for (let y = 0; y < h; y++) { const o = y * w; P[0] = 0; for (let x = 0; x < w; x++) P[x + 1] = P[x] + src[o + x];
      for (let x = 0; x < w; x++) { const a = x > r ? x - r : 0, b = x + r < w ? x + r : w - 1; tmp[o + x] = (P[b + 1] - P[a]) / (b - a + 1); } }
    for (let x = 0; x < w; x++) { P[0] = 0; for (let y = 0; y < h; y++) P[y + 1] = P[y] + tmp[y * w + x];
      for (let y = 0; y < h; y++) { const a = y > r ? y - r : 0, b = y + r < h ? y + r : h - 1; out[y * w + x] = (P[b + 1] - P[a]) / (b - a + 1); } }
    return out;
  }

  function prep(img) {
    const W0 = img.naturalWidth || img.width, H0 = img.naturalHeight || img.height;
    const s = Math.min(1, WORK / Math.max(W0, H0)), w = Math.max(24, Math.round(W0 * s)), h = Math.max(24, Math.round(H0 * s));
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const cx = cv.getContext('2d', { willReadFrequently: true });
    cx.imageSmoothingEnabled = true; cx.imageSmoothingQuality = 'high'; cx.drawImage(img, 0, 0, w, h);
    const d = cx.getImageData(0, 0, w, h).data, n = w * h;
    const L = new Float32Array(n), Ca = new Float32Array(n), Cb = new Float32Array(n);
    for (let i = 0, j = 0; i < n; i++, j += 4) { const r = d[j], g = d[j + 1], b = d[j + 2];
      L[i] = 0.299 * r + 0.587 * g + 0.114 * b; Ca[i] = r - g; Cb[i] = (r + g) / 2 - b; }
    const rc = Math.max(3, Math.round(Math.max(w, h) / 105));
    const Lc = blur(filt(filt(L, w, h, rc, true), w, h, rc, false), w, h, 1); // 글씨·표 선 지우기
    const BH = new Float32Array(n), TX = []; // 글씨·선 자리 (블랙햇)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, v = Lc[i] - L[i]; BH[i] = v; if (v > 35 && x > 1 && y > 1 && x < w - 2 && y < h - 2) TX.push(x, y); }
    return { W0, H0, s, w, h, L, Lc, BH, TX, A: blur(Ca, w, h, 2), B: blur(Cb, w, h, 2) };
  }

  const EMIN = 14; // 테두리로 볼 최소 경사 (밝기 차 약 5)
  function edgeMap(F) {
    const { w, h, Lc, A, B } = F, n = w * h, M = new Float32Array(n), GX = new Float32Array(n), GY = new Float32Array(n);
    const CH = [Lc, A, B], K = [1, 0.8, 0.8];
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x; let bm = -1, bx = 0, by = 0;
      for (let c = 0; c < 3; c++) { const S = CH[c], k = K[c];
        const gx = k * (S[i - w + 1] + 2 * S[i + 1] + S[i + w + 1] - S[i - w - 1] - 2 * S[i - 1] - S[i + w - 1]);
        const gy = k * (S[i + w - 1] + 2 * S[i + w] + S[i + w + 1] - S[i - w - 1] - 2 * S[i - w] - S[i - w + 1]);
        const m = gx * gx + gy * gy; if (m > bm) { bm = m; bx = gx; by = gy; } }
      M[i] = Math.sqrt(bm); GX[i] = bx; GY[i] = by;
    }
    const E = new Float32Array(n), T = new Float32Array(n);
    for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
      const i = y * w + x, m = M[i]; if (m < EMIN) continue;
      const gx = GX[i], gy = GY[i], ax = Math.abs(gx), ay = Math.abs(gy);
      const o = ay <= ax * 0.4142 ? 1 : ax <= ay * 0.4142 ? w : gx * gy > 0 ? w + 1 : w - 1;
      if (m >= M[i - o] && m > M[i + o]) { E[i] = m; let t = Math.atan2(gy, gx); if (t < 0) t += Math.PI; if (t >= Math.PI) t -= Math.PI; T[i] = t; }
    }
    return { E, T };
  }

  function houghLines(F, G) {
    const { w, h } = F, { E, T } = G, NT = 180, D = Math.ceil(Math.hypot(w, h)), NR = 2 * D + 1;
    const acc = new Float32Array(NT * NR), cs = new Float32Array(NT), sn = new Float32Array(NT);
    for (let t = 0; t < NT; t++) { cs[t] = Math.cos(t * Math.PI / NT); sn[t] = Math.sin(t * Math.PI / NT); }
    const WT = [0.5, 0.8, 1, 0.8, 0.5];
    for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
      const i = y * w + x; if (!E[i]) continue;
      const wt = Math.min(1, E[i] / 60), t0 = Math.round(T[i] * NT / Math.PI);
      for (let dt = -2; dt <= 2; dt++) { let t = t0 + dt; if (t < 0) t += NT; else if (t >= NT) t -= NT;
        acc[t * NR + Math.round(x * cs[t] + y * sn[t]) + D] += wt * WT[dt + 2]; }
    }
    const minV = CFG.minV * Math.min(w, h), cand = [];
    const val = (t, r) => { if (t < 0) { t += NT; r = NR - 1 - r; } else if (t >= NT) { t -= NT; r = NR - 1 - r; }
      if (r < 1 || r >= NR - 1) return 0; const o = t * NR + r; return acc[o - 1] + acc[o] + acc[o + 1]; };
    for (let t = 0; t < NT; t++) for (let r = 1; r < NR - 1; r++) {
      if (acc[t * NR + r] < minV / 3) continue; const v = val(t, r); if (v < minV) continue;
      let mx = true;
      for (let dt = -2; dt <= 2 && mx; dt++) for (let dr = -3; dr <= 3; dr++) { if (!dt && !dr) continue; const u = val(t + dt, r + dr); if (u > v || (u === v && (dt < 0 || (!dt && dr < 0)))) { mx = false; break; } }
      if (mx) cand.push([v, t, r - D]);
    }
    cand.sort((a, b) => b[0] - a[0]);
    const lines = [];
    for (const [v, t, r] of cand) {
      const a = t * Math.PI / NT;
      if (lines.some(l => { let da = Math.abs(l.a - a), rr = r; if (da > Math.PI / 2) { da = Math.PI - da; rr = -r; } return da < 5 * D2R && Math.abs(l.r - rr) < 9; })) continue;
      if (lines.filter(l => lineDiff(l.a, a) < 6 * D2R).length >= CFG.quota) continue;   // 무늬(줄무늬·바둑판) 선이 자리를 다 차지하지 않게
      lines.push({ a, r, nx: Math.cos(a), ny: Math.sin(a), v, frame: false }); if (lines.length >= 36) break;
    }
    return lines;
  }

  function meet(l1, l2) { const det = l1.nx * l2.ny - l1.ny * l2.nx; if (Math.abs(det) < 1e-6) return null;
    return [(l1.r * l2.ny - l1.ny * l2.r) / det, (l1.nx * l2.r - l1.r * l2.nx) / det]; }
  const lineDiff = (a, b) => { let d = Math.abs(a - b) % Math.PI; return d > Math.PI / 2 ? Math.PI - d : d; };
  function polyArea(q) { let a = 0; for (let i = 0; i < q.length; i++) { const [x1, y1] = q[i], [x2, y2] = q[(i + 1) % q.length]; a += x1 * y2 - x2 * y1; } return a / 2; }
  function clipArea(q, w, h) { // 사각형을 사진 틀로 자른 넓이
    let P = q.map(p => p.slice());
    const cut = (inside, inter) => { const out = []; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], ia = inside(a), ib = inside(b);
      if (ia) out.push(a); if (ia !== ib) out.push(inter(a, b)); } P = out; };
    const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    cut(p => p[0] >= 0, (a, b) => lerp(a, b, (0 - a[0]) / (b[0] - a[0]))); if (P.length < 3) return 0;
    cut(p => p[0] <= w, (a, b) => lerp(a, b, (w - a[0]) / (b[0] - a[0]))); if (P.length < 3) return 0;
    cut(p => p[1] >= 0, (a, b) => lerp(a, b, (0 - a[1]) / (b[1] - a[1]))); if (P.length < 3) return 0;
    cut(p => p[1] <= h, (a, b) => lerp(a, b, (h - a[1]) / (b[1] - a[1]))); if (P.length < 3) return 0;
    return Math.abs(polyArea(P));
  }

  // 변 하나 평가: 테두리가 이어진 비율(sup) · 안팎 밝기·색 차이(con) · 사진 안에 보이는 비율(vis)
  function sideEval(F, G, p, q, c, fine) {
    const { w, h, Lc, A, B, BH } = F, { E, T } = G;
    const dx = q[0] - p[0], dy = q[1] - p[1], len = Math.hypot(dx, dy), ux = dx / len, uy = dy / len;
    let nx = -uy, ny = ux; if ((c[0] - (p[0] + q[0]) / 2) * nx + (c[1] - (p[1] + q[1]) / 2) * ny < 0) { nx = -nx; ny = -ny; }
    let sa = Math.atan2(ny, nx); if (sa < 0) sa += Math.PI;
    const step = fine ? 1.5 : 5, offs = fine ? [0, -1, 1, -2, 2] : [0, -1, 1];
    let cnt = 0, tot = 0, sup = 0, dL = 0, dA = 0, dB = 0, cc = 0, txn = 0, iL = 0, iA = 0, iB = 0; const outs = [];
    for (let t = step / 2; t < len; t += step) {
      tot++; const x = p[0] + ux * t, y = p[1] + uy * t;
      if (x < 3 || y < 3 || x > w - 4 || y > h - 4) continue; cnt++;
      for (const o of offs) { const xi = Math.round(x + nx * o), yi = Math.round(y + ny * o), i = yi * w + xi;
        if (E[i] && Math.abs(Math.sin(T[i] - sa)) < 0.3) { sup++; break; } }
      const xi = Math.round(x + nx * 5), yi = Math.round(y + ny * 5), xo = Math.round(x - nx * 5), yo = Math.round(y - ny * 5);
      if (xi >= 0 && yi >= 0 && xi < w && yi < h && xo >= 0 && yo >= 0 && xo < w && yo < h) {
        const a = yi * w + xi, b = yo * w + xo; dL += Lc[a] - Lc[b]; dA += A[a] - A[b]; dB += B[a] - B[b]; cc++; iL += Lc[a]; iA += A[a]; iB += B[a]; }
      let any = false;                                     // 바깥 띠(8~28px): 종이색 위 글씨가 있으면 서류 안쪽 선
      for (let o = 8; o <= 28; o += 2) { const xx = Math.round(x - nx * o), yy = Math.round(y - ny * o);
        if (xx >= 0 && yy >= 0 && xx < w && yy < h) { const k = yy * w + xx; any = true; if (BH[k] > 35) outs.push(txn, k); } }
      if (any) txn++;
    }
    return { sup: cnt ? sup / cnt : 0, con: cc ? Math.max(Math.abs(dL), 0.8 * Math.abs(dA), 0.8 * Math.abs(dB)) / cc : 0, vis: tot ? cnt / tot : 0,
      outs, txn, inL: cc ? iL / cc : 0, inA: cc ? iA / cc : 0, inB: cc ? iB / cc : 0, cc };
  }

  function quadScore(F, G, Q, lines, fine) {
    const c = [(Q[0][0] + Q[1][0] + Q[2][0] + Q[3][0]) / 4, (Q[0][1] + Q[1][1] + Q[2][1] + Q[3][1]) / 4];
    const qs = [], ev = [];
    let pL = 0, pA = 0, pB = 0, pn = 0;
    for (let i = 0; i < 4; i++) {
      if (lines[i].frame) { ev.push(null); continue; }
      const e = sideEval(F, G, Q[i], Q[(i + 1) % 4], c, fine); ev.push(e);
      if (e.cc) { pL += e.inL * e.cc; pA += e.inA * e.cc; pB += e.inB * e.cc; pn += e.cc; }
    }
    if (pn) { pL /= pn; pA /= pn; pB /= pn; }
    for (let i = 0; i < 4; i++) {
      const e = ev[i]; let q;
      if (!e) q = 0.5 * framePaper(F, Q[i], Q[(i + 1) % 4], c, pL, pA, pB);   // 사진 끝에 잘린 변: 그 자리가 종이와 같은 색일 때만
      else {
        let tx = 0, last = -1; const O = e.outs;
        for (let j = 0; j < O.length; j += 2) { const k = O[j + 1]; if (O[j] !== last && Math.abs(F.Lc[k] - pL) < 25 && Math.abs(F.A[k] - pA) < 12 && Math.abs(F.B[k] - pB) < 12) { tx++; last = O[j]; } }
        e.txt = e.txn ? tx / e.txn : 0;
        q = e.sup * (0.5 + 0.5 * e.vis) * (0.35 + 0.65 * Math.min(1, e.con / 18)) * Math.max(0, 1 - 3 * e.txt);
      }
      qs.push(q);
    }
    const mean = (qs[0] + qs[1] + qs[2] + qs[3]) / 4, min = Math.min(...qs);
    const af = clipArea(Q, F.w, F.h) / (F.w * F.h);
    return (0.5 * mean + 0.5 * min) * (0.6 + 0.4 * Math.min(1, af / 0.45));
  }
  function textIn(F, Q) { // 사진 속 글씨 중 사각형 안에 든 비율
    const T = F.TX, n = T.length / 2; if (n < 200) return 1;
    let sg = polyArea(Q) > 0 ? 1 : -1, k = 0;
    for (let j = 0; j < T.length; j += 2) { const x = T[j], y = T[j + 1]; let ok = true;
      for (let i = 0; i < 4 && ok; i++) { const a = Q[i], b = Q[(i + 1) % 4]; if (sg * ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) < 0) ok = false; }
      if (ok) k++; }
    return k / n;
  }
  function framePaper(F, p, q, c, pL, pA, pB) { // 사진 틀 변을 따라(4px 안쪽) 종이 색인 비율
    const { w, h, Lc, A, B } = F, dx = q[0] - p[0], dy = q[1] - p[1], len = Math.hypot(dx, dy); if (len < 1) return 0;
    let nx = -dy / len, ny = dx / len; if ((c[0] - (p[0] + q[0]) / 2) * nx + (c[1] - (p[1] + q[1]) / 2) * ny < 0) { nx = -nx; ny = -ny; }
    let n = 0, ok = 0;
    for (let t = 2; t < len; t += 4) { const x = Math.round(p[0] + dx / len * t + nx * 4), y = Math.round(p[1] + dy / len * t + ny * 4);
      if (x < 0 || y < 0 || x >= w || y >= h) continue; n++; const i = y * w + x;
      if (Math.abs(Lc[i] - pL) < 28 && Math.abs(A[i] - pA) < 14 && Math.abs(B[i] - pB) < 14) ok++; }
    return n ? ok / n : 0;
  }

  function findQuad(F, G) {
    const { w, h } = F, md = Math.min(w, h), lines = houghLines(F, G);
    const fr = [{ a: 0, r: 0 }, { a: 0, r: w - 1 }, { a: Math.PI / 2, r: 0 }, { a: Math.PI / 2, r: h - 1 }]
      .map(l => ({ ...l, nx: Math.cos(l.a), ny: Math.sin(l.a), frame: true }));
    const all = lines.concat(fr), pairs = [];
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
      const p = all[i], q = all[j]; if (p.frame && q.frame && p.a !== q.a) continue;
      if (lineDiff(p.a, q.a) > (p.frame || q.frame ? 45 : 30) * D2R) continue;
      const rq = Math.abs(p.a - q.a) > Math.PI / 2 ? -q.r : q.r; if (Math.abs(p.r - rq) < CFG.sep * md) continue;
      pairs.push([i, j]);
    }
    const mean = (P) => { const a = all[P[0]].a; let b = all[P[1]].a; if (Math.abs(a - b) > Math.PI / 2) b += b < a ? Math.PI : -Math.PI; return (a + b) / 2; };
    const cands = [];
    for (let u = 0; u < pairs.length; u++) for (let v = u + 1; v < pairs.length; v++) {
      const P = pairs[u], R = pairs[v]; if (P[0] === R[0] || P[0] === R[1] || P[1] === R[0] || P[1] === R[1]) continue;
      if (lineDiff(mean(P), mean(R)) < 50 * D2R) continue;
      const L4 = [all[P[0]], all[R[0]], all[P[1]], all[R[1]]];          // 변 순서 i → k → j → l, 꼭짓점 k = 변 k-1과 변 k의 교점
      const nf = L4.filter(l => l.frame).length; if (nf > 2) continue;
      const Q = []; let bad = false;
      for (let k = 0; k < 4 && !bad; k++) { const m = meet(L4[(k + 3) % 4], L4[k]); if (!m || m[0] < -0.4 * w || m[0] > 1.4 * w || m[1] < -0.4 * h || m[1] > 1.4 * h) bad = true; else Q.push(m); }
      if (bad) continue;
      // 볼록 · 각도 35~145° · 변 길이
      let sg = 0;
      for (let k = 0; k < 4 && !bad; k++) { const a = Q[k], b = Q[(k + 1) % 4], c = Q[(k + 2) % 4];
        const v1x = b[0] - a[0], v1y = b[1] - a[1], v2x = c[0] - b[0], v2y = c[1] - b[1], l1 = Math.hypot(v1x, v1y), l2 = Math.hypot(v2x, v2y);
        if (l1 < CFG.minSide * md) { bad = true; break; }
        const cr = (v1x * v2y - v1y * v2x) / (l1 * l2), dt = -(v1x * v2x + v1y * v2y) / (l1 * l2);
        if (Math.abs(dt) > 0.82 || !cr) { bad = true; break; } const s = Math.sign(cr); if (sg && s !== sg) bad = true; sg = s; }
      if (bad) continue;
      const ar = Math.abs(polyArea(Q)); if (ar < CFG.minArea * w * h) continue;
      cands.push({ Q: Q.map(p => p.slice()), L: L4, s: 0 });
    }
    if (!cands.length) return null;
    for (const c of cands) c.s = quadScore(F, G, c.Q, c.L, false);
    cands.sort((a, b) => b.s - a.s);
    const top = cands.slice(0, 30), nT = F.TX.length / 2;
    for (const c of top) { c.s = quadScore(F, G, c.Q, c.L, true);
      if (nT >= 200) { const R = textIn(F, c.Q), af = Math.min(0.98, clipArea(c.Q, w, h) / (w * h)), rho = (R / af) / ((1 - R) / (1 - af) + 1e-3); // 안쪽 글씨 밀도 ÷ 바깥 밀도
        const dIn = R * nT / (af * w * h);                                  // 안쪽 글씨 밀도 (글씨 점 / 넓이)
        if (rho < 0.3 && dIn < CFG.densGate) c.s *= Math.sqrt(Math.max(0, rho) / 0.3); } }
    top.sort((a, b) => b.s - a.s);
    return top[0];
  }

  // 고른 변마다 근처 테두리 점에 직선을 다시 맞춰 모서리를 다듬는다
  function refine(F, G, best) {
    const { w, h } = F, { E, T } = G, Q = best.Q, L = best.L.map(l => ({ ...l }));
    const c = [(Q[0][0] + Q[1][0] + Q[2][0] + Q[3][0]) / 4, (Q[0][1] + Q[1][1] + Q[2][1] + Q[3][1]) / 4];
    for (let k = 0; k < 4; k++) {
      if (L[k].frame) continue;
      const p = Q[k], q = Q[(k + 1) % 4], dx = q[0] - p[0], dy = q[1] - p[1], len = Math.hypot(dx, dy), ux = dx / len, uy = dy / len, nx = -uy, ny = ux;
      let sa = Math.atan2(ny, nx); if (sa < 0) sa += Math.PI;
      const seen = new Set(); let sw = 0, mx = 0, my = 0; const pts = [];
      for (let t = len * 0.06; t < len * 0.94; t += 1) for (let o = -3; o <= 3; o++) {
        const xi = Math.round(p[0] + ux * t + nx * o), yi = Math.round(p[1] + uy * t + ny * o);
        if (xi < 2 || yi < 2 || xi >= w - 2 || yi >= h - 2) continue; const i = yi * w + xi;
        if (seen.has(i) || !E[i] || Math.abs(Math.sin(T[i] - sa)) > 0.3) continue; seen.add(i);
        const wt = Math.min(E[i], 80); pts.push([xi, yi, wt]); sw += wt; mx += xi * wt; my += yi * wt; }
      if (pts.length < len * 0.35) continue;
      mx /= sw; my /= sw; let sxx = 0, syy = 0, sxy = 0;
      for (const [x, y, wt] of pts) { sxx += wt * (x - mx) ** 2; syy += wt * (y - my) ** 2; sxy += wt * (x - mx) * (y - my); }
      const th = 0.5 * Math.atan2(2 * sxy, sxx - syy), dxl = Math.cos(th), dyl = Math.sin(th); // 직선 방향
      let a = Math.atan2(dxl, -dyl); if (a < 0) a += Math.PI; if (a >= Math.PI) a -= Math.PI;
      if (lineDiff(a, L[k].a) > 4 * D2R) continue;
      L[k] = { a, nx: Math.cos(a), ny: Math.sin(a), r: Math.cos(a) * mx + Math.sin(a) * my, frame: false };
    }
    const R = []; for (let k = 0; k < 4; k++) { const m = meet(L[(k + 3) % 4], L[k]); if (!m) return Q; R.push(m); }
    const diag = Math.hypot(w, h); for (let k = 0; k < 4; k++) if (Math.hypot(R[k][0] - Q[k][0], R[k][1] - Q[k][1]) > 0.03 * diag) return Q;
    return R;
  }

  // 글줄 기울기(도): 글씨·표 선만 뽑아(블랙햇) 각도별 가로 투영의 뾰족함이 가장 큰 각도
  function skewAngle(F) {
    const { w, h, L, Lc } = F, xs = [], ys = [], vs = [];
    for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) { const i = y * w + x, v = Lc[i] - L[i]; if (v > 30) { xs.push(x - w / 2); ys.push(y - h / 2); vs.push(v); } }
    if (xs.length < 300) return 0;
    const NB = Math.ceil(Math.hypot(w, h)) + 4, prof = new Float32Array(NB);
    const energy = deg => { const a = deg * D2R, sa = Math.sin(a), ca = Math.cos(a); prof.fill(0);
      for (let k = 0; k < xs.length; k++) prof[(-xs[k] * sa + ys[k] * ca + NB / 2) | 0] += vs[k];
      let e = 0; for (let b = 0; b < NB; b++) e += prof[b] * prof[b]; return e; };
    let best = 0, be = -1, sum = 0, n = 0;
    for (let d = -15; d <= 15; d += 1) { const e = energy(d); sum += e; n++; if (e > be) { be = e; best = d; } }
    if (be < 1.25 * sum / n) return 0;
    let fb = best; for (let d = best - 1; d <= best + 1.0001; d += 0.1) { const e = energy(d); if (e > be) { be = e; fb = d; } }
    return Math.abs(fb) < 0.4 || Math.abs(fb) > 14.5 ? 0 : Math.round(fb * 10) / 10;
  }

  function orderQuad(q) { // 시계 방향, 윗변이 가장 수평인 꼭짓점부터 (왼쪽 위 → 오른쪽 위 → 오른쪽 아래 → 왼쪽 아래)
    if (polyArea(q) < 0) q = q.slice().reverse();
    let bk = 0, bv = -2;
    for (let k = 0; k < 4; k++) { const a = q[k], b = q[(k + 1) % 4], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, v = (b[0] - a[0]) / l; if (v > bv) { bv = v; bk = k; } }
    return [0, 1, 2, 3].map(i => q[(bk + i) % 4]);
  }

  function auto(img) {
    const W0 = img.naturalWidth || img.width, H0 = img.naturalHeight || img.height;
    const full = [[0, 0], [W0, 0], [W0, H0], [0, H0]];
    let F;
    try { F = prep(img); } catch (e) { return { quad: full, conf: 0, kind: 'full', angle: 0 }; }
    const G = edgeMap(F), best = findQuad(F, G);
    // 사진 틀을 두 변 이상 쓰고 사진 대부분을 덮으면 = 서류가 화면에 꽉 찬 것 → 기울기만 바로잡기로
    const fillLike = best && best.L.filter(l => l.frame).length >= 2 && clipArea(best.Q, F.w, F.h) >= 0.85 * F.w * F.h;
    if (best && best.s >= ACCEPT && !fillLike) {
      const R = refine(F, G, best).map(([x, y]) => [x / F.s, y / F.s]);
      return { quad: orderQuad(R), conf: Math.min(1, best.s / 0.6), kind: 'edge', angle: 0 };
    }
    const ang = skewAngle(F);
    if (!ang) return { quad: full, conf: 0, kind: 'full', angle: 0 };
    const a = ang * D2R, ca = Math.cos(a), sa = Math.sin(a), Wn = W0 * Math.abs(ca) + H0 * Math.abs(sa), Hn = W0 * Math.abs(sa) + H0 * Math.abs(ca);
    const rot = [[-Wn / 2, -Hn / 2], [Wn / 2, -Hn / 2], [Wn / 2, Hn / 2], [-Wn / 2, Hn / 2]].map(([x, y]) => [W0 / 2 + x * ca - y * sa, H0 / 2 + x * sa + y * ca]);
    return { quad: rot, conf: 0, kind: 'deskew', angle: ang };
  }

  // ---------- 원근 보정 (출력 → 원본 좌표 호모그래피, 쌍선형 보간)
  function homography(src, dst) { // dst 좌표를 src 좌표로 보내는 3x3
    const A = [], b = [];
    for (let i = 0; i < 4; i++) { const [x, y] = dst[i], [u, v] = src[i];
      A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
      A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v); }
    const n = 8; // 가우스 소거
    for (let c = 0; c < n; c++) { let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]];
      for (let r = c + 1; r < n; r++) { const f = A[r][c] / A[c][c]; for (let k = c; k < n; k++) A[r][k] -= f * A[c][k]; b[r] -= f * b[c]; } }
    const x = new Array(n); for (let r = n - 1; r >= 0; r--) { let s = b[r]; for (let k = r + 1; k < n; k++) s -= A[r][k] * x[k]; x[r] = s / A[r][r]; }
    return [...x, 1];
  }
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

  function render(img, quad, opt) {
    opt = opt || {};
    const maxSide = opt.maxSide || 1800, W0 = img.naturalWidth || img.width, H0 = img.naturalHeight || img.height;
    let ow = Math.max(dist(quad[0], quad[1]), dist(quad[3], quad[2])), oh = Math.max(dist(quad[0], quad[3]), dist(quad[1], quad[2]));
    const k = Math.min(1, maxSide / Math.max(ow, oh)); ow = Math.max(16, Math.round(ow * k)); oh = Math.max(16, Math.round(oh * k));
    // 원본을 너무 크면 줄여서 읽기
    const rs = Math.min(1, 2600 / Math.max(W0, H0)), sw = Math.round(W0 * rs), sh = Math.round(H0 * rs);
    const sc = document.createElement('canvas'); sc.width = sw; sc.height = sh;
    const scx = sc.getContext('2d', { willReadFrequently: true }); scx.drawImage(img, 0, 0, sw, sh);
    const sd = scx.getImageData(0, 0, sw, sh).data;
    const Hm = homography(quad.map(([x, y]) => [x * rs, y * rs]), [[0, 0], [ow, 0], [ow, oh], [0, oh]]);
    const out = document.createElement('canvas'); out.width = ow; out.height = oh;
    const ocx = out.getContext('2d'), od = ocx.createImageData(ow, oh), o = od.data, gray = new Float32Array(ow * oh);
    for (let y = 0; y < oh; y++) for (let x = 0; x < ow; x++) {
      const zz = Hm[6] * x + Hm[7] * y + 1, u = (Hm[0] * x + Hm[1] * y + Hm[2]) / zz, v = (Hm[3] * x + Hm[4] * y + Hm[5]) / zz;
      let val = 255;
      if (u >= 0 && v >= 0 && u < sw - 1 && v < sh - 1) {
        const x0 = u | 0, y0 = v | 0, fx = u - x0, fy = v - y0, i = (y0 * sw + x0) * 4, j = i + sw * 4;
        const L = p => (sd[p] * 0.299 + sd[p + 1] * 0.587 + sd[p + 2] * 0.114);
        val = (L(i) * (1 - fx) + L(i + 4) * fx) * (1 - fy) + (L(j) * (1 - fx) + L(j + 4) * fx) * fy;
      }
      gray[y * ow + x] = val;
    }
    if (opt.bw !== false) enhance(gray, ow, oh);
    for (let i = 0, j = 0; i < gray.length; i++, j += 4) { const v = gray[i] < 0 ? 0 : gray[i] > 255 ? 255 : gray[i]; o[j] = o[j + 1] = o[j + 2] = v; o[j + 3] = 255; }
    ocx.putImageData(od, 0, 0);
    return out;
  }

  // 흑백 선명화: 그림자·누런 종이를 걷어내고(배경 평탄화) 글씨를 진하게
  function enhance(g, w, h) {
    const r = Math.max(8, Math.round(Math.max(w, h) / 28)), I = new Float64Array((w + 1) * (h + 1));
    for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += g[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + row; } }
    const bg = new Float32Array(w * h);
    for (let y = 0; y < h; y++) { const y0 = Math.max(0, y - r), y1 = Math.min(h, y + r + 1);
      for (let x = 0; x < w; x++) { const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r + 1);
        const s = I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0];
        bg[y * w + x] = s / ((x1 - x0) * (y1 - y0)); } }
    for (let i = 0; i < g.length; i++) {
      let v = g[i] / Math.max(bg[i] * 1.02, 30);           // 배경 대비 밝기 (1 = 종이)
      v = v >= 0.92 ? 1 : v <= 0.55 ? 0 : (v - 0.55) / 0.37; // 종이는 하얗게, 글씨는 진하게
      g[i] = Math.pow(v, 1.6) * 255;
    }
  }

  // ---------- 모서리 맞추기 화면
  function editor(img, quad, opt) {
    opt = opt || {};
    return new Promise(resolve => {
      const W0 = img.naturalWidth || img.width, H0 = img.naturalHeight || img.height;
      const wrap = document.createElement('div');
      wrap.className = 'dfx'; wrap.setAttribute('role', 'dialog'); wrap.setAttribute('aria-modal', 'true');
      wrap.innerHTML = `<div class="dfx-in">
        <div class="dfx-head"><b>모서리 맞추기</b><span>파란 점 4개를 서류 네 귀퉁이에 맞춰 주세요</span></div>
        <div class="dfx-stage"><canvas></canvas></div>
        <label class="dfx-bw"><input type="checkbox" ${opt.bw === false ? '' : 'checked'}> 흑백 선명하게 (팩스용)</label>
        <div class="dfx-acts"><button data-a="auto">자동 찾기</button><button data-a="full">사진 전체</button><button data-a="close">닫기</button><button class="blue" data-a="ok">이대로 펴기</button></div>
      </div>`;
      document.body.appendChild(wrap); document.body.classList.add('locked');
      const cv = wrap.querySelector('canvas'), stage = wrap.querySelector('.dfx-stage'), cx = cv.getContext('2d');
      let q = quad.map(p => p.slice()), drag = -1, scale = 1;
      function layout() {
        const maxW = stage.clientWidth || 360, maxH = Math.max(240, window.innerHeight - 260);
        scale = Math.min(maxW / W0, maxH / H0); const dpr = window.devicePixelRatio || 1;
        cv.style.width = Math.round(W0 * scale) + 'px'; cv.style.height = Math.round(H0 * scale) + 'px';
        cv.width = Math.round(W0 * scale * dpr); cv.height = Math.round(H0 * scale * dpr); cx.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0); draw();
      }
      function draw() {
        cx.clearRect(0, 0, W0, H0); cx.drawImage(img, 0, 0, W0, H0);
        cx.save(); cx.fillStyle = 'rgba(15,25,50,.45)'; cx.beginPath(); cx.rect(0, 0, W0, H0);
        cx.moveTo(q[0][0], q[0][1]); for (let i = 3; i >= 0; i--) cx.lineTo(q[i][0], q[i][1]); cx.closePath(); cx.fill('evenodd');
        cx.strokeStyle = '#2f7bff'; cx.lineWidth = 3 / scale; cx.beginPath(); q.forEach((p, i) => i ? cx.lineTo(p[0], p[1]) : cx.moveTo(p[0], p[1])); cx.closePath(); cx.stroke();
        q.forEach(p => { cx.beginPath(); cx.arc(p[0], p[1], 13 / scale, 0, Math.PI * 2); cx.fillStyle = 'rgba(47,123,255,.25)'; cx.fill();
          cx.beginPath(); cx.arc(p[0], p[1], 7 / scale, 0, Math.PI * 2); cx.fillStyle = '#2f7bff'; cx.fill(); cx.lineWidth = 2 / scale; cx.strokeStyle = '#fff'; cx.stroke(); });
        cx.restore();
      }
      const pos = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) / scale, (e.clientY - r.top) / scale]; };
      cv.addEventListener('pointerdown', e => { const p = pos(e); let bi = -1, bd = 40 / scale;
        q.forEach((c, i) => { const d = Math.hypot(c[0] - p[0], c[1] - p[1]); if (d < bd) { bd = d; bi = i; } });
        if (bi >= 0) { drag = bi; try { cv.setPointerCapture(e.pointerId); } catch (_) {} e.preventDefault(); } });
      cv.addEventListener('pointermove', e => { if (drag < 0) return; const p = pos(e); q[drag] = [Math.max(0, Math.min(W0, p[0])), Math.max(0, Math.min(H0, p[1]))]; draw(); e.preventDefault(); });
      const up = () => { drag = -1; }; cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
      const done = v => { window.removeEventListener('resize', layout); wrap.remove(); if (!document.querySelector('.ov:not([hidden]), .mo:not([hidden])')) document.body.classList.remove('locked'); resolve(v); };
      wrap.addEventListener('click', e => { const a = e.target.dataset.a; if (!a) return;
        if (a === 'auto') { const r = auto(img); q = (r.kind === 'edge' ? r.quad : [[0, 0], [W0, 0], [W0, H0], [0, H0]]).map(p => p.slice()); draw(); }
        if (a === 'full') { q = [[0, 0], [W0, 0], [W0, H0], [0, H0]]; draw(); }
        if (a === 'close') done(null);
        if (a === 'ok') done({ quad: q, bw: wrap.querySelector('.dfx-bw input').checked }); });
      window.addEventListener('resize', layout); requestAnimationFrame(layout);
    });
  }

  window.DocFix = { auto, render, editor };
})();
