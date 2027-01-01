// game.js — EMBERICE match logic, AI skip, input, HUD and demo scenes.
//
// A match is 8 ends (plus an extra end if tied) against a named AI skip
// from the tournament ladder. Each end: 8 stones per team thrown in
// alternation, hammer team throws last. The player calls one of four
// shots (draw / guard / takeout / freeze), sets aim, power and handle
// (spin), releases, then sweeps: holding sweep melts a glowing road in
// front of the stone, cutting friction and curl while it lasts.
//
// The AI does not cheat with canned outcomes: it enumerates candidate
// deliveries, runs each through the real physics on a cloned sheet,
// scores the resulting board, and picks the best — then applies an aim
// error scaled by the skip's skill. The aim-preview ghost the player
// sees uses the same simulation, so preview and physics agree.
'use strict';

(() => {
  const cv = document.getElementById('game');
  const ctx = cv.getContext('2d');
  const A = EmberArt, D = EmberData, PH = CurlPhysics, SND = EmberSound;
  const W = A.W, H = A.H;
  const params = new URLSearchParams(location.search);
  const shotScene = params.get('shot');

  const G = {
    mode: 'menu',           // menu | aim | sliding | aiThink | endScore | matchOver | demo
    demo: false, scene: null,
    rinkIdx: 0, skipIdx: 0, unlocked: 1,
    end: 1, endsTotal: 8, extraEnd: false,
    hammer: 'ember', turn: 'ember',
    score: { ember: 0, frost: 0 },
    endScores: [],          // [{ember, frost}] per finished end
    stones: [], left: { ember: 8, frost: 8 },
    shot: 'draw', aimY: 0, power: 0.52, spin: 0.65,
    sweeping: false, sweepHeat: 0,
    melt: PH.makeMelt(), particles: A.makeParticles(),
    floaters: [], bursts: [], buttons: [],
    time: 0, shake: 0, speedMul: 1, muted: false,
    delivered: null,        // stone currently sliding (the thrown one)
    aiTimer: 0, aiPlan: null, phaseTimer: 0,
    preview: null, previewKey: '',
    lastPath: [], replayT: -1,
    banner: '', bannerT: 0,
    callTitle: 'SKIP’S CALL', callBody: '', callSub: '',
    mouse: { x: -99, y: -99, down: false }, hoverId: null,
    countedIds: [], lastScore: null, winner: null,
    sweepers: [],           // [{team, phase, x, y, sweep}]
    demoHero: null, message: '',
    stats: { takeouts: 0, buttons: 0, sweeps: 0, steals: 0 },
  };

  try {
    G.unlocked = Math.max(1, Math.min(D.SKIPS.length,
      parseInt(localStorage.getItem('emberice-unlocked') || '1', 10) || 1));
  } catch (e) { /* private mode: ladder just doesn't persist */ }

  const rink = () => D.RINKS[G.rinkIdx];
  const skip = () => D.SKIPS[G.skipIdx];
  const other = t => (t === 'ember' ? 'frost' : 'ember');
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;

  function banner(text, secs = 2.6) { G.banner = text; G.bannerT = secs; }
  function floater(text, wx, wy, color, size = 32) {
    const p = A.proj(wx, wy);
    G.floaters.push({ text, x: p.x, y: p.y - 34, age: 0, max: 1.9, color, size });
  }
  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

  // ---------- match flow --------------------------------------------------
  function startMatch(skipIdx) {
    G.skipIdx = skipIdx;
    G.rinkIdx = skip().rink;
    G.score = { ember: 0, frost: 0 };
    G.endScores = [];
    G.end = 1; G.extraEnd = false;
    G.hammer = 'ember';
    G.winner = null;
    G.stats = { takeouts: 0, buttons: 0, sweeps: 0, steals: 0 };
    banner(`${skip().name} — ${rink().name}`, 3);
    startEnd();
  }

  function startEnd() {
    G.stones = [];
    G.left = { ember: 8, frost: 8 };
    G.melt = PH.makeMelt();
    G.countedIds = [];
    G.lastScore = null;
    G.delivered = null;
    G.turn = other(G.hammer); // hammer throws last
    banner(G.extraEnd ? 'EXTRA END — WINNER TAKES THE MATCH'
      : `END ${G.end} · ${D.TEAMS[G.hammer].name} HAS THE HAMMER`, 2.8);
    nextTurn();
  }

  function suggestCall() {
    // The skip's card reads the board like a real skip would.
    const rivalBest = bestStone('frost'), ownBest = bestStone('ember');
    if (rivalBest && PH.distToTee(rivalBest) < 3.4 && (!ownBest || PH.distToTee(ownBest) > PH.distToTee(rivalBest))) {
      G.callTitle = 'SKIP’S CALL — TAKEOUT';
      G.callBody = `Blast the frost stone at ${PH.distToTee(rivalBest).toFixed(1)} from the button.`;
      G.callSub = 'Heavy weight. Sweep only to hold the line.';
      return 'takeout';
    }
    if (ownBest && PH.distToTee(ownBest) < 2.6) {
      G.callTitle = 'SKIP’S CALL — GUARD';
      G.callBody = 'You are shot stone. Park a guard in front of it.';
      G.callSub = 'Light weight, curl it behind cover.';
      return 'guard';
    }
    if (rivalBest && PH.distToTee(rivalBest) < 5.2) {
      G.callTitle = 'SKIP’S CALL — FREEZE';
      G.callBody = 'Freeze onto their stone and steal the point.';
      G.callSub = 'Draw weight, dead straight finish.';
      return 'freeze';
    }
    G.callTitle = 'SKIP’S CALL — DRAW';
    G.callBody = 'Draw to the button, over the ember heart.';
    G.callSub = 'Sweep melts the road: +carry, −curl.';
    return 'draw';
  }

  function bestStone(team) {
    let best = null;
    for (const s of G.stones) {
      if (s.team !== team || s.removed || !PH.inHouse(s)) continue;
      if (!best || PH.distToTee(s) < PH.distToTee(best)) best = s;
    }
    return best;
  }

  function setShot(shotKey, keepAim = false) {
    G.shot = shotKey;
    G.power = D.SHOTS[shotKey].power;
    const rivalBest = bestStone('frost');
    if (!keepAim) {
      if ((shotKey === 'takeout' || shotKey === 'freeze') && rivalBest) {
        G.aimY = clamp(rivalBest.y - Math.sign(G.spin || 1) * 1.1, -7, 7);
      } else if (shotKey === 'guard') {
        const own = bestStone('ember');
        G.aimY = own ? clamp(own.y, -4, 4) : 2.0;
      } else G.aimY = -Math.sign(G.spin || 1) * 0.9;
    }
    G.previewKey = '';
  }

  function nextTurn() {
    if (G.left.ember === 0 && G.left.frost === 0) return scorePhase();
    if (G.left[G.turn] === 0) G.turn = other(G.turn);
    G.delivered = null;
    G.sweeping = false;
    if (G.turn === 'ember') {
      G.mode = 'aim';
      setShot(suggestCall());
    } else {
      G.mode = 'aiThink';
      G.aiTimer = 1.15;
      G.aiPlan = null;
      G.callTitle = `${skip().name} IS READING THE ICE`;
      G.callBody = skip().line;
      G.callSub = `${G.left.frost} frost stones left this end.`;
    }
  }

  function deliverStone(team, shot, aimY, power, spin) {
    const stone = PH.makeStone(team, PH.SHEET.hackX, 0);
    PH.deliver(stone, shot, aimY, power, spin);
    G.stones.push(stone);
    G.left[team]--;
    G.delivered = stone;
    G.mode = 'sliding';
    G.lastPath = [{ x: stone.x, y: stone.y }];
    G.replayT = -1;
    placeSweepers(team, stone);
    SND.release();
    return stone;
  }

  function placeSweepers(team, stone) {
    G.sweepers = [
      { team, phase: 0.0, x: stone.x + 2.6, y: stone.y - 2.5, sweep: 0 },
      { team, phase: 2.2, x: stone.x + 4.4, y: stone.y + 2.5, sweep: 0 },
    ];
  }

  function finishSlide() {
    const thrown = G.delivered;
    // Remove stones out of play; a delivered stone that never crossed the
    // hog line is hogged and comes off.
    for (const s of G.stones) {
      if (s.removed) continue;
      if (Math.abs(s.y) > PH.SHEET.halfWidth + PH.SHEET.stoneR
        || s.x > PH.SHEET.backX + PH.SHEET.stoneR) s.removed = true;
    }
    if (thrown && !thrown.removed && thrown.x < PH.SHEET.hogX) {
      thrown.removed = true;
      floater(pick(D.CALLOUTS.hogged), thrown.x, thrown.y, '#bfe3ff', 28);
    }
    if (thrown && thrown.team === 'ember' && !thrown.removed) {
      const d = PH.distToTee(thrown);
      if (d < 1.35) { floater(pick(D.CALLOUTS.button), thrown.x, thrown.y, '#ffd24d', 34); G.stats.buttons++; SND.score(2); }
      else if (G.shot === 'guard' && thrown.x > PH.SHEET.hogX && thrown.x < PH.SHEET.teeX - 4) {
        floater(pick(D.CALLOUTS.guard), thrown.x, thrown.y, '#bfe3ff', 28);
      }
    }
    G.stones = G.stones.filter(s => !s.removed);
    G.turn = other(G.turn);
    nextTurn();
  }

  function scorePhase() {
    const result = PH.scoreEnd(G.stones);
    G.lastScore = result;
    G.countedIds = result.counted;
    G.mode = 'endScore';
    G.phaseTimer = 4.2;
    const row = { ember: 0, frost: 0 };
    if (result.team) {
      row[result.team] = result.points;
      G.score[result.team] += result.points;
      const steal = result.team !== G.hammer;
      if (steal && result.team === 'ember') G.stats.steals++;
      floater(`${D.TEAMS[result.team].name} +${result.points}${steal ? ' · STEAL!' : ''}`,
        PH.SHEET.teeX, -3.4, result.team === 'ember' ? '#ffd24d' : '#9fdcff', 40);
      if (result.team === 'ember') SND.score(result.points); else SND.steal();
      G.hammer = other(result.team); // scored team gives up hammer
    } else {
      floater('BLANK END', PH.SHEET.teeX, -3.4, '#dfeaf6', 34);
      // blank: hammer stays where it is
    }
    G.endScores.push(row);
    SND.endHorn();
  }

  function afterEnd() {
    const tied = G.score.ember === G.score.frost;
    if (G.end >= G.endsTotal && !tied) return matchOver();
    if (G.end >= G.endsTotal && tied) G.extraEnd = true;
    G.end++;
    startEnd();
  }

  function matchOver() {
    G.mode = 'matchOver';
    G.winner = G.score.ember > G.score.frost ? 'ember' : 'frost';
    if (G.winner === 'ember') {
      SND.win();
      if (G.skipIdx + 2 > G.unlocked && G.skipIdx + 1 < D.SKIPS.length) {
        G.unlocked = G.skipIdx + 2;
        try { localStorage.setItem('emberice-unlocked', String(G.unlocked)); } catch (e) {}
      }
    } else SND.lose();
    banner(G.winner === 'ember' ? `YOU BEAT ${skip().name}!` : `${skip().name} TAKES THE MATCH`, 5);
  }

  // ---------- AI skip -----------------------------------------------------
  // Board value from `team`'s perspective: end points dominate, then
  // house proximity, then guards protecting shot stone.
  function boardValue(stones, team) {
    const sc = PH.scoreEnd(stones);
    let v = 0;
    if (sc.team === team) v += sc.points * 14;
    else if (sc.team) v -= sc.points * 14;
    for (const s of stones) {
      if (s.removed) continue;
      const sign = s.team === team ? 1 : -1;
      const d = PH.distToTee(s);
      if (d <= PH.SHEET.houseR + PH.SHEET.stoneR) v += sign * (7 - d) * 1.15;
      else if (s.x > PH.SHEET.hogX && s.x < PH.SHEET.teeX - PH.SHEET.houseR
        && Math.abs(s.y) < 3.4) v += sign * 1.6; // guard value
      if (Math.abs(s.y) > PH.SHEET.halfWidth || s.x > PH.SHEET.backX) v -= sign * 2.2;
    }
    return v;
  }

  function planAiShot() {
    const team = 'frost', foeBest = bestStone('ember'), ownBest = bestStone('frost');
    const candidates = [];
    const add = (shot, aimY, power, spin) => candidates.push({ shot, aimY, power, spin });
    for (const spin of [-0.68, 0.68]) {
      for (const dp of [-0.13, -0.06, 0, 0.06, 0.13]) {
        add('draw', -spin * 1.0, D.SHOTS.draw.power + dp, spin);
        add('draw', -spin * 2.2 + 1.4, D.SHOTS.draw.power + dp, spin);
        add('guard', ownBest ? ownBest.y : 2.0, D.SHOTS.guard.power + dp, spin);
      }
      if (foeBest) {
        for (const dp of [-0.04, 0.02, 0.08]) {
          add('takeout', foeBest.y - spin * 1.15, D.SHOTS.takeout.power + dp, spin);
          add('freeze', foeBest.y - spin * 1.0, D.SHOTS.freeze.power + dp, spin);
        }
      }
    }
    let best = null;
    for (const c of candidates) {
      const sim = PH.simulate(G.stones, c.shot, c.aimY, c.power, c.spin, rink().ice,
        (shooter) => c.shot === 'draw' && shooter.x > 52 && shooter.x < 76 && Math.hypot(shooter.vx, shooter.vy) < 8);
      // simulate() throws a 'sim' stone; relabel it before valuing
      sim.shooter.team = team;
      let v = boardValue(sim.stones, team);
      // small aggression bias: takeouts are worth a touch more to a
      // skip who likes hitting, draws to a patient one
      if (c.shot === 'takeout') v += skip().aggression * 1.4;
      if (c.shot === 'guard' && ownBest) v += 0.8;
      if (!best || v > best.v) best = { ...c, v };
    }
    // skill = how little the hand shakes on release
    const err = 1 - skip().skill;
    best.aimY += gauss() * err * 2.6;
    best.power = clamp(best.power + gauss() * err * 0.055, 0.05, 1);
    best.spin = clamp(best.spin + gauss() * err * 0.22, -1, 1);
    return best;
  }

  // ---------- demo / screenshot scenes ------------------------------------
  // Deterministic attract scenes: real stones, real sweepers, real melt
  // trail, set up so the first frame already shows the decision. The same
  // scenes run behind the menu; ?shot=cover|takeout|sweep|scoring picks
  // one without the menu panel for screenshots.
  function demoStone(team, x, y, angle = 0.6) {
    const s = PH.makeStone(team, x, y);
    s.angle = angle; s.delivered = true;
    G.stones.push(s);
    return s;
  }
  function layTrailCurve(points, heat = 1) {
    G.melt.cells = [];
    for (let i = 1; i < points.length; i++) {
      const [x0, y0] = points[i - 1], [x1, y1] = points[i];
      const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 0.55);
      for (let k = 0; k < n; k++) {
        const u = k / n;
        PH.layMelt(G.melt, x0 + (x1 - x0) * u, y0 + (y1 - y0) * u + Math.sin(u * 9 + i) * 0.22, heat);
      }
    }
  }
  function setupDemo(scene) {
    G.demo = true; G.scene = scene; G.mode = 'demo';
    G.rinkIdx = 0; G.end = 7; G.hammer = 'ember'; G.turn = 'ember';
    G.score = { ember: 6, frost: 4 };
    G.endScores = [
      { ember: 2, frost: 0 }, { ember: 0, frost: 1 }, { ember: 1, frost: 0 },
      { ember: 0, frost: 2 }, { ember: 3, frost: 0 }, { ember: 0, frost: 1 },
    ];
    G.left = { ember: 3, frost: 2 };
    G.stones = []; G.floaters = []; G.bursts = []; G.countedIds = [];
    G.banner = ''; G.bannerT = 0;
    if (scene === 'cover') {
      G.callTitle = 'SKIP’S CALL — DRAW';
      G.callBody = 'Draw to the button, over the ember heart.';
      G.callSub = 'Sweep melts the road: +carry, −curl.';
      demoStone('ember', 79.2, -2.7, 0.9);
      demoStone('ember', 84.8, 3.4, 2.4);
      demoStone('frost', 81.7, -1.0, 1.7); // rival ON the button
      demoStone('frost', 88.0, 1.9, 0.2);
      demoStone('frost', 64.5, 1.7, 2.9); // guard blocking the lane
      G.demoHero = demoStone('ember', 12.5, 1.1, 0.4);
      G.demoHero.vx = 6.2; G.demoHero.vy = -0.12; G.demoHero.spin = 0.65;
      layTrailCurve([[11, 1.3], [28, 0.4], [46, -0.6], [63, -0.9], [79, -1.1]]);
      { const fp = A.proj(35, 0); G.floaters.push({ text: 'MELT THE ROAD!', x: fp.x, y: fp.y - 136, age: 0.1, max: 3.2, color: '#ffd24d', size: 34 }); }
      G.sweepers = [
        { team: 'ember', phase: 0, x: 29, y: -2.9, sweep: 1 },
        { team: 'ember', phase: 2.2, x: 33.5, y: 2.6, sweep: 1 },
      ];
      G.shot = 'draw'; G.power = 0.52; G.spin = 0.65; G.sweeping = true;
    } else if (scene === 'takeout') {
      G.callTitle = 'SKIP’S CALL — TAKEOUT';
      G.callBody = 'Blast the frost stone off the button.';
      G.callSub = 'Heavy weight. No sweep — hold the line.';
      demoStone('ember', 84.4, 2.3, 1.2);
      demoStone('frost', 83.1, -2.4, 2.6);
      demoStone('frost', 67.2, 2.0, 0.8);
      const shooter = demoStone('ember', 76.8, 0.55, 0.3);
      shooter.vx = 9; shooter.spin = 0.4;
      const victim = demoStone('frost', 79.6, 0.1, 1.9);
      victim.vx = 13; victim.vy = -2.4;
      G.demoHero = shooter;
      layTrailCurve([[58, 1.6], [68, 1.1], [76.4, 0.6]], 0.55);
      G.sweepers = [
        { team: 'ember', phase: 0.7, x: 62.5, y: -3.4, sweep: 0.25 },
        { team: 'ember', phase: 2.9, x: 66, y: 3.8, sweep: 0.25 },
      ];
      G.bursts.push({ x: 78.2, y: 0.35, age: 0.14, power: 1.25, seed: 777 });
      const p = A.proj(78.2, 0.35);
      A.spawn(G.particles, 'chip', p.x, p.y, 42, { speed: 150, size: 4.4, life: 0.9 });
      A.spawn(G.particles, 'ember', p.x, p.y, 16, { speed: 60, size: 3, life: 1.1 });
      G.floaters.push({ text: 'TAKEOUT!', x: p.x - 40, y: p.y - 96, age: 0.12, max: 2.6, color: '#ffd24d', size: 40 });
      G.shot = 'takeout'; G.power = 0.74; G.spin = 0.4; G.sweeping = false;
      G.shake = 5;
    } else if (scene === 'sweep') {
      G.callTitle = 'SWEEP! MELT THE ROAD';
      G.callBody = 'Hold SPACE: liquid ice, +carry, −curl.';
      G.callSub = 'Stop sweeping and the road refreezes.';
      demoStone('ember', 80.6, -1.1, 0.9);
      demoStone('frost', 82.7, -3.0, 1.7);
      demoStone('frost', 85.9, 1.6, 0.2);
      demoStone('frost', 68.4, 1.9, 2.9);
      G.demoHero = demoStone('ember', 41, 0.9, 0.5);
      G.demoHero.vx = 7.4; G.demoHero.spin = 0.65;
      layTrailCurve([[16, 1.7], [28, 1.3], [41, 0.9], [52, 0.2], [63, -0.5]]);
      G.sweepers = [
        { team: 'ember', phase: 0, x: 44.6, y: -1.9, sweep: 1 },
        { team: 'ember', phase: 2.2, x: 47.8, y: 3.6, sweep: 1 },
      ];
      G.shot = 'draw'; G.power = 0.5; G.spin = 0.65; G.sweeping = true;
    } else if (scene === 'scoring') {
      G.end = 8; G.score = { ember: 9, frost: 4 };
      G.endScores.push({ ember: 3, frost: 0 });
      G.left = { ember: 0, frost: 0 };
      G.callTitle = 'END 8 — EMBER SCORES 3';
      G.callBody = 'Three counting stones, closest to the ember.';
      G.callSub = 'Hammer passes to FROST next end.';
      const a = demoStone('ember', 81.2, -0.7, 0.9);
      const b = demoStone('ember', 83.4, 1.5, 2.2);
      const c = demoStone('ember', 79.6, 2.3, 1.4);
      demoStone('frost', 85.6, -2.6, 0.4);
      demoStone('frost', 76.8, -3.4, 2.8);
      demoStone('ember', 67.6, -1.6, 0.7);
      G.countedIds = [a.id, b.id, c.id];
      G.demoHero = null;
      layTrailCurve([[60, 0.8], [70, 0.1], [79.4, -0.6]], 0.4);
      G.sweepers = [
        { team: 'ember', phase: 1.1, x: 63.5, y: -5.2, sweep: 0 },
        { team: 'frost', phase: 3.4, x: 93.5, y: 6.4, sweep: 0 },
      ];
      const p = A.proj(82, 0);
      G.floaters.push({ text: 'EMBER +3', x: p.x - 6, y: p.y - 118, age: 0.1, max: 3, color: '#ffd24d', size: 42 });
      G.shot = 'draw'; G.power = 0.52; G.spin = 0.65; G.sweeping = false;
    }
  }

  // ---------- simulation update -------------------------------------------
  function onCollide(a, b, impact) {
    if (impact < 1.2) return;
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    const p = A.proj(mx, my);
    A.spawn(G.particles, 'chip', p.x, p.y, Math.min(46, 8 + impact * 4),
      { speed: 60 + impact * 14, size: 4, life: 0.85 });
    if (impact > 4.5) {
      A.spawn(G.particles, 'ember', p.x, p.y, 12, { speed: 55, size: 3, life: 1 });
      G.bursts.push({ x: mx, y: my, age: 0, power: Math.min(1.4, impact / 8), seed: (Math.random() * 1e6) | 0 });
    }
    G.shake = Math.min(9, G.shake + impact * 0.55);
    SND.collide(impact);
    const foe = G.delivered && (a.team !== G.delivered.team ? a : b.team !== G.delivered.team ? b : null);
    if (foe && impact > 5 && PH.distToTee(foe) < 8) {
      floater(pick(D.CALLOUTS.takeout), mx, my - 2.4, '#ffd24d', 34);
      if (G.delivered.team === 'ember') G.stats.takeouts++;
    }
  }

  function updateSliding(dt) {
    const stone = G.delivered;
    const aiSweeping = stone && stone.team === 'frost' && G.aiPlan
      && G.aiPlan.shot !== 'takeout' && stone.x > 46 && stone.x < 76 && Math.hypot(stone.vx, stone.vy) < 8;
    const sweeping = stone && ((stone.team === 'ember' && G.sweeping) || aiSweeping);
    G.sweepHeat += ((sweeping ? 1 : 0) - G.sweepHeat) * Math.min(1, dt * 7);
    if (sweeping && stone) {
      const sp = Math.hypot(stone.vx, stone.vy) || 1;
      PH.layMelt(G.melt, stone.x + stone.vx / sp * 2.1, stone.y + stone.vy / sp * 2.1);
      if (Math.random() < dt * 26) {
        const p = A.proj(stone.x + 2.4, stone.y);
        A.spawn(G.particles, 'steam', p.x, p.y, 2, { speed: 16, vy: -24, size: 6, life: 0.9, spread: 22 });
      }
      if (stone.team === 'ember') G.stats.sweeps += dt;
    }
    PH.step(G.stones, G.melt, dt, {
      ice: rink().ice, sweeping: sweeping ? stone.id : null, onCollide,
    });
    if (stone) {
      const last = G.lastPath[G.lastPath.length - 1];
      if (!last || Math.hypot(stone.x - last.x, stone.y - last.y) > 0.7) {
        G.lastPath.push({ x: stone.x, y: stone.y });
      }
      // motion trail + spray off the running band
      if (Math.hypot(stone.vx, stone.vy) > 3 && Math.random() < dt * 30) {
        const p = A.proj(stone.x, stone.y);
        A.spawn(G.particles, 'chip', p.x - A.stoneR(stone.x) * 0.7, p.y + 8, 1,
          { speed: 34, vx: -46, size: 2.6, life: 0.5 });
      }
      SND.setSlide(Math.hypot(stone.vx, stone.vy), !!sweeping);
    }
    // sweepers shuffle alongside the delivered stone
    for (const sw of G.sweepers) {
      if (!stone) break;
      const tx = stone.x + (sw.phase < 1 ? 2.7 : 4.6);
      const ty = stone.y + (sw.phase < 1 ? -2.6 : 2.6);
      sw.x += (tx - sw.x) * Math.min(1, dt * 3.2);
      sw.y += (ty - sw.y) * Math.min(1, dt * 3.2);
      sw.sweep += ((sweeping ? 1 : 0.12) - sw.sweep) * Math.min(1, dt * 6);
    }
    if (!PH.anyMoving(G.stones)) {
      SND.setSlide(0, false);
      finishSlide();
    }
  }

  function updateDemo(dt) {
    // Attract scenes loop gently: hero slides, sweepers work, trail stays
    // liquid, steam rises. Deterministic enough for screenshots because
    // the hero starts in the foreground and only travels a short way.
    for (const c of G.melt.cells) c.heat = Math.max(c.heat, 0.82);
    const hero = G.demoHero;
    if (hero && G.scene !== 'scoring') {
      const limit = G.scene === 'cover' ? 34 : G.scene === 'sweep' ? 56 : 88;
      hero.x += hero.vx * dt * 0.55;
      hero.y += (hero.vy || 0) * dt * 0.55;
      hero.angle += dt * 0.7;
      if (hero.x > limit) setupDemo(G.scene);
      if (G.scene === 'cover' || G.scene === 'sweep') {
        for (const sw of G.sweepers) {
          sw.x += hero.vx * dt * 0.55;
          if (Math.random() < dt * 20) {
            const p = A.proj(sw.x + 3.4, sw.y);
            A.spawn(G.particles, 'steam', p.x, p.y, 1, { speed: 14, vy: -26, size: 6.5, life: 0.95, spread: 20 });
          }
        }
        const p = A.proj(hero.x, hero.y);
        if (Math.random() < dt * 24) {
          A.spawn(G.particles, 'chip', p.x - A.stoneR(hero.x) * 0.75, p.y + 10, 1,
            { speed: 30, vx: -52, size: 3, life: 0.55 });
        }
      }
    }
    if (G.scene === 'takeout' && Math.random() < dt * 8) {
      const p = A.proj(78.2, 0.35);
      A.spawn(G.particles, 'ember', p.x, p.y, 1, { speed: 40, size: 2.6, life: 0.9 });
    }
  }

  function update(dt) {
    G.time += dt;
    G.shake = Math.max(0, G.shake - dt * 22);
    if (G.bannerT > 0) G.bannerT -= dt;
    for (const b of G.bursts) b.age += dt;
    G.bursts = G.bursts.filter(b => b.age < 2.4);
    if (G.replayT >= 0) {
      G.replayT += dt / 2.6;
      if (G.replayT > 1.15) G.replayT = -1;
    }
    if (G.mode === 'demo' || G.mode === 'menu') updateDemo(dt);
    else if (G.mode === 'sliding') updateSliding(dt * G.speedMul);
    else if (G.mode === 'aiThink') {
      G.aiTimer -= dt;
      if (!G.aiPlan && G.aiTimer < 0.55) G.aiPlan = planAiShot();
      if (G.aiTimer <= 0 && G.aiPlan) {
        const p = G.aiPlan;
        G.callTitle = `${skip().name} CALLS ${D.SHOTS[p.shot].name}`;
        G.callBody = D.SHOTS[p.shot].hint + '.';
        G.callSub = 'Watch the handle — it curls late.';
        deliverStone('frost', p.shot, p.aimY, p.power, p.spin);
      }
    } else if (G.mode === 'endScore') {
      G.phaseTimer -= dt;
      if (G.phaseTimer <= 0) afterEnd();
    }
    // ambient ember motes rising off the house
    if (Math.random() < dt * 7) {
      A.spawn(G.particles, 'ember', A.TEE.x + (Math.random() - 0.5) * 130,
        A.TEE.y + (Math.random() - 0.5) * 60, 1, { speed: 8, vy: -20, size: 2.4, life: 1.6 });
    }
  }

  // ---------- HUD -----------------------------------------------------------
  function addButton(id, x, y, w, h, label, action, opts = {}) {
    G.buttons.push({ id, x, y, w, h, label, action, ...opts });
  }
  function drawButton(b) {
    const hover = G.mouse.x >= b.x && G.mouse.x <= b.x + b.w
      && G.mouse.y >= b.y && G.mouse.y <= b.y + b.h;
    const lift = hover && !b.disabled ? -1.5 : 0;
    ctx.save();
    ctx.beginPath(); ctx.roundRect(b.x, b.y + lift, b.w, b.h, 8);
    const g = ctx.createLinearGradient(b.x, b.y, b.x, b.y + b.h);
    if (b.active) { g.addColorStop(0, '#ff9a2e'); g.addColorStop(1, '#d95d0e'); }
    else if (hover && !b.disabled) { g.addColorStop(0, '#2c4470'); g.addColorStop(1, '#1a2c4e'); }
    else { g.addColorStop(0, '#1d2c4c'); g.addColorStop(1, '#111d36'); }
    ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = b.active ? '#ffd98a' : hover ? 'rgba(255,205,120,0.85)' : 'rgba(150,180,220,0.4)';
    ctx.lineWidth = hover || b.active ? 2 : 1.2; ctx.stroke();
    if (hover && !b.disabled) { // hover glow
      ctx.shadowColor = 'rgba(255,150,50,0.8)'; ctx.shadowBlur = 14; ctx.stroke();
    }
    ctx.restore();
    A.text(ctx, b.label, b.x + b.w / 2, b.y + lift + b.h / 2 + (b.sub ? -1 : 5),
      b.fontSize || 14, b.active ? '#fff6da' : b.disabled ? '#6d7f9c' : '#e8f2ff',
      { align: 'center' });
    if (b.sub) A.text(ctx, b.sub, b.x + b.w / 2, b.y + lift + b.h - 6, 9.5,
      b.active ? '#ffe2b0' : '#9fb8d8', { align: 'center', weight: 700 });
  }

  function drawTopStrip() {
    A.panel(ctx, 0, -8, W, 54, { radius: 0 });
    A.text(ctx, 'EMBERICE', 16, 30, 25, '#ffb03a');
    A.text(ctx, `${rink().name} · ${rink().sub}`, 168, 20, 10.5, '#9fb8d8', { weight: 700 });
    A.text(ctx, `vs ${skip().name} — ${skip().title}`, 168, 36, 10.5, '#c8dcf2', { weight: 700 });
    // centre: end + hammer + score, the three facts a judge must read
    const cx = 686;
    A.text(ctx, G.extraEnd ? 'EXTRA END' : `END ${G.end} / ${G.endsTotal}`, cx - 196, 31, 19, '#e8f2ff', { align: 'center' });
    A.hammerIcon(ctx, cx - 96, 16, 17, '#ffd24d');
    A.text(ctx, `${D.TEAMS[G.hammer].name} HAMMER`, cx - 96, 40, 10,
      G.hammer === 'ember' ? '#ffb03a' : '#9fdcff', { align: 'center' });
    A.text(ctx, 'EMBER', cx + 6, 17, 11, '#ffb03a', { align: 'center' });
    A.text(ctx, String(G.score.ember), cx + 6, 42, 27, '#fff6da', { align: 'center' });
    A.text(ctx, '—', cx + 52, 38, 20, '#7d94b8', { align: 'center' });
    A.text(ctx, 'FROST', cx + 98, 17, 11, '#9fdcff', { align: 'center' });
    A.text(ctx, String(G.score.frost), cx + 98, 42, 27, '#eaf7ff', { align: 'center' });
    // stones remaining pips
    for (const [team, y, col] of [['ember', 14, '#ff7a1a'], ['frost', 32, '#40c4ff']]) {
      A.text(ctx, team === 'ember' ? 'YOU' : 'CPU', 842, y + 4, 9.5, '#9fb8d8', { weight: 700 });
      for (let i = 0; i < 8; i++) {
        ctx.save();
        ctx.globalAlpha = i < G.left[team] ? 1 : 0.18;
        ctx.fillStyle = col;
        ctx.beginPath(); ctx.arc(876 + i * 17, y, 6.4, 0, 7); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.75)';
        ctx.beginPath(); ctx.arc(874 + i * 17, y - 2, 2, 0, 7); ctx.fill();
        ctx.restore();
      }
    }
    A.text(ctx, G.mode === 'aim' ? 'YOUR STONE' : G.mode === 'aiThink' ? 'FROST READS…' :
      G.mode === 'sliding' ? (G.delivered && G.delivered.team === 'ember' ? 'HOLD SPACE — SWEEP!' : 'FROST STONE AWAY') :
      G.mode === 'menu' ? 'CHOOSE YOUR SKIP' : G.mode === 'demo' ? 'EMBER TO THROW' : '',
      1264, 30, 13, '#ffd98a', { align: 'right' });
  }

  function drawCallCard() {
    if (G.mode === 'menu') return;
    A.panel(ctx, 12, 52, 198, 70);
    ctx.save(); ctx.fillStyle = '#ff7a1a';
    ctx.beginPath(); ctx.roundRect(12, 52, 5, 70, 3); ctx.fill(); ctx.restore();
    A.text(ctx, G.callTitle, 26, 71, 12, '#ffb03a');
    wrapText(G.callBody, 26, 88, 172, 11, '#e8f2ff', 14);
    A.text(ctx, G.callSub, 26, 116, 9.5, '#9fb8d8', { weight: 700 });
  }
  function wrapText(str, x, y, maxW, size, color, lh) {
    ctx.save();
    ctx.font = `700 ${size}px Arial, sans-serif`;
    const words = str.split(' ');
    let line = '', yy = y;
    for (const w of words) {
      if (ctx.measureText(line + w).width > maxW && line) {
        A.text(ctx, line.trim(), x, yy, size, color, { weight: 700, font: 'Arial, sans-serif' });
        line = ''; yy += lh;
      }
      line += w + ' ';
    }
    if (line.trim()) A.text(ctx, line.trim(), x, yy, size, color, { weight: 700, font: 'Arial, sans-serif' });
    ctx.restore();
    return yy;
  }

  function drawScoreboard() {
    const x = 1096, y = 52, w = 172;
    A.panel(ctx, x, y, w, 88);
    A.text(ctx, 'SCORE', x + 10, y + 17, 10, '#9fb8d8');
    A.text(ctx, `HAMMER: ${D.TEAMS[G.hammer].name}`, x + w - 10, y + 17, 9.5,
      G.hammer === 'ember' ? '#ffb03a' : '#9fdcff', { align: 'right' });
    const colW = (w - 44) / 8;
    for (let e = 0; e < 8; e++) {
      const cxp = x + 36 + e * colW + colW / 2;
      A.text(ctx, String(e + 1), cxp, y + 32, 9.5, e + 1 === G.end ? '#ffd24d' : '#7d94b8', { align: 'center' });
      const row = G.endScores[e];
      for (const [team, ry, col] of [['ember', y + 48, '#ffb03a'], ['frost', y + 64, '#9fdcff']]) {
        A.text(ctx, row ? String(row[team]) : '·', cxp, ry, 12.5,
          row && row[team] > 0 ? col : '#5d7194', { align: 'center' });
      }
      if (e + 1 === G.end) {
        ctx.save(); ctx.strokeStyle = 'rgba(255,210,77,0.55)'; ctx.lineWidth = 1.4;
        ctx.beginPath(); ctx.roundRect(x + 36 + e * colW + 1, y + 22, colW - 2, 48, 5); ctx.stroke(); ctx.restore();
      }
    }
    A.text(ctx, 'EMB', x + 8, y + 48, 9.5, '#ffb03a');
    A.text(ctx, 'FRO', x + 8, y + 64, 9.5, '#9fdcff');
    A.text(ctx, `TOTAL  ${G.score.ember} — ${G.score.frost}`, x + 10, y + 82, 11.5, '#fff6da');
    const sc = PH.scoreEnd(G.stones);
    A.text(ctx, sc.team ? `SHOT ${sc.team === 'ember' ? 'EMB' : 'FRO'} ×${sc.points}` : 'SHOT OPEN',
      x + w - 10, y + 82, 9.5, sc.team === 'ember' ? '#ffb03a' : '#9fdcff', { align: 'right' });
  }

  function drawBottomStrip() {
    A.panel(ctx, 0, H - 48, W, 56, { radius: 0 });
    const y = H - 42;
    D.SHOT_ORDER.forEach((key, i) => {
      addButton('shot-' + key, 14 + i * 118, y, 108, 34,
        `${i + 1} ${D.SHOTS[key].name}`,
        () => { if (G.mode === 'aim') { setShot(key); SND.uiClick(); } },
        { active: G.shot === key, disabled: G.mode !== 'aim', fontSize: 13.5 });
    });
    // power bar with smooth-lerp fill and sweet-spot marker
    const px = 502, pw = 300;
    A.text(ctx, 'POWER', px, y + 11, 10.5, '#9fb8d8');
    A.text(ctx, `${Math.round(G.displayPower * 100)}%`, px + pw, y + 11, 12, '#fff6da', { align: 'right' });
    ctx.save();
    ctx.beginPath(); ctx.roundRect(px, y + 16, pw, 13, 6);
    ctx.fillStyle = '#0d1830'; ctx.fill();
    ctx.strokeStyle = 'rgba(150,180,220,0.45)'; ctx.lineWidth = 1.2; ctx.stroke();
    const grad = ctx.createLinearGradient(px, 0, px + pw, 0);
    grad.addColorStop(0, '#2e7fd9'); grad.addColorStop(0.55, '#ffb03a'); grad.addColorStop(1, '#ff4d1a');
    ctx.beginPath(); ctx.roundRect(px + 2, y + 18, (pw - 4) * clamp(G.displayPower, 0, 1), 9, 4);
    ctx.fillStyle = grad; ctx.fill();
    const sweet = px + pw * D.SHOTS[G.shot].power;
    ctx.fillStyle = '#fff6da';
    ctx.beginPath(); ctx.moveTo(sweet, y + 13); ctx.lineTo(sweet - 5, y + 6); ctx.lineTo(sweet + 5, y + 6); ctx.fill();
    ctx.restore();
    // curl / handle indicator
    const hx = 830;
    A.text(ctx, 'HANDLE', hx, y + 11, 10.5, '#9fb8d8');
    A.text(ctx, G.spin >= 0 ? 'CURL ↷' : '↶ CURL', hx + 108, y + 11, 11.5, '#ffd98a', { align: 'right' });
    ctx.save();
    ctx.beginPath(); ctx.roundRect(hx, y + 16, 108, 13, 6);
    ctx.fillStyle = '#0d1830'; ctx.fill();
    ctx.strokeStyle = 'rgba(150,180,220,0.45)'; ctx.stroke();
    ctx.fillStyle = '#ffd98a';
    ctx.beginPath(); ctx.arc(hx + 54 + G.spin * 46, y + 22.5, 6, 0, 7); ctx.fill();
    ctx.restore();
    // sweep meter / deliver
    if (G.mode === 'sliding' && G.delivered && G.delivered.team === 'ember') {
      const sx = 962;
      A.text(ctx, G.sweeping ? 'SWEEPING — ICE IS LIQUID!' : 'HOLD SPACE / MOUSE TO SWEEP',
        sx + 150, y + 11, 11.5, G.sweeping ? '#ffb03a' : '#9fb8d8', { align: 'center' });
      ctx.save();
      ctx.beginPath(); ctx.roundRect(sx, y + 16, 300, 13, 6);
      ctx.fillStyle = '#0d1830'; ctx.fill();
      const mg = ctx.createLinearGradient(sx, 0, sx + 300, 0);
      mg.addColorStop(0, '#ff7a1a'); mg.addColorStop(1, '#ffe9b0');
      ctx.beginPath(); ctx.roundRect(sx + 2, y + 18, 296 * G.sweepHeat, 9, 4);
      ctx.fillStyle = mg; ctx.fill(); ctx.restore();
    } else if (G.mode === 'aim') {
      addButton('deliver', 962, y - 2, 300, 38, '▶  DELIVER STONE  (ENTER)',
        () => { SND.unlock(); deliverStone('ember', G.shot, G.aimY, G.power, G.spin); },
        { active: true, fontSize: 16 });
    } else {
      A.text(ctx, '1-4 shot · A/D aim · W/S power · Q/E handle',
        1112, y + 22, 11, '#7d94b8', { align: 'center', weight: 700 });
    }
  }
  G.displayPower = G.power;

  function drawMenu() {
    // ladder panel over the lake on the right; cover scene stays visible
    const x = 884, y = 56, w = 382;
    A.panel(ctx, x, y, w, 330);
    A.text(ctx, 'TOURNAMENT LADDER', x + 18, y + 30, 17, '#ffb03a');
    A.text(ctx, '8 ends · hammer rules · sweep to melt the road', x + 18, y + 50, 11.5, '#9fb8d8', { weight: 700 });
    D.SKIPS.forEach((s, i) => {
      const ry = y + 64 + i * 50;
      const locked = i + 1 > G.unlocked;
      addButton('skip-' + i, x + 14, ry, w - 28, 44,
        locked ? `🔒  ${s.name}` : `${i + 1}. ${s.name}  ·  ${D.RINKS[s.rink].name}`,
        () => { if (!locked) { SND.unlock(); G.demo = false; startMatch(i); } },
        { disabled: locked, fontSize: 14.5, sub: locked ? 'beat the skip above to unlock' : s.title });
    });
    A.text(ctx, 'Click a skip to play. You are EMBER (orange).', x + 18, y + 322, 11, '#c8dcf2', { weight: 700 });
    // title block left, over sky not subject
    A.text(ctx, 'EMBERICE', 26, 118, 54, '#ffb03a');
    A.text(ctx, 'curling on a frozen lake over a magma heart', 28, 144, 15, '#e8f2ff',
      { weight: 700, font: "italic 700 15px Georgia, serif" });
    A.text(ctx, 'Draw to the button. Sweep to melt the road.', 28, 168, 13, '#c8dcf2', { weight: 700 });
  }

  function drawMatchOver() {
    A.panel(ctx, 390, 130, 500, 220);
    const won = G.winner === 'ember';
    A.text(ctx, won ? '🏆 MATCH WON' : 'MATCH LOST', 640, 182, 34, won ? '#ffd24d' : '#9fdcff', { align: 'center' });
    A.text(ctx, `EMBER ${G.score.ember} — ${G.score.frost} FROST`, 640, 222, 22, '#fff6da', { align: 'center' });
    A.text(ctx, `Takeouts ${G.stats.takeouts} · Buttons ${G.stats.buttons} · Steals ${G.stats.steals} · Sweep ${G.stats.sweeps.toFixed(0)}s`,
      640, 252, 13, '#c8dcf2', { align: 'center', weight: 700 });
    if (won && G.skipIdx + 1 < D.SKIPS.length) {
      addButton('next-skip', 440, 272, 190, 42, `NEXT: ${D.SKIPS[G.skipIdx + 1].name}`,
        () => startMatch(G.skipIdx + 1), { active: true, fontSize: 13 });
    }
    addButton('rematch', 650, 272, 150, 42, 'REMATCH', () => startMatch(G.skipIdx), { fontSize: 14 });
    addButton('to-ladder', 565, 318, 150, 30, 'LADDER (ESC)',
      () => { setupDemo('cover'); G.mode = 'menu'; }, { fontSize: 12.5 });
  }

  // ---------- render ---------------------------------------------------------
  function render(dt) {
    G.buttons = [];
    G.displayPower += (G.power - G.displayPower) * Math.min(1, dt * 10);
    const r = rink();
    const layers = A.layers(r);
    const par = Math.sin(G.time * 0.12) * 5 + (G.mouse.x > 0 ? (G.mouse.x / W - 0.5) * 7 : 0);
    ctx.save();
    if (G.shake > 0.1) {
      ctx.translate((Math.random() - 0.5) * G.shake, (Math.random() - 0.5) * G.shake * 0.7);
    }
    ctx.drawImage(layers.sky, -par - 8, 0, W + 16, H);
    A.auroraRibbons(ctx, r, G.time, par * 0.6);
    ctx.drawImage(layers.mid, -par * 0.45 - 6, 0, W + 12, H);
    ctx.drawImage(layers.lane, 0, 0);
    // ember pulse over the house: the one light source breathing
    const pulse = 0.75 + Math.sin(G.time * 2.6) * 0.25;
    ctx.save(); ctx.globalCompositeOperation = 'screen';
    A.P.glow(ctx, A.TEE.x, A.TEE.y, 190 * pulse, r.ember, 0.34 * pulse);
    A.P.glow(ctx, A.TEE.x, A.TEE.y, 74 * pulse, [255, 190, 80], 0.5 * pulse);
    ctx.restore();
    A.drawMeltTrail(ctx, G.melt.cells, r, G.time);
    A.drawCrackBurst(ctx, G.bursts, r);
    // aim preview ghost path
    if (G.mode === 'aim') {
      const key = [G.shot, G.aimY.toFixed(2), G.power.toFixed(3), G.spin.toFixed(2), G.stones.length].join('|');
      if (key !== G.previewKey) {
        G.previewKey = key;
        G.preview = PH.simulate(G.stones, G.shot, G.aimY, G.power, G.spin, r.ice, null);
      }
      A.drawAimPath(ctx, G.preview.path, r, G.time, true);
      // resting stone at the hack, ready
      A.drawStone(ctx, { id: 9999, team: 'ember', x: PH.SHEET.hackX, y: 0, angle: G.spin * 0.8, squash: 0, flash: 0 }, r, G.time);
    }
    // replay ghost of the last shot
    if (G.replayT >= 0 && G.lastPath.length > 2) {
      const idx = Math.min(G.lastPath.length - 1, Math.floor(G.replayT * G.lastPath.length));
      A.drawAimPath(ctx, G.lastPath.slice(0, idx + 1), r, G.time, true);
      const gp = G.lastPath[idx];
      ctx.save(); ctx.globalAlpha = 0.55;
      A.drawStone(ctx, { id: 9998, team: 'ember', x: gp.x, y: gp.y, angle: idx * 0.2, squash: 0, flash: 0 }, r, G.time);
      ctx.restore();
      A.text(ctx, 'REPLAY — LAST SHOT TRAIL', 640, 74, 13, '#ffd98a', { align: 'center' });
    }
    // sweepers behind stones when far, in front when near: sort by screen y
    const sorted = [...G.stones].filter(s => !s.removed).sort((a, b) => a.x - b.x);
    for (const sw of G.sweepers) A.drawSweeper(ctx, sw.x, sw.y, sw.team, G.time, sw.phase, sw.sweep, r);
    for (const s of sorted) {
      A.drawStone(ctx, s, r, G.time, { counted: G.countedIds.includes(s.id) });
    }
    ctx.save(); ctx.globalCompositeOperation = 'screen';
    A.P.glow(ctx, A.TEE.x, A.TEE.y, 52 * pulse, [255, 170, 60], 0.42 * pulse);
    ctx.restore();
    A.stepParticles(ctx, G.particles, dt, r);
    A.drawSnow(ctx, G.time, 70);
    G.floaters = A.drawFloaters(ctx, G.floaters, dt);
    ctx.restore();
    // HUD (never shaken, thin strips at the edges)
    drawTopStrip();
    drawCallCard();
    if (G.mode !== 'menu') drawScoreboard();
    drawBottomStrip();
    if (G.mode === 'menu') drawMenu();
    if (G.mode === 'matchOver') drawMatchOver();
    if (G.mode === 'endScore') {
      addButton('continue', 540, 356, 200, 40, 'CONTINUE ▶', () => { G.phaseTimer = 0; },
        { active: true, fontSize: 15 });
    }
    if (G.bannerT > 0 && G.banner) {
      const a = clamp(G.bannerT / 0.5, 0, 1);
      ctx.save(); ctx.globalAlpha = a;
      A.panel(ctx, 340, 54, 600, 40, { border: 'rgba(255,210,77,0.65)' });
      A.text(ctx, G.banner, 640, 81, 19, '#fff6da', { align: 'center' });
      ctx.restore();
    }
    for (const b of G.buttons) if (b.w > 0) drawButton(b);
    A.P.finish(ctx, { vignette: 0.3, grain: 0.07 });
  }

  // ---------- input -----------------------------------------------------------
  function canvasPos(e) {
    const rect = cv.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) / rect.width * W,
      y: (e.clientY - rect.top) / rect.height * H,
    };
  }
  cv.addEventListener('mousemove', e => {
    const p = canvasPos(e);
    G.mouse.x = p.x; G.mouse.y = p.y;
    if (G.mode === 'aim' && p.y > 56 && p.y < H - 52) {
      // mouse height over the house sets aim; fine control stays on A/D
      const halfW = A.proj(PH.SHEET.teeX, 0).halfW;
      G.aimY = clamp((p.y - A.TEE.y) / (halfW / PH.SHEET.halfWidth), -7.2, 7.2);
    }
    const hit = G.buttons.find(b => !b.disabled && p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h);
    const id = hit ? hit.id : null;
    if (id && id !== G.hoverId) SND.uiHover();
    G.hoverId = id;
    cv.style.cursor = hit ? 'pointer' : 'default';
  });
  cv.addEventListener('mousedown', e => {
    SND.unlock();
    const p = canvasPos(e);
    G.mouse.down = true;
    const hit = [...G.buttons].reverse().find(b => !b.disabled
      && p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h);
    if (hit) { hit.action(); return; }
    if (G.mode === 'sliding') G.sweeping = true;
  });
  window.addEventListener('mouseup', () => {
    G.mouse.down = false;
    if (!keys.has(' ')) G.sweeping = false;
  });
  cv.addEventListener('wheel', e => {
    if (G.mode !== 'aim') return;
    e.preventDefault();
    G.power = clamp(G.power + (e.deltaY < 0 ? 0.02 : -0.02), 0.05, 1);
  }, { passive: false });

  const keys = new Set();
  window.addEventListener('keydown', e => {
    const k = e.key.toLowerCase();
    keys.add(k);
    if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
    SND.unlock();
    if (k === ' ' && G.mode === 'sliding') G.sweeping = true;
    if (G.mode === 'aim') {
      if (k >= '1' && k <= '4') setShot(D.SHOT_ORDER[Number(k) - 1]);
      if (k === 'enter') deliverStone('ember', G.shot, G.aimY, G.power, G.spin);
    }
    if (k === 'r' && G.lastPath.length > 2) G.replayT = 0;
    if (k === 'f') { G.speedMul = G.speedMul === 1 ? 2 : 1; banner(`SPEED ×${G.speedMul}`, 1.2); }
    if (k === 'm') { G.muted = !G.muted; SND.setMuted(G.muted); banner(G.muted ? 'SOUND OFF' : 'SOUND ON', 1.2); }
    if (k === 'escape' && !G.demo) { G.mode = 'menu'; setupDemo('cover'); G.mode = 'menu'; }
  });
  window.addEventListener('keyup', e => {
    const k = e.key.toLowerCase();
    keys.delete(k);
    if (k === ' ' && !G.mouse.down) G.sweeping = false;
  });
  function pollKeys(dt) {
    if (G.mode !== 'aim') return;
    const aimRate = 5.2 * dt, powRate = 0.55 * dt, spinRate = 1.7 * dt;
    if (keys.has('a') || keys.has('arrowleft')) G.aimY = clamp(G.aimY - aimRate, -7.2, 7.2);
    if (keys.has('d') || keys.has('arrowright')) G.aimY = clamp(G.aimY + aimRate, -7.2, 7.2);
    if (keys.has('w') || keys.has('arrowup')) G.power = clamp(G.power + powRate, 0.05, 1);
    if (keys.has('s') || keys.has('arrowdown')) G.power = clamp(G.power - powRate, 0.05, 1);
    if (keys.has('q')) G.spin = clamp(G.spin - spinRate, -1, 1);
    if (keys.has('e')) G.spin = clamp(G.spin + spinRate, -1, 1);
  }

  // ---------- boot & loop -------------------------------------------------------
  function fit() {
    const scale = Math.min(window.innerWidth / W, window.innerHeight / H);
    cv.style.width = `${Math.floor(W * scale)}px`;
    cv.style.height = `${Math.floor(H * scale)}px`;
  }
  window.addEventListener('resize', fit);
  fit();

  if (shotScene && ['cover', 'takeout', 'sweep', 'scoring'].includes(shotScene)) {
    setupDemo(shotScene);
  } else {
    setupDemo('cover');
    G.mode = 'menu';
  }

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    pollKeys(dt);
    update(dt);
    render(dt);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // QA / debugging surface: headless checks drive the real game from here.
  window.EMBERICE = { G, startMatch, setupDemo, planAiShot, deliverStone, setShot, finishSlide };
})();
