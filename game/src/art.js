// art.js — EMBERICE rendering. One light source rules the frame: the ember
// core burning under the ice at the centre of the house, upper-right.
// Every rim, shadow and glow agrees with it; the aurora is only a whisper
// of second light. Nothing is a flat fill — surfaces go through the
// painterly kit (fillShape / wash / stroke / rim / glow) and static layers
// are pre-rendered once per rink, then parallaxed per frame.
'use strict';

const EmberArt = (() => {
  const W = 1280, H = 480;
  const P = Painterly.makePainter({ w: W, h: H, seed: 20261229 });
  const { mix, shade, css, jitter } = Painterly;
  const S = CurlPhysics.SHEET;

  // ---- projection: world sheet -> screen -------------------------------
  // The sheet runs diagonally, hack lower-left, house upper-right, with
  // perspective foreshortening: a stone near the hack is a foreground hero,
  // stones in the house are smaller. This is the cover composition and the
  // play view at once — no camera cut between attract mode and gameplay.
  function proj(x, y) {
    const sx = 18 + 11.9 * x - 0.017 * x * x;
    const cy = 398 - 2.42 * x + 0.0042 * x * x;
    const halfW = 122 - 0.58 * x;
    return { x: sx, y: cy + (y / S.halfWidth) * halfW, halfW, cy };
  }
  function stoneR(x) { return Math.max(16, 58 - 0.46 * x); }
  const TEE = proj(S.teeX, 0);
  const RING_RX = [160, 120, 78, 44];
  const RING_RY = [90, 68, 44, 26];

  function ellipsePath(ctx, cx, cy, rx, ry) {
    ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  }
  function lanePath(ctx, grow = 1.3) {
    ctx.beginPath();
    const pts = [];
    for (let x = -6; x <= 104; x += 4) pts.push(proj(x, -S.halfWidth * grow));
    for (let x = 104; x >= -6; x -= 4) pts.push(proj(x, S.halfWidth * grow));
    pts.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
    ctx.closePath();
  }

  // ---- static layers ----------------------------------------------------
  function skyLayer(rink) {
    return P.prerender((ctx, p) => {
      p.wash(ctx, { stops: [[0, rink.sky[0]], [0.55, rink.sky[1]], [1, rink.sky[2]]],
        blotch: 30, angle: 0.03 });
      const r = p.newRng(41);
      for (let i = 0; i < 190; i++) { // stars, denser up top
        const x = r() * W, y = Math.pow(r(), 1.7) * 210;
        ctx.globalAlpha = 0.25 + r() * 0.75;
        ctx.fillStyle = '#eaf4ff';
        ctx.beginPath(); ctx.arc(x, y, r() * 1.5 + 0.4, 0, 7); ctx.fill();
      }
      ctx.globalAlpha = 1;
      // aurora-lit horizon wash so the sky itself glows green-violet
      const hg = ctx.createLinearGradient(0, 20, 0, 220);
      hg.addColorStop(0, css(rink.aurora2, 0.20));
      hg.addColorStop(0.55, css(rink.aurora, 0.16));
      hg.addColorStop(1, css(rink.aurora, 0));
      ctx.fillStyle = hg; ctx.fillRect(0, 20, W, 200);
      // moon, upper-left, cold counterpoint to the warm ember
      p.glow(ctx, 150, 62, 90, [200, 224, 255], 0.35);
      ctx.beginPath(); ctx.arc(150, 62, 21, 0, 7);
      ctx.fillStyle = css([226, 238, 252]); ctx.fill();
      ctx.beginPath(); ctx.arc(141, 56, 18, 0, 7);
      ctx.fillStyle = css(rink.sky[1], 0.55); ctx.fill();
    });
  }

  function auroraRibbons(ctx, rink, t, par) {
    // v2: real curtains — filled waving ribbons with a bright lower rim,
    // vertical rays inside, green core bleeding to violet tips. This is
    // the second light of the frame and must read at thumbnail size.
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const curtains = [
      { base: 118, amp: 26, depth: 86, col: rink.aurora, col2: rink.aurora2, a: 0.62, sp: 0.55, ph: 0 },
      { base: 88, amp: 20, depth: 64, col: [90, 240, 255], col2: rink.aurora, a: 0.46, sp: -0.38, ph: 2.1 },
      { base: 148, amp: 30, depth: 52, col: rink.aurora2, col2: [255, 110, 220], a: 0.26, sp: 0.3, ph: 4.2 },
    ];
    for (const c of curtains) {
      const pts = [];
      for (let x = -40; x <= W + 40; x += 32) {
        const u = x / W;
        const y = c.base + Math.sin(u * 5.2 + t * c.sp + c.ph) * c.amp
                + Math.sin(u * 11.7 - t * c.sp * 0.7 + c.ph) * c.amp * 0.38;
        pts.push([x + par, y]);
      }
      // filled curtain body, fading upward
      const g = ctx.createLinearGradient(0, c.base - c.depth, 0, c.base + c.amp);
      g.addColorStop(0, css(c.col2, 0));
      g.addColorStop(0.55, css(c.col2, c.a * 0.45));
      g.addColorStop(0.88, css(c.col, c.a));
      g.addColorStop(1, css([235, 255, 240], c.a * 0.9));
      ctx.beginPath();
      pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
      for (let i = pts.length - 1; i >= 0; i--) ctx.lineTo(pts[i][0], pts[i][1] - c.depth);
      ctx.closePath(); ctx.fillStyle = g; ctx.fill();
      // vertical rays inside the curtain
      for (let i = 0; i < 64; i++) {
        const x = i * 20.5 - 10 + par + Math.sin(i * 1.7 + t * 0.6) * 4;
        const u = x / W;
        const y = c.base + Math.sin(u * 5.2 + t * c.sp + c.ph) * c.amp
                + Math.sin(u * 11.7 - t * c.sp * 0.7 + c.ph) * c.amp * 0.38;
        const flick = 0.55 + 0.45 * Math.sin(t * 1.4 + i * 0.85 + c.ph);
        P.stroke(ctx, { x, y, angle: Math.PI / 2 + Math.sin(i * 0.4 + t * 0.35) * 0.16,
          len: -(c.depth * (0.55 + 0.45 * flick)), width: 10,
          color: i % 5 === 0 ? c.col2 : c.col, alpha: c.a * 0.34 * flick,
          bristles: 0, rng: P.newRng(900 + i * 7 + Math.floor(c.ph * 10)) });
      }
      // bright lower rim — the line a judge sees first
      ctx.beginPath();
      pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
      ctx.strokeStyle = css(mix(c.col, [255, 255, 255], 0.45), c.a * 0.85);
      ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.stroke();
      ctx.strokeStyle = css(c.col, c.a * 0.38); ctx.lineWidth = 12; ctx.stroke();
    }
    ctx.restore();
  }

  function pine(ctx, x, y, h, col, rimCol, r) {
    // v2 pine: tapered trunk, 5 jagged drooping tiers, snow load on top
    // edges, ember rim on the house side. No more lollipop triangles.
    ctx.save(); ctx.lineCap = 'round';
    ctx.strokeStyle = css([38, 26, 20]); ctx.lineWidth = Math.max(2, h * 0.055);
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + h * 0.02, y - h * 0.3); ctx.stroke();
    for (let i = 0; i < 5; i++) {
      const u = i / 4, wdt = h * (0.58 - u * 0.4), yy = y - h * (0.14 + u * 0.62);
      const droop = h * 0.09;
      P.fillShape(ctx, c => { c.beginPath();
          c.moveTo(x - wdt / 2, yy + droop);
          c.lineTo(x - wdt * 0.28, yy - h * 0.05); c.lineTo(x - wdt * 0.34, yy + droop * 0.4);
          c.lineTo(x, yy - h * 0.24);
          c.lineTo(x + wdt * 0.34, yy + droop * 0.4); c.lineTo(x + wdt * 0.28, yy - h * 0.05);
          c.lineTo(x + wdt / 2, yy + droop);
          c.lineTo(x + wdt * 0.18, yy + droop * 0.55); c.lineTo(x - wdt * 0.18, yy + droop * 0.55);
          c.closePath(); },
        { bbox: [x - wdt / 2, yy - h * 0.24, wdt, h * 0.36], base: col,
          light: mix(col, [150, 230, 210], 0.42), dark: shade(col, 0.45),
          angle: 0.55, spacing: 4, strokeLen: 22, alpha: 0.62, rng: r });
      // snow resting on the tier
      ctx.strokeStyle = css([238, 246, 255], 0.75); ctx.lineWidth = Math.max(1.4, h * 0.028);
      ctx.beginPath(); ctx.moveTo(x - wdt * 0.3, yy - h * 0.045);
      ctx.quadraticCurveTo(x, yy - h * 0.13, x + wdt * 0.3, yy - h * 0.045); ctx.stroke();
    }
    ctx.strokeStyle = css(rimCol, 0.55); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x + h * 0.03, y - h * 0.98);
    ctx.quadraticCurveTo(x + h * 0.2, y - h * 0.6, x + h * 0.26, y - h * 0.2); ctx.stroke();
    ctx.restore();
  }

  function midLayer(rink) {
    return P.prerender((ctx, p) => {
      const r = p.newRng(77);
      // far mountains, fog-honest; near ridge darker. Both sit behind the
      // lane's top edge so the sheet reads as cut into a frozen lake.
      p.silhouette(ctx, { baseY: 196, amp: 118, color: rink.mountainFar,
        fogColor: rink.fog, fog: 0.42, rimColor: [255, 190, 130], rimAlpha: 0.35, seedOff: 3 });
      p.silhouette(ctx, { baseY: 238, amp: 84, color: rink.mountainNear,
        fogColor: rink.fog, fog: 0.16, rimColor: [255, 170, 110], rimAlpha: 0.4, seedOff: 8 });
      // snow caps catching ember light on the near ridge
      for (let i = 0; i < 26; i++) {
        const x = r() * W, y = 150 + r() * 60;
        p.stroke(ctx, { x, y, angle: -0.25 + r() * 0.4, len: 26 + r() * 44,
          width: 4 + r() * 5, color: [240, 244, 252], alpha: 0.5, bristles: 1, rng: r });
      }
      // pine shore: dense right, thinning left where the lane takes over
      for (let i = 0; i < 64; i++) {
        const x = 330 + Math.pow(r(), 0.8) * 960;
        const y = 196 + r() * 52 + (x > 1020 ? r() * 90 : 0);
        pine(ctx, x, y, 34 + r() * 58, rink.trees, rink.ember, r);
      }
      for (let i = 0; i < 10; i++) pine(ctx, 8 + r() * 300, 214 + r() * 26, 26 + r() * 34, rink.trees, rink.ember, r);
      // shore cabins with lit windows — somebody lives on this lake
      for (const [cx, cy, s2] of [[1058, 238, 1], [1150, 258, 1.25], [968, 226, 0.8]]) {
        ctx.save();
        ctx.fillStyle = css([24, 30, 48]);
        ctx.fillRect(cx, cy, 34 * s2, 20 * s2);
        ctx.beginPath(); ctx.moveTo(cx - 4 * s2, cy); ctx.lineTo(cx + 17 * s2, cy - 14 * s2);
        ctx.lineTo(cx + 38 * s2, cy); ctx.closePath();
        ctx.fillStyle = css([16, 22, 40]); ctx.fill();
        ctx.strokeStyle = css([240, 246, 255], 0.8); ctx.lineWidth = 2.4 * s2;
        ctx.beginPath(); ctx.moveTo(cx - 4 * s2, cy); ctx.lineTo(cx + 17 * s2, cy - 14 * s2);
        ctx.lineTo(cx + 38 * s2, cy); ctx.stroke();
        p.glow(ctx, cx + 17 * s2, cy + 10 * s2, 30 * s2, rink.ember, 0.55);
        ctx.fillStyle = '#ffd98a';
        ctx.fillRect(cx + 7 * s2, cy + 6 * s2, 7 * s2, 8 * s2);
        ctx.fillRect(cx + 21 * s2, cy + 6 * s2, 7 * s2, 8 * s2);
        ctx.fillStyle = 'rgba(20,26,44,0.9)';
        ctx.fillRect(cx + 10 * s2, cy + 6 * s2, 1.6 * s2, 8 * s2);
        ctx.fillRect(cx + 24 * s2, cy + 6 * s2, 1.6 * s2, 8 * s2);
        ctx.restore();
      }
      // big near pines framing both edges (foreground depth)
      pine(ctx, 1252, 300, 150, shade(rink.trees, 0.7), rink.ember, r);
      pine(ctx, 16, 330, 128, shade(rink.trees, 0.62), rink.ember, r);
      pine(ctx, 58, 308, 92, rink.trees, rink.ember, r);
      pine(ctx, 1206, 282, 108, rink.trees, rink.ember, r);
    });
  }

  function crack(ctx, x, y, angle, len, col, alpha, r, depth = 0) {
    let cx = x, cy = y, a = angle;
    const segs = 5 + Math.floor(r() * 4);
    ctx.save();
    ctx.strokeStyle = css(col, alpha); ctx.lineWidth = depth ? 1.1 : 1.9;
    ctx.beginPath(); ctx.moveTo(cx, cy);
    for (let i = 0; i < segs; i++) {
      a += (r() - 0.5) * 0.85;
      cx += Math.cos(a) * len / segs; cy += Math.sin(a) * len / segs * 0.62;
      ctx.lineTo(cx, cy);
      if (depth < 2 && r() < 0.4) crack(ctx, cx, cy, a + (r() < 0.5 ? 0.8 : -0.8), len * 0.42, col, alpha * 0.75, r, depth + 1);
    }
    ctx.stroke(); ctx.restore();
  }

  function laneLayer(rink) {
    return P.prerender((ctx, p) => {
      const r = p.newRng(123);
      // surrounding lake ice (darker, rougher) under everything
      p.wash(ctx, { y: 150, h: H - 150, stops: [[0, rink.iceDark], [0.5, rink.iceMid], [1, shade(rink.iceDark, 0.72)]],
        blotch: 34, angle: -0.04, rng: r });
      for (let i = 0; i < 46; i++) { // wind-scoured streaks on the lake
        const x = r() * W, y = 190 + r() * 270;
        p.stroke(ctx, { x, y, angle: -0.16 + r() * 0.2, len: 70 + r() * 190,
          width: 3 + r() * 7, color: jitter(r, rink.iceLight, 0.08),
          alpha: 0.13 + r() * 0.16, bristles: 1, rng: r });
      }
      // the sheet itself: pale pebbled lane, brush direction along play
      p.fillShape(ctx, c => lanePath(c, 1.3),
        { bbox: [0, 96, 1080, 384], base: mix(rink.lane, rink.iceMid, 0.34), light: mix(rink.lane, [255,255,255], 0.22),
          dark: mix(rink.lane, rink.iceDark, 0.55), angle: -0.17, spacing: 8,
          strokeLen: 120, alpha: 0.5, edge: shade(rink.iceDark, 0.8), edgeWidth: 3, rng: r });
      // pebble speckle inside the lane
      ctx.save(); lanePath(ctx, 1.28); ctx.clip();
      for (let i = 0; i < 1500; i++) {
        const wx = -4 + r() * 108, wy = (r() * 2 - 1) * 9.4;
        const s = proj(wx, wy);
        ctx.globalAlpha = 0.10 + r() * 0.22;
        ctx.fillStyle = r() < 0.5 ? '#ffffff' : css(rink.iceDark);
        ctx.beginPath(); ctx.ellipse(s.x, s.y, 1.6 + r() * 2.6, 1 + r() * 1.4, -0.17, 0, 7); ctx.fill();
      }
      ctx.globalAlpha = 1;
      // big soft colour washes so the sheet is never one flat blue:
      // teal aurora bounce mid-sheet, violet shadow near the hack,
      // warm ember wash approaching the house
      for (const [wx, wy, wr, col, a] of [
        [38, -3, 330, [64, 220, 190], 0.13], [18, 4, 300, [110, 90, 220], 0.12],
        [66, 2, 320, [255, 150, 60], 0.10], [52, -5, 260, [90, 180, 255], 0.12]]) {
        const sp = proj(wx, wy);
        p.glow(ctx, sp.x, sp.y, wr, col, a);
      }
      // v3 ice strata: broad diagonal bands of deep teal / violet shadow
      // and pressure ridges, so the sheet has depth instead of pale fill
      for (let i = 0; i < 9; i++) {
        const bx = -4 + i * 12.5;
        const p0 = proj(bx, -9.6), p1 = proj(bx + 6.5, 9.6);
        ctx.save();
        ctx.strokeStyle = css(i % 2 ? [38, 92, 140] : [86, 70, 150], 0.16);
        ctx.lineWidth = 34 + (i % 3) * 16; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(p0.x, p0.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
        ctx.restore();
      }
      for (let i = 0; i < 26; i++) { // pressure ridges: jagged lit seams
        const s = proj(2 + r() * 96, (r() * 2 - 1) * 8.8);
        crack(ctx, s.x, s.y, -0.15 + (r() - 0.5) * 0.5, 46 + r() * 110,
          [225, 244, 255], 0.5, r);
        crack(ctx, s.x, s.y + 3, -0.15 + (r() - 0.5) * 0.5, 40 + r() * 90,
          shade(rink.iceDark, 0.75), 0.45, r);
      }
      for (let i = 0; i < 60; i++) { // scattered ice shards catching light
        const s = proj(r() * 100, (r() * 2 - 1) * 9);
        const sr = 3 + r() * 9;
        ctx.save(); ctx.globalAlpha = 0.35 + r() * 0.4;
        ctx.fillStyle = r() < 0.5 ? '#eaf6ff' : css(rink.iceDark);
        ctx.beginPath();
        ctx.moveTo(s.x - sr, s.y + sr * 0.3); ctx.lineTo(s.x, s.y - sr * 0.55);
        ctx.lineTo(s.x + sr, s.y + sr * 0.25); ctx.closePath(); ctx.fill();
        ctx.restore();
      }
      // aurora reflection: broken vertical ribbons shimmering on the ice
      ctx.save(); ctx.globalCompositeOperation = 'screen';
      for (let i = 0; i < 42; i++) {
        const wx = 8 + r() * 86, wy = (r() * 2 - 1) * 8.6;
        const sp = proj(wx, wy);
        const col = i % 4 === 0 ? rink.aurora2 : rink.aurora;
        p.stroke(ctx, { x: sp.x, y: sp.y, angle: 1.35 + r() * 0.25,
          len: 22 + r() * 46, width: 3 + r() * 5, color: col,
          alpha: 0.10 + r() * 0.14, bristles: 0, rng: r });
      }
      ctx.restore();
      // sparkle glints on the pebble
      for (let i = 0; i < 64; i++) {
        const sp = proj(-2 + r() * 102, (r() * 2 - 1) * 9.2);
        const g2 = 1.8 + r() * 3.2;
        ctx.save(); ctx.globalAlpha = 0.35 + r() * 0.55;
        ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.3; ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(sp.x - g2, sp.y); ctx.lineTo(sp.x + g2, sp.y);
        ctx.moveTo(sp.x, sp.y - g2 * 0.6); ctx.lineTo(sp.x, sp.y + g2 * 0.6);
        ctx.stroke(); ctx.restore();
      }
      // sheet markings: centre line, hog line, tee line, back line, hack
      const line = (x, col, wdt, alpha, dash) => {
        const a = proj(x, -9.6), b = proj(x, 9.6);
        ctx.save(); ctx.strokeStyle = css(col, alpha); ctx.lineWidth = wdt;
        if (dash) ctx.setLineDash(dash);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.restore();
      };
      const c0 = proj(-2, 0), c1 = proj(101, 0);
      ctx.save(); ctx.strokeStyle = css(rink.iceDark, 0.35); ctx.lineWidth = 2;
      ctx.setLineDash([14, 10]); ctx.beginPath(); ctx.moveTo(c0.x, c0.y); ctx.lineTo(c1.x, c1.y); ctx.stroke(); ctx.restore();
      line(S.hogX, rink.ringA, 7, 0.75);
      line(S.teeX, rink.iceDark, 3, 0.5);
      line(S.backX, rink.ringC, 5, 0.65);
      line(S.teeX - S.houseR, rink.iceDark, 2, 0.3, [6, 8]);
      // hack: two footholds at the delivery end
      for (const dy of [-1.1, 1.1]) {
        const hp = proj(S.hackX - 1.6, dy);
        p.fillShape(ctx, c => ellipsePath(c, hp.x, hp.y, 12, 5.5),
          { bbox: [hp.x - 17, hp.y - 8, 34, 16], base: [70, 84, 108],
            light: [150, 170, 200], dark: [34, 44, 64], angle: -0.17,
            spacing: 5, strokeLen: 30, alpha: 0.65, rng: r });
      }
      ctx.restore();
      for (let i = 0; i < 22; i++) { // raking shadows across the sheet
        const sx = 60 + r() * 980, sy = 150 + r() * 240;
        p.stroke(ctx, { x: sx, y: sy, angle: 0.62 + r() * 0.2, len: 90 + r() * 150,
          width: 7 + r() * 13, color: shade(rink.iceDark, 0.8), alpha: 0.10 + r() * 0.1, bristles: 1, rng: r });
      }
      // house rings, painted under cracked ice, ember at the heart
      const ringCols = [mix(rink.ringA, [96, 44, 52], 0.3), mix(rink.ringB, [255,255,255], 0.35), rink.ringC];
      for (let i = 0; i < 3; i++) {
        p.fillShape(ctx, c => ellipsePath(c, TEE.x, TEE.y, RING_RX[i], RING_RY[i]),
          { bbox: [TEE.x - RING_RX[i], TEE.y - RING_RY[i], RING_RX[i] * 2, RING_RY[i] * 2],
            base: ringCols[i], light: mix(ringCols[i], [255, 255, 255], 0.4),
            dark: shade(ringCols[i], 0.6), angle: -0.1, spacing: 7,
            strokeLen: 90, alpha: 0.62, rng: r });
        ctx.save(); ellipsePath(ctx, TEE.x, TEE.y, RING_RX[i], RING_RY[i]);
        ctx.strokeStyle = css(shade(ringCols[i], 0.55), 0.8); ctx.lineWidth = 2.6; ctx.stroke(); ctx.restore();
      }
      // ice sheen over the rings so they sit UNDER the surface
      ctx.save(); ellipsePath(ctx, TEE.x, TEE.y, RING_RX[0], RING_RY[0]); ctx.clip();
      for (let i = 0; i < 90; i++) {
        const x = TEE.x - RING_RX[0] + r() * RING_RX[0] * 2;
        const y = TEE.y - RING_RY[0] + r() * RING_RY[0] * 2;
        p.stroke(ctx, { x, y, angle: -0.14 + r() * 0.12, len: 40 + r() * 90,
          width: 4 + r() * 8, color: [235, 248, 255], alpha: 0.10 + r() * 0.13, bristles: 1, rng: r });
      }
      ctx.restore();
      // molten seam ringing the house + radial depth over the rings
      ctx.save(); ctx.globalCompositeOperation = 'screen';
      ctx.strokeStyle = css(rink.ember, 0.5); ctx.lineWidth = 5;
      ctx.beginPath(); ctx.ellipse(TEE.x, TEE.y, RING_RX[0] + 5, RING_RY[0] + 4, 0, 0, 7); ctx.stroke();
      ctx.strokeStyle = css([255, 210, 120], 0.35); ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(TEE.x, TEE.y, RING_RX[0] + 10, RING_RY[0] + 8, 0, 0, 7); ctx.stroke();
      ctx.restore();
      const houseShade = ctx.createRadialGradient(TEE.x, TEE.y, 10, TEE.x, TEE.y, RING_RX[0]);
      houseShade.addColorStop(0, 'rgba(255,190,90,0.20)');
      houseShade.addColorStop(0.7, 'rgba(0,0,0,0)');
      houseShade.addColorStop(1, 'rgba(10,20,50,0.30)');
      ctx.save(); ctx.fillStyle = houseShade;
      ctx.beginPath(); ctx.ellipse(TEE.x, TEE.y, RING_RX[0], RING_RY[0], 0, 0, 7); ctx.fill(); ctx.restore();
      // v3 house depth: worn paint chips over the rings, dark crust
      // plates floating on the glow, strata shading inside each band
      ctx.save(); ellipsePath(ctx, TEE.x, TEE.y, RING_RX[0], RING_RY[0]); ctx.clip();
      for (let i = 0; i < 240; i++) {
        const x = TEE.x - RING_RX[0] + r() * RING_RX[0] * 2;
        const y = TEE.y - RING_RY[0] + r() * RING_RY[0] * 2;
        ctx.globalAlpha = 0.12 + r() * 0.3;
        ctx.fillStyle = r() < 0.6 ? '#eaf6ff' : '#1c3050';
        ctx.beginPath(); ctx.ellipse(x, y, 2 + r() * 7, 1 + r() * 3, -0.15, 0, 7); ctx.fill();
      }
      ctx.globalAlpha = 1;
      for (let i = 0; i < 3; i++) { // inner shadow lip of each band
        ctx.strokeStyle = 'rgba(8,16,36,0.4)'; ctx.lineWidth = 7;
        ctx.beginPath();
        ctx.ellipse(TEE.x, TEE.y + 3, RING_RX[i] - 4, RING_RY[i] - 3, 0, 0.15, Math.PI - 0.15);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(255,246,220,0.35)'; ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(TEE.x, TEE.y - 2, RING_RX[i] - 3, RING_RY[i] - 2, 0, Math.PI + 0.2, Math.PI * 2 - 0.2);
        ctx.stroke();
      }
      ctx.restore();
      // ember core: cracked-open heart of the house
      p.glow(ctx, TEE.x, TEE.y, 210, rink.ember, 0.62);
      p.glow(ctx, TEE.x, TEE.y + 16, 260, [255, 90, 20], 0.3);
      const core = ctx.createRadialGradient(TEE.x, TEE.y, 2, TEE.x, TEE.y, RING_RX[3] * 1.5);
      core.addColorStop(0, '#fff3c4'); core.addColorStop(0.35, css([255, 170, 40]));
      core.addColorStop(0.75, css(rink.ember)); core.addColorStop(1, css(shade(rink.ember, 0.45), 0));
      ctx.save(); ctx.fillStyle = core;
      ctx.beginPath(); ctx.ellipse(TEE.x, TEE.y, RING_RX[3] * 1.12, RING_RY[3] * 1.3, 0, 0, 7); ctx.fill(); ctx.restore();
      for (let i = 0; i < 13; i++) { // glowing cracks radiating from the core
        const a = (i / 13) * Math.PI * 2 + r() * 0.4;
        crack(ctx, TEE.x + Math.cos(a) * 16, TEE.y + Math.sin(a) * 9, a,
          66 + r() * 120, [255, 150, 50], 0.65, r);
        crack(ctx, TEE.x + Math.cos(a) * 12, TEE.y + Math.sin(a) * 7, a + 0.2,
          40 + r() * 70, [255, 230, 180], 0.8, r);
      }
      for (let i = 0; i < 17; i++) { // cold cracks elsewhere on the sheet
        const s = proj(6 + r() * 88, (r() * 2 - 1) * 8.4);
        crack(ctx, s.x, s.y, r() * Math.PI * 2, 30 + r() * 76, [240, 250, 255], 0.4, r);
      }
      // lantern posts along the far edge: warm beads leading the eye home
      for (let x = 14; x <= 96; x += 13.5) {
        const base = proj(x, -10.6), topY = base.y - 24 - (58 - stoneR(x)) * 0.22;
        ctx.save(); ctx.strokeStyle = css([30, 36, 52], 0.9); ctx.lineWidth = 3.4;
        ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(base.x, topY); ctx.stroke(); ctx.restore();
        p.glow(ctx, base.x, topY - 4, 30, rink.ember, 0.5);
        ctx.beginPath(); ctx.arc(base.x, topY - 4, 5.2, 0, 7);
        ctx.fillStyle = '#ffd98a'; ctx.fill();
        ctx.beginPath(); ctx.arc(base.x, topY - 4, 2.6, 0, 7);
        ctx.fillStyle = '#fff6da'; ctx.fill();
        // reflection smeared down the ice toward the viewer
        ctx.save(); ctx.globalCompositeOperation = 'screen';
        for (let k = 0; k < 5; k++) {
          p.stroke(ctx, { x: base.x + (r() - 0.5) * 7, y: base.y + 4 + k * 9,
            angle: Math.PI / 2, len: 12, width: 4.5 - k * 0.6,
            color: rink.ember, alpha: 0.34 - k * 0.06, bristles: 0, rng: r });
        }
        ctx.restore();
      }
      // ploughed snow drifts scalloping both edges of the sheet:
      // low, blue-shadowed, irregular — a drift line, not a row of eggs
      for (const side of [-1, 1]) {
        for (let x = -6; x <= 104; x += 2.1) {
          const bp = proj(x + (r() - 0.5) * 1.6, side * (10.3 + r() * 0.5));
          const br = (stoneR(x) * 0.42 + 10) * (0.65 + r() * 0.75);
          const bg = ctx.createRadialGradient(bp.x - br * 0.25, bp.y - br * 0.3, 2, bp.x, bp.y, br);
          bg.addColorStop(0, 'rgba(226,240,252,0.95)');
          bg.addColorStop(0.55, 'rgba(168,198,228,0.85)');
          bg.addColorStop(1, css(shade(rink.iceDark, 0.9), 0));
          ctx.save(); ctx.fillStyle = bg;
          ctx.beginPath(); ctx.ellipse(bp.x, bp.y, br, br * 0.30, -0.1, 0, 7); ctx.fill();
          ctx.strokeStyle = css(rink.ember, 0.22); ctx.lineWidth = 1.4;
          ctx.beginPath(); ctx.ellipse(bp.x, bp.y - br * 0.06, br * 0.92, br * 0.26, -0.1, -0.8, 0.4); ctx.stroke();
          ctx.restore();
        }
      }
      // foreground shore rocks framing the bottom corners (near-black)
      for (const [fx, flip] of [[-30, 1], [1150, -1]]) {
        p.fillShape(ctx, c => { c.beginPath(); c.moveTo(fx, H);
            c.lineTo(fx + flip * 60, 392); c.lineTo(fx + flip * 150, 424);
            c.lineTo(fx + flip * 210, H); c.closePath(); },
          { bbox: [Math.min(fx, fx + flip * 210), 400, 220, 80], base: [22, 30, 48],
            light: [70, 92, 128], dark: [8, 12, 24], angle: 0.4, spacing: 8,
            strokeLen: 70, alpha: 0.6, rng: r });
      }
    });
  }

  const layerCache = {};
  function layers(rink) {
    if (!layerCache[rink.key]) {
      layerCache[rink.key] = { sky: skyLayer(rink), mid: midLayer(rink), lane: laneLayer(rink) };
    }
    return layerCache[rink.key];
  }

  // ---- dynamic pieces ---------------------------------------------------
  function drawStone(ctx, s, rink, t, opts = {}) {
    const p = proj(s.x, s.y);
    const r = (opts.r || stoneR(s.x)) * (1 + (s.squash || 0) * 0.13);
    const team = EmberData.TEAMS[s.team] || EmberData.TEAMS.ember;
    // shadow falls away from the ember (lower-left), longer when far
    ctx.save();
    ctx.globalAlpha = 0.34; ctx.fillStyle = '#0a1830';
    ctx.beginPath(); ctx.ellipse(p.x - r * 0.34, p.y + r * 0.52, r * 1.02, r * 0.34, -0.12, 0, 7); ctx.fill();
    ctx.restore();
    // team-colour reflection smeared on the polished ice
    ctx.save(); ctx.globalCompositeOperation = 'screen';
    const refl = ctx.createRadialGradient(p.x, p.y + r * 0.62, 2, p.x, p.y + r * 0.62, r * 1.15);
    refl.addColorStop(0, css(team.handle, 0.34)); refl.addColorStop(1, css(team.handle, 0));
    ctx.fillStyle = refl;
    ctx.beginPath(); ctx.ellipse(p.x, p.y + r * 0.62, r * 1.05, r * 0.4, 0, 0, 7); ctx.fill();
    ctx.restore();
    // granite body with a polished running band
    const g = ctx.createRadialGradient(p.x - r * 0.35, p.y - r * 0.5, r * 0.15, p.x, p.y, r * 1.25);
    g.addColorStop(0, '#aebfd2'); g.addColorStop(0.45, '#6d8099');
    g.addColorStop(0.8, '#3d4e66'); g.addColorStop(1, '#232f44');
    ctx.save();
    ctx.beginPath(); ctx.ellipse(p.x, p.y, r, r * 0.8, 0, 0, 7);
    ctx.fillStyle = g; ctx.fill();
    ctx.clip();
    const rr = P.newRng(5000 + s.id * 37);
    for (let i = 0; i < 26; i++) { // granite speckle + brush arcs
      const a = rr() * Math.PI * 2, d = Math.sqrt(rr()) * r * 0.92;
      ctx.globalAlpha = 0.16 + rr() * 0.3;
      ctx.fillStyle = rr() < 0.5 ? '#e8f2fc' : '#141f31';
      ctx.beginPath(); ctx.ellipse(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d * 0.8,
        1.5 + rr() * r * 0.09, 1 + rr() * r * 0.05, a, 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (let i = 0; i < 7; i++) {
      P.stroke(ctx, { x: p.x - r * 0.8 + rr() * r * 0.5, y: p.y - r * 0.55 + i * r * 0.17,
        angle: -0.1 + rr() * 0.16, len: r * (0.9 + rr() * 0.7), width: r * 0.1,
        color: jitter(rr, [150, 172, 198], 0.12), alpha: 0.22, bristles: 1, rng: rr });
    }
    // warm rim where the ember light catches the upper-right shoulder
    ctx.beginPath(); ctx.ellipse(p.x, p.y, r * 0.97, r * 0.77, 0, -1.25, 0.35);
    ctx.strokeStyle = css(rink.ember, 0.85); ctx.lineWidth = Math.max(2, r * 0.07); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(p.x, p.y, r * 0.99, r * 0.79, 0, 0, 7);
    ctx.strokeStyle = 'rgba(10,18,34,0.65)'; ctx.lineWidth = Math.max(1.6, r * 0.045); ctx.stroke();
    ctx.restore();
    // side wall: dark running band + bright bevel so the stone has height
    ctx.save();
    ctx.beginPath(); ctx.ellipse(p.x, p.y, r * 0.99, r * 0.79, 0, 0.15, Math.PI - 0.15);
    ctx.strokeStyle = 'rgba(12,20,36,0.85)'; ctx.lineWidth = Math.max(3, r * 0.16); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(p.x, p.y - r * 0.1, r * 0.82, r * 0.62, 0, Math.PI * 1.05, Math.PI * 1.95);
    ctx.strokeStyle = 'rgba(240,250,255,0.75)'; ctx.lineWidth = Math.max(1.6, r * 0.045); ctx.stroke();
    // engraved ring on the shoulder
    ctx.beginPath(); ctx.ellipse(p.x, p.y - r * 0.12, r * 0.72, r * 0.54, 0, 0, 7);
    ctx.strokeStyle = 'rgba(16,26,44,0.5)'; ctx.lineWidth = Math.max(1.2, r * 0.03); ctx.stroke();
    ctx.restore();
    // team-colour top disc: team identity must read at 320px
    ctx.save();
    ctx.beginPath(); ctx.ellipse(p.x, p.y - r * 0.16, r * 0.58, r * 0.42, 0, 0, 7);
    const dg = ctx.createRadialGradient(p.x - r * 0.2, p.y - r * 0.34, r * 0.08, p.x, p.y - r * 0.16, r * 0.62);
    dg.addColorStop(0, css(mix(team.handle, [255, 255, 255], 0.5)));
    dg.addColorStop(0.6, css(team.handle));
    dg.addColorStop(1, css(team.handleDark));
    ctx.fillStyle = dg; ctx.fill();
    ctx.strokeStyle = 'rgba(255,246,220,0.55)'; ctx.lineWidth = Math.max(1.2, r * 0.035); ctx.stroke();
    ctx.restore();
    // handle: two posts and a grip, rotating with the stone's spin
    const ha = s.angle || 0;
    const hx = Math.cos(ha), hy = Math.sin(ha) * 0.8;
    const gripY = p.y - r * 0.34;
    ctx.save();
    ctx.lineCap = 'round';
    for (const sgn of [-1, 1]) {
      ctx.strokeStyle = css(team.handleDark); ctx.lineWidth = Math.max(3, r * 0.13);
      ctx.beginPath();
      ctx.moveTo(p.x + hx * r * 0.42 * sgn, p.y - r * 0.18 + hy * r * 0.42 * sgn);
      ctx.lineTo(p.x + hx * r * 0.4 * sgn, gripY + hy * r * 0.4 * sgn);
      ctx.stroke();
    }
    const hg = ctx.createLinearGradient(p.x - hx * r * 0.5, gripY - hy * r * 0.5, p.x + hx * r * 0.5, gripY + hy * r * 0.5);
    hg.addColorStop(0, css(shade(team.handle, 0.7)));
    hg.addColorStop(0.5, css(team.handle));
    hg.addColorStop(1, css(mix(team.handle, [255, 255, 255], 0.45)));
    ctx.strokeStyle = hg; ctx.lineWidth = Math.max(6, r * 0.27);
    ctx.beginPath();
    ctx.moveTo(p.x - hx * r * 0.46, gripY - hy * r * 0.46);
    ctx.lineTo(p.x + hx * r * 0.46, gripY + hy * r * 0.46);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,246,220,0.75)'; ctx.lineWidth = Math.max(1.4, r * 0.05);
    ctx.beginPath();
    ctx.moveTo(p.x - hx * r * 0.4, gripY - hy * r * 0.4 - r * 0.07);
    ctx.lineTo(p.x + hx * r * 0.4, gripY + hy * r * 0.4 - r * 0.07);
    ctx.stroke();
    ctx.restore();
    if (s.flash > 0.02) { // hit-flash
      ctx.save(); ctx.globalAlpha = s.flash * 0.55; ctx.fillStyle = '#fff6da';
      ctx.beginPath(); ctx.ellipse(p.x, p.y, r * 1.04, r * 0.84, 0, 0, 7); ctx.fill(); ctx.restore();
    }
    if (opts.counted) { // scoring stone: pulsing gold ring + tick
      const pulse = 1 + Math.sin(t * 4.5) * 0.05;
      ctx.save(); ctx.strokeStyle = 'rgba(255,205,64,0.98)'; ctx.lineWidth = 4.6;
      ctx.setLineDash([9, 6]); ctx.lineDashOffset = -t * 26;
      ctx.beginPath(); ctx.ellipse(p.x, p.y, r * 1.3 * pulse, r * 1.05 * pulse, 0, 0, 7); ctx.stroke();
      ctx.restore();
    }
    return p;
  }

  // A sweeper: leaning coat, breathing bob, scarf streaming, broom working
  // the ice ahead of the stone. `phase` drives the sweep stroke; `sweep`
  // 0..1 is how hard they are working right now.
  function drawSweeper(ctx, wx, wy, teamKey, t, phase, sweep, rink) {
    const p = proj(wx, wy);
    const team = EmberData.TEAMS[teamKey];
    const h = 52 + stoneR(wx) * 1.55; // figure height in px
    const bob = Math.sin(t * 2.1 + phase) * h * 0.012 * (1 + sweep);
    const lean = 0.16 + sweep * 0.14;
    const hipX = p.x, hipY = p.y - h * 0.46 + bob;
    const shX = hipX + Math.sin(lean) * h * 0.34, shY = hipY - Math.cos(lean) * h * 0.34;
    const headX = shX + h * 0.05, headY = shY - h * 0.13;
    const r = P.newRng(3100 + Math.floor(phase * 100));
    ctx.save();
    ctx.globalAlpha = 0.32; ctx.fillStyle = '#0a1830';
    ctx.beginPath(); ctx.ellipse(p.x - h * 0.1, p.y + 3, h * 0.34, h * 0.075, -0.1, 0, 7); ctx.fill();
    ctx.restore();
    // legs, stepping in place as they shuffle alongside
    ctx.save(); ctx.lineCap = 'round';
    for (const sgn of [-1, 1]) {
      const step = Math.sin(t * (3 + sweep * 5) + phase + (sgn > 0 ? Math.PI : 0)) * h * 0.09;
      const footX = p.x + step + sgn * h * 0.05, footY = p.y - Math.max(0, Math.cos(t * 6 + phase + sgn)) * h * 0.02;
      ctx.strokeStyle = css(shade(team.coatDark, 0.75)); ctx.lineWidth = h * 0.085;
      ctx.beginPath(); ctx.moveTo(hipX, hipY);
      ctx.lineTo((hipX + footX) / 2 + h * 0.06, (hipY + footY) / 2); ctx.lineTo(footX, footY); ctx.stroke();
      ctx.strokeStyle = '#1c2436'; ctx.lineWidth = h * 0.06;
      ctx.beginPath(); ctx.moveTo(footX - h * 0.03, footY); ctx.lineTo(footX + h * 0.11, footY); ctx.stroke();
    }
    ctx.restore();
    // coat: painterly trapezoid with fur hem and belt
    const coatPath = c => { c.beginPath();
      c.moveTo(shX - h * 0.15, shY); c.lineTo(shX + h * 0.16, shY + h * 0.02);
      c.lineTo(hipX + h * 0.2, hipY + h * 0.13); c.lineTo(hipX - h * 0.21, hipY + h * 0.12);
      c.closePath(); };
    P.fillShape(ctx, coatPath,
      { bbox: [hipX - h * 0.24, shY - 4, h * 0.48, h * 0.55], base: team.coat,
        light: mix(team.coat, [255, 224, 180], 0.38), dark: shade(team.coatDark, 0.62),
        angle: 1.25, spacing: Math.max(4, h * 0.055), strokeLen: h * 0.34,
        alpha: 0.55, rng: r });
    ctx.save();
    ctx.strokeStyle = css([246, 238, 224], 0.9); ctx.lineWidth = h * 0.045; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(hipX - h * 0.2, hipY + h * 0.12); ctx.lineTo(hipX + h * 0.19, hipY + h * 0.13); ctx.stroke();
    ctx.strokeStyle = css(shade(team.coatDark, 0.7)); ctx.lineWidth = h * 0.05;
    ctx.beginPath(); ctx.moveTo(hipX - h * 0.16, hipY - h * 0.02); ctx.lineTo(hipX + h * 0.17, hipY - h * 0.01); ctx.stroke();
    // v2 coat craft: shaded side panel, zipper, chest stripe, pockets,
    // brass belt buckle, fur collar — a person in kit, not a trapezoid
    ctx.fillStyle = css(shade(team.coatDark, 0.8), 0.55);
    ctx.beginPath();
    ctx.moveTo(shX - h * 0.15, shY); ctx.lineTo(shX - h * 0.03, shY + h * 0.02);
    ctx.lineTo(hipX - h * 0.06, hipY + h * 0.12); ctx.lineTo(hipX - h * 0.21, hipY + h * 0.12);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = css([255, 246, 220], 0.85); ctx.lineWidth = Math.max(1.4, h * 0.022);
    ctx.setLineDash([h * 0.035, h * 0.03]);
    ctx.beginPath(); ctx.moveTo(shX + h * 0.045, shY + h * 0.05);
    ctx.lineTo(hipX + h * 0.05, hipY + h * 0.11); ctx.stroke(); ctx.setLineDash([]);
    ctx.strokeStyle = css(team.scarf, 0.95); ctx.lineWidth = h * 0.04;
    ctx.beginPath(); ctx.moveTo(shX - h * 0.12, shY + h * 0.17);
    ctx.lineTo(shX + h * 0.15, shY + h * 0.19); ctx.stroke();
    ctx.fillStyle = css(shade(team.coatDark, 0.75));
    ctx.beginPath(); ctx.roundRect(hipX - h * 0.15, hipY + h * 0.035, h * 0.1, h * 0.075, 3); ctx.fill();
    ctx.beginPath(); ctx.roundRect(hipX + h * 0.08, hipY + h * 0.04, h * 0.1, h * 0.075, 3); ctx.fill();
    ctx.fillStyle = '#ffd24d';
    ctx.beginPath(); ctx.roundRect(hipX - h * 0.015, hipY - h * 0.045, h * 0.07, h * 0.055, 2); ctx.fill();
    ctx.fillStyle = css([246, 238, 224]);
    ctx.beginPath(); ctx.ellipse(shX + h * 0.01, shY + h * 0.015, h * 0.15, h * 0.055, 0.12, 0, 7); ctx.fill();
    ctx.restore();
    // scarf streaming behind, animated
    ctx.save(); ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) {
      const sway = Math.sin(t * 5.2 + phase + i * 1.3) * h * 0.05;
      ctx.strokeStyle = css(mix(team.scarf, team.coat, i * 0.25), 0.92);
      ctx.lineWidth = h * (0.07 - i * 0.014);
      ctx.beginPath(); ctx.moveTo(shX - h * 0.06, shY + h * 0.03);
      ctx.quadraticCurveTo(shX - h * 0.3, shY + h * 0.02 + sway,
        shX - h * (0.46 + i * 0.05), shY + h * 0.1 + sway * 1.8 + i * h * 0.035);
      ctx.stroke();
    }
    // scarf stripes + fringe tassels whipping in the wind
    const sway0 = Math.sin(t * 5.2 + phase) * h * 0.05;
    ctx.strokeStyle = css(team.coatDark, 0.9); ctx.lineWidth = h * 0.028;
    for (const u of [0.35, 0.62, 0.88]) {
      const sx2 = shX - h * (0.06 + u * 0.4), sy2 = shY + h * (0.03 + u * 0.07) + sway0 * u * 1.6;
      ctx.beginPath(); ctx.moveTo(sx2, sy2 - h * 0.035); ctx.lineTo(sx2 - h * 0.02, sy2 + h * 0.035); ctx.stroke();
    }
    ctx.strokeStyle = css(team.scarf); ctx.lineWidth = Math.max(1.3, h * 0.02);
    for (let k = 0; k < 4; k++) {
      const fx = shX - h * 0.47, fy = shY + h * 0.1 + sway0 * 1.8 + (k - 1.5) * h * 0.03;
      ctx.beginPath(); ctx.moveTo(fx, fy);
      ctx.lineTo(fx - h * 0.07, fy + Math.sin(t * 9 + k * 2 + phase) * h * 0.03); ctx.stroke();
    }
    ctx.restore();
    // broom: handle from hands to ice ahead, head scrubbing side to side
    const scrub = Math.sin(t * (7 + sweep * 9) + phase * 2) * h * (0.05 + sweep * 0.13);
    const brushX = p.x + h * 0.52, brushY = p.y + scrub * 0.4;
    const gripTopX = shX + h * 0.1, gripTopY = shY + h * 0.16;
    const gripLowX = shX + h * 0.3, gripLowY = shY + h * 0.34;
    ctx.save(); ctx.lineCap = 'round';
    ctx.strokeStyle = '#7a5230'; ctx.lineWidth = h * 0.04;
    ctx.beginPath(); ctx.moveTo(gripTopX - h * 0.06, gripTopY - h * 0.08);
    ctx.lineTo(brushX, brushY - h * 0.05); ctx.stroke();
    // arms to the grips
    ctx.strokeStyle = css(team.coatDark); ctx.lineWidth = h * 0.075;
    ctx.beginPath(); ctx.moveTo(shX, shY + h * 0.04); ctx.lineTo(gripTopX, gripTopY); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(shX + h * 0.05, shY + h * 0.07); ctx.lineTo(gripLowX, gripLowY); ctx.stroke();
    // mittens gripping the handle, fur cuffs
    for (const [gx, gy] of [[gripTopX, gripTopY], [gripLowX, gripLowY]]) {
      ctx.fillStyle = css([246, 238, 224]);
      ctx.beginPath(); ctx.arc(gx - h * 0.035, gy - h * 0.01, h * 0.052, 0, 7); ctx.fill();
      ctx.fillStyle = css(team.coatDark);
      ctx.beginPath(); ctx.arc(gx, gy, h * 0.05, 0, 7); ctx.fill();
      ctx.fillStyle = css(mix(team.coat, [255, 220, 170], 0.35));
      ctx.beginPath(); ctx.arc(gx + h * 0.015, gy - h * 0.018, h * 0.022, 0, 7); ctx.fill();
    }
    // scrub motion arcs + melt sparks flying off the brush
    if (sweep > 0.2) {
      ctx.strokeStyle = css([255, 210, 130], 0.55 * sweep); ctx.lineWidth = 2.4;
      for (let k = 0; k < 3; k++) {
        ctx.beginPath();
        ctx.ellipse(brushX, brushY, h * (0.2 + k * 0.09), h * (0.07 + k * 0.035),
          0, Math.PI * (0.15 + 0.1 * Math.sin(t * 8 + k)), Math.PI * 0.85);
        ctx.stroke();
      }
      ctx.save(); ctx.globalCompositeOperation = 'screen';
      for (let k = 0; k < 7; k++) {
        const a = t * 11 + k * 2.4 + phase, d = h * (0.12 + 0.1 * ((k * 37) % 5) / 5);
        ctx.globalAlpha = 0.5 + 0.5 * Math.sin(a * 2);
        ctx.fillStyle = '#ffe9b0';
        ctx.beginPath(); ctx.arc(brushX + Math.cos(a) * d, brushY - Math.abs(Math.sin(a)) * h * 0.14,
          1.8 + (k % 3), 0, 7); ctx.fill();
      }
      ctx.restore();
    }
    // brush head: wide pad with bristle streaks, glowing when melting
    if (sweep > 0.25) P.glow(ctx, brushX, brushY, h * 0.42, rink.ember, 0.4 * sweep);
    ctx.translate(brushX, brushY); ctx.rotate(-0.14 + scrub * 0.004);
    const bw = h * 0.34, bh = h * 0.09;
    const bg = ctx.createLinearGradient(-bw / 2, 0, bw / 2, 0);
    bg.addColorStop(0, css(team.handleDark)); bg.addColorStop(0.5, css(team.handle));
    bg.addColorStop(1, css(mix(team.handle, [255, 255, 255], 0.4)));
    ctx.fillStyle = bg;
    ctx.beginPath(); ctx.roundRect(-bw / 2, -bh, bw, bh, bh * 0.4); ctx.fill();
    ctx.strokeStyle = css([240, 226, 196], 0.9); ctx.lineWidth = 1.6;
    for (let i = 0; i < 11; i++) {
      const bx = -bw / 2 + (i / 10) * bw;
      ctx.beginPath(); ctx.moveTo(bx, 0); ctx.lineTo(bx + scrub * 0.12, bh * 0.75); ctx.stroke();
    }
    ctx.restore();
    // head + hat with earflaps, face turned toward the house.
    // v2 face: profile nose, brow, eye glint, cheek flush, grin, hair
    // tuft, and a breath puff in the cold air (animated, phase-offset).
    ctx.save();
    const skinG = ctx.createRadialGradient(headX - h * 0.03, headY - h * 0.04, 2, headX, headY, h * 0.13);
    skinG.addColorStop(0, css(mix(team.skin, [255, 255, 255], 0.35)));
    skinG.addColorStop(1, css(shade(team.skin, 0.82)));
    ctx.fillStyle = skinG;
    ctx.beginPath(); ctx.arc(headX, headY, h * 0.108, 0, 7); ctx.fill();
    // nose profile pointing at the house
    ctx.beginPath();
    ctx.moveTo(headX + h * 0.085, headY - h * 0.01);
    ctx.lineTo(headX + h * 0.135, headY + h * 0.025);
    ctx.lineTo(headX + h * 0.082, headY + h * 0.045);
    ctx.closePath(); ctx.fill();
    // cheek flush + grin + brow + eye with glint
    ctx.fillStyle = 'rgba(230,110,80,0.5)';
    ctx.beginPath(); ctx.arc(headX + h * 0.055, headY + h * 0.038, h * 0.034, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(110,55,35,0.9)'; ctx.lineWidth = Math.max(1.4, h * 0.02); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(headX + h * 0.055, headY + h * 0.045, h * 0.032, 0.25, 1.5); ctx.stroke();
    ctx.strokeStyle = '#3a2a20'; ctx.lineWidth = Math.max(1.8, h * 0.028);
    ctx.beginPath(); ctx.moveTo(headX + h * 0.02, headY - h * 0.045);
    ctx.lineTo(headX + h * 0.075, headY - h * 0.055); ctx.stroke();
    ctx.fillStyle = '#20242e';
    ctx.beginPath(); ctx.arc(headX + h * 0.052, headY - h * 0.018, h * 0.018, 0, 7); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(headX + h * 0.058, headY - h * 0.025, h * 0.007, 0, 7); ctx.fill();
    // hair tuft under the hat band
    ctx.strokeStyle = phase > 1.5 ? '#5a3a22' : '#2c2018';
    ctx.lineWidth = Math.max(2, h * 0.035);
    ctx.beginPath(); ctx.moveTo(headX - h * 0.07, headY - h * 0.03);
    ctx.quadraticCurveTo(headX - h * 0.1, headY + h * 0.05, headX - h * 0.075, headY + h * 0.1); ctx.stroke();
    // breath puff: grows, drifts back, fades — alive in the cold
    const breath = ((t * 0.55 + phase * 0.37) % 1);
    if (breath < 0.75) {
      ctx.save();
      ctx.globalAlpha = 0.34 * (1 - breath / 0.75);
      ctx.fillStyle = '#eef7ff';
      const bx2 = headX + h * (0.14 + breath * 0.22), by2 = headY + h * (0.05 - breath * 0.08);
      ctx.beginPath(); ctx.arc(bx2, by2, h * (0.03 + breath * 0.075), 0, 7); ctx.fill();
      ctx.beginPath(); ctx.arc(bx2 + h * 0.05, by2 - h * 0.02, h * (0.02 + breath * 0.05), 0, 7); ctx.fill();
      ctx.restore();
    }
    const hatG = ctx.createLinearGradient(headX - h * 0.12, headY, headX + h * 0.12, headY);
    hatG.addColorStop(0, css(team.coatDark)); hatG.addColorStop(1, css(mix(team.coat, [255, 220, 170], 0.4)));
    ctx.fillStyle = hatG;
    ctx.beginPath(); ctx.arc(headX, headY - h * 0.02, h * 0.12, Math.PI * 0.95, Math.PI * 2.05); ctx.fill();
    ctx.beginPath(); ctx.roundRect(headX - h * 0.135, headY - h * 0.045, h * 0.27, h * 0.05, h * 0.02); ctx.fill();
    ctx.fillStyle = css([246, 238, 224]);
    ctx.beginPath(); ctx.arc(headX - h * 0.01, headY - h * 0.145, h * 0.042, 0, 7); ctx.fill();
    // fur band + earflaps with ties
    ctx.beginPath(); ctx.roundRect(headX - h * 0.14, headY - h * 0.052, h * 0.28, h * 0.038, h * 0.018); ctx.fill();
    ctx.fillStyle = css(team.coatDark);
    ctx.beginPath(); ctx.roundRect(headX - h * 0.145, headY - h * 0.03, h * 0.055, h * 0.11, h * 0.02); ctx.fill();
    ctx.strokeStyle = css(team.scarf); ctx.lineWidth = Math.max(1.3, h * 0.018);
    ctx.beginPath(); ctx.moveTo(headX - h * 0.12, headY + h * 0.08);
    ctx.quadraticCurveTo(headX - h * 0.14, headY + h * 0.14, headX - h * 0.1, headY + h * 0.17); ctx.stroke();
    // warm rim on the house side of the figure
    ctx.strokeStyle = css(rink.ember, 0.65); ctx.lineWidth = 2.2; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(shX + h * 0.15, shY); ctx.lineTo(hipX + h * 0.19, hipY + h * 0.12); ctx.stroke();
    ctx.restore();
    return { brushX, brushY, headX, headY, h };
  }

  // The melt trail: a glowing liquid road. Drawn as layered ribbons —
  // wide soft heat, bright core, white-hot centre where freshest.
  function drawMeltTrail(ctx, cells, rink, t) {
    if (cells.length < 2) return;
    // v3: a cracked glowing river, not an orange hose. Irregular width,
    // dark wet stain + jagged crust shards on both banks, branching lava
    // cracks, broken white-hot core segments, steam + sparks above it.
    const pts = cells.map((c, i) => {
      const p = proj(c.x, c.y);
      const wob = 0.58 + 0.55 * Math.abs(Math.sin(i * 0.55)) + 0.22 * Math.sin(i * 1.7 + t * 2);
      return { x: p.x, y: p.y + stoneR(c.x) * 0.16, r: stoneR(c.x), heat: c.heat, wob, i };
    });
    ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const ribbon = (wMul, col, aMul, comp, broken) => {
      ctx.globalCompositeOperation = comp;
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i];
        if (Math.hypot(cells[i].x - cells[i-1].x, cells[i].y - cells[i-1].y) > 3.2) continue;
        const heat = Math.min(a.heat, b.heat);
        if (heat < 0.03) continue;
        if (broken && (i % 7 === 3 || i % 11 === 6)) continue; // gaps in the core
        const flicker = 0.88 + 0.12 * Math.sin(t * 9 + i * 0.7);
        ctx.strokeStyle = css(col, aMul * heat * flicker);
        ctx.lineWidth = Math.max(2, b.r * 0.44 * wMul * b.wob) * (0.4 + heat * 0.7);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
    };
    ribbon(2.5, [16, 34, 58], 0.34, 'source-over');   // dark wet-ice stain
    ribbon(1.5, [52, 20, 8], 0.55, 'source-over');    // scorched crust edge
    ribbon(1.05, [196, 62, 6], 0.62, 'source-over');  // deep lava
    ribbon(0.68, [255, 104, 14], 0.66, 'source-over');
    ribbon(0.38, [255, 176, 48], 0.85, 'screen');
    ribbon(0.17, [255, 244, 210], 0.95, 'screen', true); // broken white-hot core
    // jagged crust shards + branching cracks off both banks
    ctx.globalCompositeOperation = 'source-over';
    for (let i = 2; i < pts.length; i += 2) {
      const b = pts[i]; if (b.heat < 0.15) continue;
      const rr = P.newRng(7000 + i * 13);
      for (const sgn of [-1, 1]) {
        const ex = b.x + (rr() - 0.5) * 8, ey = b.y + sgn * b.r * 0.30 * b.wob;
        const sr = 4 + rr() * b.r * 0.22;
        ctx.save(); ctx.globalAlpha = 0.55 * b.heat;
        ctx.fillStyle = rr() < 0.5 ? '#2a1408' : '#eaf6ff';
        ctx.beginPath();
        ctx.moveTo(ex - sr, ey + sr * 0.3); ctx.lineTo(ex, ey - sr * 0.6);
        ctx.lineTo(ex + sr, ey + sr * 0.25); ctx.closePath(); ctx.fill();
        ctx.restore();
        if (i % 4 === 0) crack(ctx, ex, ey, sgn > 0 ? 1.1 : -1.1, 22 + rr() * 40,
          [255, 140, 40], 0.55 * b.heat, rr);
      }
    }
    // bubbling beads, steam puffs and sparks rising off the river
    ctx.globalCompositeOperation = 'screen';
    for (let i = 2; i < pts.length; i += 3) {
      const b = pts[i]; if (b.heat < 0.25) continue;
      const bub = 0.5 + 0.5 * Math.sin(t * 7 + i * 1.35);
      ctx.globalAlpha = 0.35 + bub * 0.5;
      ctx.fillStyle = bub > 0.72 ? '#fff6da' : '#ffb03a';
      ctx.beginPath();
      ctx.arc(b.x + Math.sin(i * 2.7) * 6, b.y, (2 + bub * 3.6) * (b.r / 44), 0, 7);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    for (let i = 3; i < pts.length; i += 5) {
      const b = pts[i]; if (b.heat < 0.3) continue;
      const u = ((t * 0.5 + i * 0.137) % 1);
      ctx.save(); ctx.globalAlpha = 0.26 * (1 - u) * b.heat;
      ctx.fillStyle = '#eef7ff';
      ctx.beginPath();
      ctx.arc(b.x + Math.sin(i * 3.1 + t) * 7 - u * 14, b.y - 6 - u * 34,
        5 + u * 13, 0, 7);
      ctx.fill(); ctx.restore();
      const sa = t * 6 + i * 2.3;
      ctx.save(); ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = 0.75 * b.heat; ctx.fillStyle = '#ffe9b0';
      ctx.beginPath();
      ctx.arc(b.x + Math.cos(sa) * 9, b.y - 4 - Math.abs(Math.sin(sa)) * 16, 1.9, 0, 7);
      ctx.fill(); ctx.restore();
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  function drawAimPath(ctx, path, rink, t, valid) {
    if (!path || path.length < 2) return;
    ctx.save();
    for (let i = 2; i < path.length; i += 2) {
      const p = proj(path[i].x, path[i].y);
      const u = i / path.length;
      const pulse = 0.55 + 0.45 * Math.sin(t * 6 - i * 0.55);
      ctx.globalAlpha = (0.25 + u * 0.65) * pulse;
      ctx.fillStyle = valid ? '#ffd98a' : '#ff7a5c';
      ctx.beginPath(); ctx.ellipse(p.x, p.y, 3 + u * 5, 2 + u * 3, 0, 0, 7); ctx.fill();
    }
    const end = proj(path[path.length - 1].x, path[path.length - 1].y);
    ctx.globalAlpha = 0.95; ctx.strokeStyle = valid ? '#ffd98a' : '#ff7a5c'; ctx.lineWidth = 2.6;
    ctx.setLineDash([7, 6]); ctx.lineDashOffset = -t * 30;
    ctx.beginPath(); ctx.ellipse(end.x, end.y, stoneR(path[path.length - 1].x) * 1.05,
      stoneR(path[path.length - 1].x) * 0.84, 0, 0, 7); ctx.stroke();
    ctx.restore();
  }

  function drawCrackBurst(ctx, bursts, rink) {
    for (const b of bursts) {
      const p = proj(b.x, b.y);
      const r = P.newRng(b.seed);
      const grow = Math.min(1, b.age * 3.2);
      ctx.save(); ctx.globalAlpha = Math.max(0, 1 - b.age / 2.4);
      for (let i = 0; i < 9; i++) {
        crack(ctx, p.x, p.y, (i / 9) * Math.PI * 2 + r() * 0.5,
          (34 + r() * 64) * grow * b.power, [255, 190, 110], 0.85, r);
      }
      ctx.restore();
    }
  }

  // ---- particles & floating text ---------------------------------------
  function makeParticles() { return { list: [] }; }
  function spawn(ps, kind, x, y, n, opts = {}) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = (opts.speed || 60) * (0.3 + Math.random());
      ps.list.push({
        kind, x: x + (Math.random() - 0.5) * (opts.spread || 8),
        y: y + (Math.random() - 0.5) * (opts.spread || 6),
        vx: Math.cos(a) * sp + (opts.vx || 0), vy: Math.sin(a) * sp * 0.6 + (opts.vy || 0),
        life: 0, max: (opts.life || 0.8) * (0.6 + Math.random() * 0.8),
        size: (opts.size || 3) * (0.6 + Math.random() * 0.9),
      });
    }
    if (ps.list.length > 700) ps.list.splice(0, ps.list.length - 700);
  }
  function stepParticles(ctx, ps, dt, rink) {
    ps.list = ps.list.filter(p => (p.life += dt) < p.max);
    for (const p of ps.list) {
      const u = p.life / p.max;
      if (p.kind === 'steam') { p.vy -= 26 * dt; p.vx *= 0.985; }
      else if (p.kind === 'chip') { p.vy += 190 * dt; }
      else if (p.kind === 'ember') { p.vy -= 34 * dt; p.vx += Math.sin(p.life * 7 + p.y) * 22 * dt; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      ctx.save();
      if (p.kind === 'steam') {
        ctx.globalAlpha = 0.30 * (1 - u);
        ctx.fillStyle = '#eef7ff';
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (1 + u * 2.4), 0, 7); ctx.fill();
      } else if (p.kind === 'ember') {
        ctx.globalCompositeOperation = 'screen';
        P.glow(ctx, p.x, p.y, p.size * 4, rink.ember, 0.5 * (1 - u));
        ctx.globalAlpha = 1 - u; ctx.fillStyle = '#ffe9b0';
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * 0.55, 0, 7); ctx.fill();
      } else { // ice chips
        ctx.globalAlpha = 1 - u * 0.7; ctx.fillStyle = '#dff2ff';
        ctx.translate(p.x, p.y); ctx.rotate(p.life * 9 + p.size);
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      }
      ctx.restore();
    }
  }

  function drawFloaters(ctx, floaters, dt) {
    for (const f of floaters) {
      f.age += dt;
      const u = f.age / f.max;
      if (u >= 1) continue;
      const pop = u < 0.16 ? 0.6 + (u / 0.16) * 0.55 : 1.15 - Math.min(0.15, (u - 0.16) * 0.4);
      ctx.save();
      ctx.translate(f.x, f.y - u * 44);
      ctx.scale(pop, pop);
      ctx.globalAlpha = u > 0.72 ? 1 - (u - 0.72) / 0.28 : 1;
      ctx.font = `900 ${f.size || 30}px 'Arial Black', Arial, sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(16,10,26,0.85)';
      ctx.strokeText(f.text, 0, 0);
      ctx.fillStyle = f.color || '#ffd98a';
      ctx.fillText(f.text, 0, 0);
      ctx.restore();
    }
    return floaters.filter(f => f.age < f.max);
  }

  function drawSnow(ctx, t, n = 90) {
    const r = P.newRng(2024);
    ctx.save(); ctx.fillStyle = '#ffffff';
    for (let i = 0; i < n; i++) {
      const x0 = r() * W, y0 = r() * H, sp = 14 + r() * 30, ph = r() * 6.28;
      const x = (x0 + t * 9 + Math.sin(t * 0.9 + ph) * 14 + W) % W;
      const y = (y0 + t * sp) % H;
      ctx.globalAlpha = 0.14 + r() * 0.4;
      ctx.beginPath(); ctx.arc(x, y, 0.9 + r() * 1.9, 0, 7); ctx.fill();
    }
    ctx.restore();
  }

  // ---- HUD primitives ----------------------------------------------------
  function panel(ctx, x, y, w, h, opts = {}) {
    ctx.save();
    ctx.beginPath(); ctx.roundRect(x, y, w, h, opts.radius ?? 9);
    const g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, opts.top || 'rgba(14,20,38,0.42)');
    g.addColorStop(1, opts.bottom || 'rgba(8,12,26,0.5)');
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = opts.border || 'rgba(255,190,110,0.28)';
    ctx.lineWidth = 1.4; ctx.stroke();
    ctx.restore();
  }
  function text(ctx, str, x, y, size, color, opts = {}) {
    ctx.save();
    ctx.font = `${opts.weight || 800} ${size}px ${opts.font || "'Arial Black', Arial, sans-serif"}`;
    ctx.textAlign = opts.align || 'left';
    ctx.textBaseline = opts.baseline || 'alphabetic';
    if (opts.shadow !== false) {
      ctx.shadowColor = 'rgba(4,6,16,0.8)'; ctx.shadowBlur = 4; ctx.shadowOffsetY = 2;
    }
    ctx.fillStyle = color;
    ctx.fillText(str, x, y);
    ctx.restore();
  }
  function hammerIcon(ctx, x, y, s, color) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(-0.6);
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.roundRect(-s * 0.55, -s * 0.34, s * 1.1, s * 0.42, s * 0.1); ctx.fill();
    ctx.fillStyle = '#a4713e';
    ctx.beginPath(); ctx.roundRect(-s * 0.11, -s * 0.05, s * 0.22, s * 0.95, s * 0.08); ctx.fill();
    ctx.restore();
  }

  return {
    W, H, P, proj, stoneR, TEE, RING_RX, RING_RY, layers, auroraRibbons,
    drawStone, drawSweeper, drawMeltTrail, drawAimPath, drawCrackBurst,
    makeParticles, spawn, stepParticles, drawFloaters, drawSnow,
    panel, text, hammerIcon, crack,
  };
})();
