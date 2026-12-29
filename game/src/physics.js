// physics.js — pure curling simulation for EMBERICE. No DOM, no rendering:
// the same module runs in the browser, in the AI shot planner (which
// simulates hundreds of candidate deliveries before choosing one), and in
// Node for headless QA of a full end.
//
// World units: the sheet is 100 long (hack at x=10, tee/house centre at
// x=82, back line x=93) and 15 wide (y in [-7.5, 7.5]). A stone has
// radius 0.85; the house rings sit at radii 6 / 4 / 2 / 0.9 around the tee.
'use strict';

const CurlPhysics = (() => {
  const SHEET = {
    length: 100, halfWidth: 7.5, hackX: 10, teeX: 82, teeY: 0,
    hogX: 60, backX: 93, houseR: 6, stoneR: 0.85,
    rings: [6, 4, 2, 0.9],
  };

  // A rink changes how the ice itself behaves: friction (deceleration),
  // curl strength, pebble roughness (random micro-wobble while sliding)
  // and how long a swept melt trail stays liquid before refreezing.
  const DEFAULT_ICE = { friction: 3.1, curl: 0.62, pebble: 0.05, meltLife: 2.6 };

  let nextId = 1;
  function makeStone(team, x, y) {
    return {
      id: nextId++, team, x, y, vx: 0, vy: 0, spin: 0, angle: 0,
      moving: false, removed: false, squash: 0, flash: 0,
      trail: [], delivered: false,
    };
  }

  function cloneStones(stones) {
    return stones.map(s => ({ ...s, trail: [] }));
  }

  // Melt trail: sweeping lays down heat cells ahead of the stone. A stone
  // crossing liquid cells feels far less friction and curls less, which is
  // the whole tactical point of sweeping in EMBERICE — you are literally
  // melting a straighter, faster road through the ice. Cells cool and
  // refreeze after ice.meltLife seconds.
  function makeMelt() { return { cells: [] }; }

  function layMelt(melt, x, y, strength = 1) {
    melt.cells.push({ x, y, heat: strength, age: 0 });
    if (melt.cells.length > 900) melt.cells.splice(0, melt.cells.length - 900);
  }

  function meltAt(melt, x, y) {
    let best = 0;
    for (const c of melt.cells) {
      const dx = c.x - x, dy = c.y - y;
      const d2 = dx * dx + dy * dy;
      if (d2 < 4.4) best = Math.max(best, c.heat * (1 - d2 / 4.4));
    }
    return best;
  }

  function ageMelt(melt, dt, ice) {
    for (const c of melt.cells) {
      c.age += dt;
      c.heat = Math.max(0, 1 - c.age / ice.meltLife);
    }
    melt.cells = melt.cells.filter(c => c.heat > 0.02);
  }

  // Advance every stone by dt. opts: { sweeping: stoneId|null, ice,
  // onCollide(a, b, impact), rng } — sweeping only helps the stone being
  // swept (the delivered stone of the team currently sweeping).
  function step(stones, melt, dt, opts = {}) {
    const ice = opts.ice || DEFAULT_ICE;
    const rng = opts.rng || Math.random;
    const sub = Math.max(1, Math.ceil(dt / (1 / 240)));
    const h = dt / sub;
    for (let k = 0; k < sub; k++) {
      for (const s of stones) {
        if (s.removed) continue;
        const speed = Math.hypot(s.vx, s.vy);
        if (speed < 0.001) { s.moving = false; continue; }
        s.moving = true;
        const ux = s.vx / speed, uy = s.vy / speed;
        const swept = opts.sweeping === s.id;
        const meltiness = Math.max(meltAt(melt, s.x + ux * 1.6, s.y + uy * 1.6),
                                   swept ? 0.85 : 0);
        // Friction: pebbled ice drags; liquid melt film nearly removes it.
        let decel = ice.friction * (1 - 0.12 * meltiness);
        // Curl: rotation bites harder as the stone slows (real curling
        // behaviour), bending the path sideways late in the slide.
        const curlAccel = s.spin * ice.curl * (1 - 0.55 * meltiness)
          * Math.min(2.2, 6.5 / (speed + 2.2));
        const px = -uy, py = ux; // left of travel
        let ax = -ux * decel + px * curlAccel;
        let ay = -uy * decel + py * curlAccel;
        // Pebble wobble: rough ice nudges a slow stone off line.
        if (ice.pebble > 0 && speed < 7) {
          const w = (rng() - 0.5) * ice.pebble * (7 - speed) * 0.35;
          ax += px * w; ay += py * w;
        }
        s.vx += ax * h; s.vy += ay * h;
        if (s.x > SHEET.backX + 3 || Math.abs(s.y) > SHEET.halfWidth + 3) {
          const bank = Math.pow(0.004, h); // snow bank swallows the stone
          s.vx *= bank; s.vy *= bank;
        }
        const ns = Math.hypot(s.vx, s.vy);
        if (ns < 0.14 && speed < 0.6) { s.vx = 0; s.vy = 0; s.moving = false; }
        s.x += s.vx * h; s.y += s.vy * h;
        s.angle += s.spin * h * 1.4;
        s.spin *= Math.pow(0.985, h * 60); // rotation bleeds off slowly
      }
      collide(stones, opts.onCollide);
    }
    ageMelt(melt, dt, ice);
    for (const s of stones) {
      s.squash = Math.max(0, s.squash - dt * 5);
      s.flash = Math.max(0, s.flash - dt * 3.2);
    }
  }

  // Equal-mass elastic collision with a little energy loss. Momentum
  // transfers along the line of centres; the struck stone also picks up
  // a whisper of the shooter's spin, which is how runbacks curve away.
  function collide(stones, onCollide) {
    const R = SHEET.stoneR * 2;
    for (let i = 0; i < stones.length; i++) {
      const a = stones[i];
      if (a.removed) continue;
      for (let j = i + 1; j < stones.length; j++) {
        const b = stones[j];
        if (b.removed) continue;
        let dx = b.x - a.x, dy = b.y - a.y;
        let d = Math.hypot(dx, dy);
        if (d >= R || d === 0) continue;
        dx /= d; dy /= d;
        const overlap = (R - d) / 2;
        a.x -= dx * overlap; a.y -= dy * overlap;
        b.x += dx * overlap; b.y += dy * overlap;
        const rvn = (b.vx - a.vx) * dx + (b.vy - a.vy) * dy;
        if (rvn >= 0) continue;
        const restitution = 0.93;
        const impulse = -(1 + restitution) * rvn / 2;
        a.vx -= impulse * dx; a.vy -= impulse * dy;
        b.vx += impulse * dx; b.vy += impulse * dy;
        const spinShare = (a.spin - b.spin) * 0.12;
        a.spin -= spinShare; b.spin += spinShare;
        const impact = Math.abs(rvn);
        a.squash = b.squash = Math.min(1, impact / 9);
        a.flash = b.flash = Math.min(1, impact / 7);
        if (onCollide) onCollide(a, b, impact);
      }
    }
  }

  function anyMoving(stones) {
    return stones.some(s => !s.removed && Math.hypot(s.vx, s.vy) > 0.02);
  }

  function distToTee(s) {
    return Math.hypot(s.x - SHEET.teeX, s.y - SHEET.teeY);
  }

  function inHouse(s) { return !s.removed && distToTee(s) <= SHEET.houseR + SHEET.stoneR; }
  function inPlay(s) {
    return !s.removed && Math.abs(s.y) <= SHEET.halfWidth + SHEET.stoneR
      && s.x <= SHEET.backX + SHEET.stoneR && s.x >= SHEET.hogX - 26;
  }

  // Standard curling scoring: only the team owning the closest stone
  // scores, one point per stone closer than the opponent's best.
  function scoreEnd(stones) {
    const live = stones.filter(s => inHouse(s))
      .sort((a, b) => distToTee(a) - distToTee(b));
    if (!live.length) return { team: null, points: 0, counted: [] };
    const winner = live[0].team;
    const counted = [];
    for (const s of live) {
      if (s.team !== winner) break;
      counted.push(s.id);
    }
    return { team: winner, points: counted.length, counted };
  }

  // Deliver a stone from the hack: aim is a lateral offset at the house,
  // power scales the release speed, spin is -1..1 (handle direction).
  // Base speeds are tuned per shot type so the power bar reads honestly:
  // a draw at 50% power dies on the button on standard ice.
  const SHOT_SPEED = { draw: 21.3, guard: 20.1, takeout: 22.4, freeze: 21.0 };
  function deliver(stone, shot, aimY, power, spin) {
    const base = SHOT_SPEED[shot] || SHOT_SPEED.draw;
    const speed = base * (0.62 + power * 0.72);
    const dx = SHEET.teeX - SHEET.hackX;
    const dy = aimY - 0;
    const len = Math.hypot(dx, dy);
    stone.x = SHEET.hackX; stone.y = 0;
    stone.vx = dx / len * speed;
    stone.vy = dy / len * speed;
    stone.spin = spin;
    stone.moving = true;
    stone.delivered = true;
    stone.trail = [];
    return stone;
  }

  // Simulate a delivery to rest on a cloned sheet. The AI planner and the
  // aim-preview ghost both use this, so what you preview is what physics
  // will actually do (minus pebble wobble, which uses a fixed seed here).
  function simulate(stones, shot, aimY, power, spin, ice, sweepPlan) {
    const sim = cloneStones(stones.filter(s => !s.removed));
    const shooter = makeStone('sim', SHEET.hackX, 0);
    deliver(shooter, shot, aimY, power, spin);
    sim.push(shooter);
    const melt = makeMelt();
    let seed = 1234567;
    const rng = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
    const path = [{ x: shooter.x, y: shooter.y }];
    let t = 0;
    while (anyMoving(sim) && t < 30) {
      const sweeping = sweepPlan && sweepPlan(shooter, t) ? shooter.id : null;
      if (sweeping) layMelt(melt, shooter.x + shooter.vx * 0.09, shooter.y + shooter.vy * 0.09);
      step(sim, melt, 1 / 60, { ice, sweeping, rng });
      t += 1 / 60;
      if (path.length < 400 && t * 60 % 4 < 1) path.push({ x: shooter.x, y: shooter.y });
    }
    return { stones: sim, shooter, path, seconds: t };
  }

  return {
    SHEET, DEFAULT_ICE, SHOT_SPEED, makeStone, cloneStones, makeMelt,
    layMelt, meltAt, step, collide, anyMoving, distToTee, inHouse,
    inPlay, scoreEnd, deliver, simulate,
  };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = CurlPhysics;
