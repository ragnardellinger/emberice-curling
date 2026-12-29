// painterly.js — dependency-free canvas 2D painterly art helper (2026-12-27).
// Why: repeated Make.fun diagnosis — our covers read flat-vector next to
// rank-1 frames that have one-direction light, dense brush texture, depth
// fog, and rim light. Flat fills are the failure class; this module makes
// the painterly route the easy route. Technique only, no copied art.
//
// Core idea: NOTHING is a flat fill. Every shape is laid down as many
// tapered, slightly curved brush strokes whose colour varies with position
// (light gradient) + seeded jitter. Static art is pre-rendered once to an
// offscreen canvas; per-frame work is only animated sparkle/foam/particles.
//
// Usage:
//   const P = Painterly.makePainter({ w:1280, h:720, seed: 7 });
//   const bg = P.prerender((ctx, p) => { ...draw static scene with p.* });
//   // per frame: ctx.drawImage(bg,0,0); P.sparkle(ctx,{...},t); ...
'use strict';

const Painterly = (() => {
  // ---------- deterministic RNG ----------
  function rng(seed) { // mulberry32
    let a = (seed >>> 0) || 1;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const hash = n => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

  // ---------- colour ----------
  const clamp255 = v => Math.max(0, Math.min(255, Math.round(v)));
  const mix = (a, b, t) => a.map((v, i) => clamp255(v + (b[i] - v) * t));
  const shade = (c, f) => c.map(v => clamp255(v * f));           // f<1 darker
  const css = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
  // Per-stroke colour wobble: value jitter + slight warm/cool shift. This is
  // what stops a fill reading as vector-flat.
  function jitter(r, c, amt = 0.09) {
    const v = 1 + (r() * 2 - 1) * amt, warm = (r() * 2 - 1) * amt * 26;
    return [clamp255(c[0] * v + warm), clamp255(c[1] * v), clamp255(c[2] * v - warm)];
  }

  function makePainter(opts = {}) {
    const W = opts.w || 1280, H = opts.h || 720, seed = opts.seed ?? 1;
    const R = rng(seed);
    let grainTile = null;

    // ---------- one tapered, curved brush stroke ----------
    // Polygon swept along a quadratic curve; width profile sin^0.7 gives
    // pointed ends like a loaded brush lifting off. bristles>0 adds thin
    // offset sub-strokes so edges break up instead of reading as a capsule.
    function stroke(ctx, o) {
      const { x, y, angle = 0, len = 60, width = 10, color, alpha = 0.9,
              curve = 0, bristles = 2 } = o;
      const r = o.rng || R;
      const dx = Math.cos(angle), dy = Math.sin(angle);
      const px = -dy, py = dx;                       // perpendicular
      const cx = x + dx * len / 2 + px * curve, cy = y + dy * len / 2 + py * curve;
      const ex = x + dx * len, ey = y + dy * len;
      const N = 9, left = [], right = [];
      for (let i = 0; i <= N; i++) {
        const t = i / N, u = 1 - t;
        const bx = u * u * x + 2 * u * t * cx + t * t * ex;
        const by = u * u * y + 2 * u * t * cy + t * t * ey;
        const hw = width / 2 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.06 + t * 0.94)), 0.65)
                   * (1 - t * 0.25);
        left.push([bx + px * hw, by + py * hw]);
        right.push([bx - px * hw, by - py * hw]);
      }
      ctx.beginPath();
      left.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
      right.reverse().forEach(p => ctx.lineTo(p[0], p[1]));
      ctx.closePath();
      ctx.fillStyle = css(color, alpha); ctx.fill();
      for (let b = 0; b < bristles; b++) {           // dry-brush streaks
        const off = (r() * 2 - 1) * width * 0.42;
        stroke(ctx, { x: x + px * off + dx * len * 0.08, y: y + py * off + dy * len * 0.08,
          angle: angle + (r() - 0.5) * 0.05, len: len * (0.55 + r() * 0.35),
          width: Math.max(1.2, width * 0.16), color: jitter(r, color, 0.13),
          alpha: alpha * 0.5, curve: curve * 0.8, bristles: 0, rng: r });
      }
    }

    // ---------- brush-filled shape (the anti-flat primitive) ----------
    // pathFn(ctx) must define (not fill) the shape path. We clip to it, lay a
    // light gradient, then rows of directional strokes whose colour lerps
    // dark->light along lightDir, then a broken dark edge. bbox required.
    function fillShape(ctx, pathFn, o) {
      const { bbox, base, light, dark, angle = 0.12, spacing = 9,
              strokeLen = 70, alpha = 0.55, edge = null, edgeWidth = 2.5 } = o;
      const r = o.rng || R;
      const [bx, by, bw, bh] = bbox;
      ctx.save();
      pathFn(ctx); ctx.clip();
      const g = ctx.createLinearGradient(bx, by + bh, bx + bw * 0.35, by);
      g.addColorStop(0, css(dark || shade(base, 0.62)));
      g.addColorStop(0.55, css(base));
      g.addColorStop(1, css(light || shade(base, 1.28)));
      ctx.fillStyle = g; ctx.fillRect(bx - 4, by - 4, bw + 8, bh + 8);
      const dx = Math.cos(angle), dy = Math.sin(angle);
      const rows = Math.ceil((bh + bw * Math.abs(Math.tan(angle))) / spacing) + 2;
      for (let i = 0; i < rows; i++) {
        const yy = by - spacing + i * spacing + (r() - 0.5) * spacing * 0.7;
        let xx = bx - strokeLen * r();
        while (xx < bx + bw) {
          const len = strokeLen * (0.6 + r() * 0.9);
          const t = Math.max(0, Math.min(1, 1 - (yy - by) / Math.max(1, bh) * 0.85
                                             + (xx - bx) / Math.max(1, bw) * 0.15));
          const col = jitter(r, mix(dark || shade(base, 0.62), light || shade(base, 1.28), t));
          stroke(ctx, { x: xx, y: yy + (xx - bx) * Math.tan(angle) * 0.0,
            angle: angle + (r() - 0.5) * 0.09, len, width: spacing * (1.15 + r() * 0.5),
            color: col, alpha, curve: (r() - 0.5) * 6, bristles: 1, rng: r });
          xx += len * (0.72 + r() * 0.2);
        }
      }
      ctx.restore();
      if (edge) { // broken painterly contour, never a clean vector outline
        ctx.save(); pathFn(ctx);
        ctx.strokeStyle = css(edge, 0.55); ctx.lineWidth = edgeWidth;
        ctx.setLineDash([26, 7, 60, 5]); ctx.stroke(); ctx.restore();
      }
    }

    // ---------- textured gradient wash (sky / water base) ----------
    function wash(ctx, o) {
      const { x = 0, y = 0, w = W, h = H, stops, blotch = 26, angle = 0.02 } = o;
      const r = o.rng || R;
      const g = ctx.createLinearGradient(x, y, x, y + h);
      stops.forEach(([t, c]) => g.addColorStop(t, css(c)));
      ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
      for (let i = 0; i < blotch; i++) {             // large soft colour clouds
        const cx = x + r() * w, cy = y + r() * h, rad = 90 + r() * 300;
        const t = Math.max(0, Math.min(1, (cy - y) / h));
        let c = stops[stops.length - 1][1];
        for (let s = 1; s < stops.length; s++)
          if (t <= stops[s][0]) { c = mix(stops[s - 1][1], stops[s][1],
            (t - stops[s - 1][0]) / Math.max(0.001, stops[s][0] - stops[s - 1][0])); break; }
        const rg = ctx.createRadialGradient(cx, cy, 0, cx, cy, rad);
        const jc = jitter(r, c, 0.16);
        rg.addColorStop(0, css(jc, 0.20)); rg.addColorStop(1, css(jc, 0));
        ctx.fillStyle = rg; ctx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
      }
      // directional streaks so the wash has a grain direction
      for (let i = 0; i < Math.floor(w * h / 26000); i++) {
        const sx = x + r() * w, sy = y + r() * h;
        const t = Math.max(0, Math.min(1, (sy - y) / h));
        let c = stops[stops.length - 1][1];
        for (let s = 1; s < stops.length; s++)
          if (t <= stops[s][0]) { c = mix(stops[s - 1][1], stops[s][1],
            (t - stops[s - 1][0]) / Math.max(0.001, stops[s][0] - stops[s - 1][0])); break; }
        stroke(ctx, { x: sx, y: sy, angle: angle + (r() - 0.5) * 0.06,
          len: 90 + r() * 240, width: 7 + r() * 15, color: jitter(r, c, 0.13),
          alpha: 0.16, curve: (r() - 0.5) * 14, bristles: 1, rng: r });
      }
    }

    // ---------- rim light along a polyline (light-side edge) ----------
    function rim(ctx, pts, o = {}) {
      const { color = [255, 214, 150], width = 4, alpha = 0.9, glowPass = true } = o;
      if (glowPass) for (const [wMul, aMul] of [[3.2, 0.10], [1.9, 0.18]])
        rim(ctx, pts, { color, width: width * wMul, alpha: alpha * aMul, glowPass: false });
      for (let i = 0; i < pts.length - 1; i++) {
        const [x1, y1] = pts[i], [x2, y2] = pts[i + 1];
        const len = Math.hypot(x2 - x1, y2 - y1);
        if (len < 2) continue;
        stroke(ctx, { x: x1, y: y1, angle: Math.atan2(y2 - y1, x2 - x1), len,
          width, color, alpha, bristles: 0, rng: o.rng || R });
      }
    }

    // ---------- glow (lanterns, sun, target) ----------
    function glow(ctx, x, y, rad, color, alpha = 0.55) {
      const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
      g.addColorStop(0, css(color, alpha));
      g.addColorStop(0.35, css(color, alpha * 0.38));
      g.addColorStop(1, css(color, 0));
      ctx.fillStyle = g; ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }

    // ---------- layered silhouette ridge / roofline with fog ----------
    // kind:'hills' smooth ridge; kind:'roofs' stepped house silhouettes.
    // fog mixes colour toward fogColor; rim traces the top edge.
    function silhouette(ctx, o) {
      const { baseY, amp = 90, color, fogColor = [214, 190, 170], fog = 0,
              kind = 'hills', rimColor = null, rimAlpha = 0.5, seedOff = 0 } = o;
      const r = o.rng || rng(seed + seedOff * 977);
      const col = mix(color, fogColor, fog);
      const pts = [[-20, H + 20]];
      if (kind === 'roofs') {
        let x = -30;
        while (x < W + 40) {
          const hw = 60 + r() * 110, top = baseY - amp * (0.35 + r() * 0.85);
          pts.push([x, baseY], [x, top + 26], [x + hw / 2, top], [x + hw, top + 26], [x + hw, baseY]);
          x += hw * (0.82 + r() * 0.3);
        }
      } else {
        for (let x = -20; x <= W + 20; x += 46) {
          const n = hash(seedOff * 131 + x * 0.11) * 0.6 + hash(seedOff * 57 + x * 0.031) * 0.4;
          pts.push([x, baseY - amp * n]);
        }
      }
      pts.push([W + 20, H + 20]);
      const path = c => { c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.closePath(); };
      const topPts = pts.slice(1, -1);
      const minY = Math.min(...topPts.map(p => p[1]));
      fillShape(ctx, path, { bbox: [0, minY, W, baseY - minY + 60], base: col,
        light: mix(shade(col, 1.22), fogColor, fog * 0.6), dark: shade(col, 0.66),
        angle: 0.05, spacing: 11, strokeLen: 110, alpha: 0.4, rng: r });
      if (rimColor) rim(ctx, topPts, { color: mix(rimColor, fogColor, fog),
        width: 3, alpha: rimAlpha, rng: r });
      return topPts;
    }

    // ---------- foam cluster along a curve (static or t-animated) ----------
    function foam(ctx, pts, o = {}) {
      const { count = 90, size = 9, color = [244, 250, 248], t = null, alpha = 0.9 } = o;
      const r = o.rng || rng(seed + 4242);
      for (let i = 0; i < count; i++) {
        const seg = Math.min(pts.length - 2, Math.floor(r() * (pts.length - 1)));
        const u = r(), [x1, y1] = pts[seg], [x2, y2] = pts[seg + 1];
        const bob = t === null ? 0 : Math.sin(t * 2.2 + i * 1.7) * 2.4;
        const x = x1 + (x2 - x1) * u + (r() - 0.5) * size * 2.4;
        const y = y1 + (y2 - y1) * u + (r() - 0.5) * size * 1.5 + bob;
        const rad = size * (0.3 + r() * 0.95);
        ctx.beginPath(); ctx.ellipse(x, y, rad, rad * 0.62, r() * 0.6 - 0.3, 0, 7);
        ctx.fillStyle = css(jitter(r, color, 0.05), alpha * (0.45 + r() * 0.55)); ctx.fill();
      }
    }

    // ---------- water sparkle / shimmer strokes (animated overlay) ----------
    // Deterministic positions from seed; alpha/phase from t (seconds).
    // reflectX: optional lantern x for a vertical shimmer column.
    function sparkle(ctx, o, t = 0) {
      const { x = 0, y = 0, w = W, h = 200, count = 130, color = [255, 226, 170],
              reflectX = null, len = 34 } = o;
      const r = rng(seed + 777);
      for (let i = 0; i < count; i++) {
        const inRefl = reflectX !== null && i % 3 === 0;
        const sx = inRefl ? reflectX + (r() - 0.5) * 90 : x + r() * w;
        const sy = y + Math.pow(r(), 1.4) * h;
        const ph = r() * 6.28, sp = 0.7 + r() * 1.6;
        const a = Math.max(0, Math.sin(t * sp + ph)) ** 2;
        if (a < 0.04) continue;
        const L = len * (0.4 + r()) * (0.6 + a * 0.7) * (1 + (sy - y) / h);
        stroke(ctx, { x: sx - L / 2, y: sy, angle: (r() - 0.5) * 0.05, len: L,
          width: 2.6 + r() * 2.6, color, alpha: 0.16 + a * 0.62, bristles: 0, rng: r });
      }
    }

    // ---------- foliage cluster: value-layered leaf dabs ----------
    function foliage(ctx, x, y, rad, o = {}) {
      const { dark = [26, 58, 44], mid = [44, 96, 58], light = [126, 178, 92],
              rimColor = [255, 206, 130], dabs = 130 } = o;
      const r = o.rng || R;
      for (let i = 0; i < dabs; i++) {
        const a = r() * 6.28, d = Math.sqrt(r()) * rad;
        const lx = x + Math.cos(a) * d, ly = y + Math.sin(a) * d * 0.82;
        const lit = Math.max(0, Math.min(1, 0.5 + (lx - x) / rad * -0.4 + (y - ly) / rad * 0.55));
        const col = lit < 0.5 ? mix(dark, mid, lit * 2) : mix(mid, light, (lit - 0.5) * 2);
        stroke(ctx, { x: lx, y: ly, angle: r() * 6.28, len: rad * (0.16 + r() * 0.2),
          width: rad * (0.09 + r() * 0.1), color: jitter(r, col, 0.12),
          alpha: 0.85, curve: (r() - 0.5) * 8, bristles: 1, rng: r });
      }
      for (let i = 0; i < dabs * 0.16; i++) {        // warm rim dabs, light side
        const a = -2.4 + r() * 1.5;
        const lx = x + Math.cos(a) * rad * (0.82 + r() * 0.2);
        const ly = y + Math.sin(a) * rad * 0.72;
        stroke(ctx, { x: lx, y: ly, angle: a + 1.57, len: rad * 0.22,
          width: rad * 0.07, color: rimColor, alpha: 0.5, bristles: 0, rng: r });
      }
    }

    // ---------- particles (embers / spray / fireflies), time-driven ----------
    function particles(o = {}) {
      const { count = 60, x = 0, y = 0, w = W, h = H, color = [255, 210, 140],
              rise = 26, drift = 14, size = 3 } = o;
      const r = rng(seed + 31337), ps = [];
      for (let i = 0; i < count; i++)
        ps.push({ x: x + r() * w, y: y + r() * h, ph: r() * 6.28, sp: 0.5 + r(), s: size * (0.5 + r()) });
      return {
        draw(ctx, t) {
          for (const p of ps) {
            const yy = y + ((p.y - y - t * rise * p.sp) % h + h) % h;
            const xx = p.x + Math.sin(t * 0.9 + p.ph) * drift;
            const a = 0.25 + 0.75 * Math.max(0, Math.sin(t * 1.7 * p.sp + p.ph)) ** 2;
            glow(ctx, xx, yy, p.s * 4.5, color, 0.30 * a);
            ctx.beginPath(); ctx.arc(xx, yy, p.s * 0.55, 0, 7);
            ctx.fillStyle = css(color, 0.85 * a); ctx.fill();
          }
        },
      };
    }

    // ---------- finish: vignette + film grain ----------
    function finish(ctx, o = {}) {
      const { vignette = 0.34, grain = 0.10 } = o;
      const g = ctx.createRadialGradient(W / 2, H * 0.46, H * 0.34, W / 2, H * 0.52, W * 0.72);
      g.addColorStop(0, 'rgba(10,6,18,0)'); g.addColorStop(1, `rgba(10,6,18,${vignette})`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      if (!grainTile && typeof document !== 'undefined') {
        grainTile = document.createElement('canvas'); grainTile.width = grainTile.height = 160;
        const gc = grainTile.getContext('2d'), img = gc.createImageData(160, 160), r = rng(seed + 99);
        for (let i = 0; i < img.data.length; i += 4) {
          const v = 108 + Math.floor(r() * 120);
          img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
        }
        gc.putImageData(img, 0, 0);
      }
      if (grainTile) {
        ctx.save(); ctx.globalAlpha = grain; ctx.globalCompositeOperation = 'overlay';
        ctx.fillStyle = ctx.createPattern(grainTile, 'repeat');
        ctx.fillRect(0, 0, W, H); ctx.restore();
      }
    }

    // ---------- pre-render static layer once ----------
    function prerender(drawFn) {
      const c = typeof document !== 'undefined' ? document.createElement('canvas')
              : new OffscreenCanvas(W, H);
      c.width = W; c.height = H;
      drawFn(c.getContext('2d'), api);
      return c;
    }

    const api = { W, H, rng: R, newRng: s => rng(seed + s), stroke, fillShape, wash,
      rim, glow, silhouette, foam, sparkle, foliage, particles, finish, prerender,
      mix, shade, css, jitter };
    return api;
  }

  return { makePainter, rng, mix, shade, css, jitter };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = Painterly;
