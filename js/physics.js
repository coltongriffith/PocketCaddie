// Ball physics: rolling friction per surface, wind, slopes, walls, bumpers,
// water hazards, the cup, and all caddie-card modifiers.
window.PC = window.PC || {};

PC.physics = (function () {
  const MAX_POWER_SPEED = 1400;   // px/s at full pull
  const STOP_SPEED = 6;           // below this the ball is at rest
  const MU_GRASS = 1.4;           // exponential decay per second
  const MU_SAND = 6.0;
  const MU_ICE = 0.32;
  const LIN_DECEL = 26;           // small linear term so the ball truly stops
  const WALL_REST = 0.78;
  const SINK_SPEED = 330;
  const MAGNET_RADIUS = 150;
  const MAGNET_FORCE = 1000;
  const WIND_MIN_SPEED = 40;      // wind only pushes a moving ball

  // Skill/equipment multipliers; sims without mods (bots) play at baseline.
  const NEUTRAL_MODS = { powerF: 1, wobbleF: 1, guideF: 1, spinF: 1, sandF: 1, capF: 1 };
  function modsOf(sim) { return sim.mods || NEUTRAL_MODS; }
  // Level of the active caddie card (1-5); scales the card's effect.
  function cardLvOf(sim) { return sim.cardLv || 1; }

  function ballRadius() { return 10; }

  // Current position of a (possibly moving) bumper.
  function bumperPos(b, time) {
    if (!b.move) return { x: b.x, y: b.y };
    const off = Math.sin(time * b.move.speed + b.move.phase) * b.move.amp;
    return {
      x: b.x + (b.move.axis === 'x' ? off : 0),
      y: b.y + (b.move.axis === 'y' ? off : 0),
    };
  }

  function inRect(x, y, r) { return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h; }

  function surfaceAt(sim, x, y) {
    const { hole, theme, ballSpec, card } = sim;
    let mu = MU_GRASS;
    let ax = 0, ay = 0;
    let water = false;

    const m = modsOf(sim);
    const lc = cardLvOf(sim);
    // Sand Cutter Lv3+ is all-terrain: ice plays like grass too
    const allTerrain = card === 'sandcut' && lc >= 3;
    for (const r of hole.ice) if (inRect(x, y, r)) mu = allTerrain ? MU_GRASS : MU_ICE;
    for (const s of hole.sand) {
      if (Math.hypot(x - s.x, y - s.y) < s.r) {
        mu = (card === 'sandcut') ? MU_GRASS : MU_SAND * m.sandF;
        sim._inSand = true;
      }
    }
    for (const r of hole.water) if (inRect(x, y, r)) water = true;
    for (const sl of hole.slopes) if (inRect(x, y, sl)) { ax += sl.ax; ay += sl.ay; }

    mu *= theme.muScale * ballSpec.muF;
    if (card === 'backspin') {
      const speed = Math.hypot(sim.ball.vx, sim.ball.vy);
      if (speed < 280) mu *= 4 * m.spinF * (1 + 0.25 * (lc - 1));
    }
    return { mu, ax, ay, water };
  }

  function reflect(ball, nx, ny, rest) {
    const dot = ball.vx * nx + ball.vy * ny;
    if (dot >= 0) return false;
    ball.vx -= (1 + rest) * dot * nx;
    ball.vy -= (1 + rest) * dot * ny;
    return true;
  }

  // Lucky Bounce: boost + steer the first bounce toward the cup.
  function applyLucky(sim) {
    const ball = sim.ball;
    const speed = Math.hypot(ball.vx, ball.vy);
    if (speed < 1) return;
    const lc = cardLvOf(sim);
    const toCup = Math.atan2(sim.hole.cup.y - ball.y, sim.hole.cup.x - ball.x);
    const cur = Math.atan2(ball.vy, ball.vx);
    let d = toCup - cur;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    const cap = 0.45 + 0.08 * (lc - 1);
    const steer = Math.max(-cap, Math.min(cap, d));
    const ang = cur + steer;
    const newSpeed = speed * (1.25 + 0.05 * (lc - 1));
    ball.vx = Math.cos(ang) * newSpeed;
    ball.vy = Math.sin(ang) * newSpeed;
  }

  function handleBounce(sim, kind) {
    const ball = sim.ball;
    ball.bounces++;
    if (sim.card === 'lucky' && ball.bounces === 1) applyLucky(sim);
    sim.events.push({ type: kind });
  }

  function collide(sim) {
    const { hole, ball, ballSpec } = sim;
    const r = ballRadius();
    const rest = WALL_REST * ballSpec.rest;
    const m = hole.margin;

    // Outer boundary
    if (ball.x < m + r) { ball.x = m + r; if (reflect(ball, 1, 0, rest)) handleBounce(sim, 'bounce'); }
    if (ball.x > hole.w - m - r) { ball.x = hole.w - m - r; if (reflect(ball, -1, 0, rest)) handleBounce(sim, 'bounce'); }
    if (ball.y < m + r) { ball.y = m + r; if (reflect(ball, 0, 1, rest)) handleBounce(sim, 'bounce'); }
    if (ball.y > hole.h - m - r) { ball.y = hole.h - m - r; if (reflect(ball, 0, -1, rest)) handleBounce(sim, 'bounce'); }

    // Inner walls: closest-point pushout
    for (const w of hole.walls) {
      const cx = Math.max(w.x, Math.min(ball.x, w.x + w.w));
      const cy = Math.max(w.y, Math.min(ball.y, w.y + w.h));
      const dx = ball.x - cx, dy = ball.y - cy;
      const d2 = dx * dx + dy * dy;
      if (d2 < r * r) {
        let nx, ny, d = Math.sqrt(d2);
        if (d > 0.0001) { nx = dx / d; ny = dy / d; }
        else { // ball center inside the wall — push out the shortest way
          const dl = ball.x - w.x, dr = w.x + w.w - ball.x;
          const dt = ball.y - w.y, db = w.y + w.h - ball.y;
          const min = Math.min(dl, dr, dt, db);
          nx = min === dl ? -1 : min === dr ? 1 : 0;
          ny = min === dt ? -1 : min === db ? 1 : (nx === 0 ? 1 : 0);
          d = 0;
        }
        ball.x = cx + nx * r;
        ball.y = cy + ny * r;
        if (reflect(ball, nx, ny, rest)) handleBounce(sim, 'bounce');
      }
    }

    // Bumpers
    for (const b of hole.bumpers) {
      const p = bumperPos(b, sim.time);
      const dx = ball.x - p.x, dy = ball.y - p.y;
      const d = Math.hypot(dx, dy);
      const minD = b.r + r;
      if (d < minD && d > 0.0001) {
        const nx = dx / d, ny = dy / d;
        ball.x = p.x + nx * minD;
        ball.y = p.y + ny * minD;
        const speedIn = Math.hypot(ball.vx, ball.vy);
        if (reflect(ball, nx, ny, 0.9 * ballSpec.rest)) {
          // pinball kick for lively hits
          if (speedIn > 140) {
            const speedOut = Math.hypot(ball.vx, ball.vy);
            const target = Math.max(speedOut, Math.min(speedIn * 1.06, 460));
            const k = target / (speedOut || 1);
            ball.vx *= k; ball.vy *= k;
          }
          handleBounce(sim, 'bumper');
        }
      }
    }
  }

  function checkCup(sim) {
    const { hole, ball, ballSpec, card } = sim;
    const d = Math.hypot(ball.x - hole.cup.x, ball.y - hole.cup.y);
    const capR = hole.cupR * ballSpec.capF * modsOf(sim).capF;
    const speed = Math.hypot(ball.vx, ball.vy);
    const maxSink = card === 'magnet' ? SINK_SPEED + 70 + 15 * (cardLvOf(sim) - 1) : SINK_SPEED;

    if (d < capR) {
      if (speed <= maxSink) {
        ball.x = hole.cup.x; ball.y = hole.cup.y;
        ball.vx = 0; ball.vy = 0;
        ball.moving = false;
        sim.events.push({ type: 'sink' });
        return true;
      }
      // lip out: clip speed and shove sideways a touch
      ball.vx *= 0.72; ball.vy *= 0.72;
    }
    return false;
  }

  function step(sim, dt) {
    const ball = sim.ball;
    if (!ball.moving) return;

    // substeps: never move more than ~3px per integration step
    const speed0 = Math.hypot(ball.vx, ball.vy);
    const steps = Math.max(1, Math.ceil((speed0 * dt) / 3));
    const h = dt / steps;

    for (let i = 0; i < steps; i++) {
      if (!ball.moving) break;
      sim._inSand = false;
      const surf = surfaceAt(sim, ball.x, ball.y);

      // accelerations: slope + wind + magnet
      let ax = surf.ax, ay = surf.ay;
      const speed = Math.hypot(ball.vx, ball.vy);

      if (sim.card !== 'punch' && speed > WIND_MIN_SPEED) {
        ax += sim.hole.wind.x * sim.ballSpec.windF;
        ay += sim.hole.wind.y * sim.ballSpec.windF;
      }
      if (sim.card === 'magnet') {
        const lc = cardLvOf(sim);
        const radius = MAGNET_RADIUS + 25 * (lc - 1);
        const force = MAGNET_FORCE + 150 * (lc - 1);
        const dx = sim.hole.cup.x - ball.x, dy = sim.hole.cup.y - ball.y;
        const d = Math.hypot(dx, dy);
        if (d < radius && d > 1) {
          const f = force * (1 - d / radius);
          ax += (dx / d) * f;
          ay += (dy / d) * f;
        }
      }

      ball.vx += ax * h;
      ball.vy += ay * h;

      // friction
      const decay = Math.max(0, 1 - surf.mu * h);
      ball.vx *= decay;
      ball.vy *= decay;
      const sp = Math.hypot(ball.vx, ball.vy);
      if (sp > 0) {
        const lin = Math.min(sp, LIN_DECEL * h);
        ball.vx -= (ball.vx / sp) * lin;
        ball.vy -= (ball.vy / sp) * lin;
      }

      ball.x += ball.vx * h;
      ball.y += ball.vy * h;

      collide(sim);
      if (checkCup(sim)) return;

      if (surf.water) {
        ball.vx = 0; ball.vy = 0;
        ball.moving = false;
        sim.events.push({ type: 'splash', x: ball.x, y: ball.y });
        return;
      }

      const slopeForce = Math.hypot(surf.ax, surf.ay);
      if (Math.hypot(ball.vx, ball.vy) < STOP_SPEED && slopeForce < 40) {
        ball.vx = 0; ball.vy = 0;
        ball.moving = false;
        sim.events.push({ type: 'stop', sand: sim._inSand });
        return;
      }
    }
  }

  function shoot(sim, dirx, diry, power01) {
    const m = modsOf(sim);
    const lc = cardLvOf(sim);
    let speed = MAX_POWER_SPEED * power01 * m.powerF;
    let ang = Math.atan2(diry, dirx);
    if (sim.card === 'power') {
      speed *= 1.45 + 0.05 * (lc - 1);
      ang += (sim.shotRng ? (sim.shotRng.next() * 2 - 1) : (Math.random() * 2 - 1))
        * 0.07 * m.wobbleF * (1 - 0.1 * (lc - 1));
    }
    if (sim.card === 'punch' || sim.card === 'sandcut') {
      speed *= 1 + 0.04 * (lc - 1);
    }
    sim.ball.vx = Math.cos(ang) * speed;
    sim.ball.vy = Math.sin(ang) * speed;
    sim.ball.moving = true;
    sim.ball.bounces = 0;
  }

  // Wind Read preview: clone the sim, run it forward, return sampled points.
  function preview(sim, dirx, diry, power01, seconds) {
    const clone = {
      hole: sim.hole,
      theme: sim.theme,
      ballSpec: sim.ballSpec,
      mods: sim.mods,
      cardLv: sim.cardLv,
      card: sim.card === 'power' ? null : sim.card, // don't leak power randomness
      time: sim.time,
      events: [],
      ball: { x: sim.ball.x, y: sim.ball.y, vx: 0, vy: 0, moving: true, bounces: 0 },
    };
    let speed = MAX_POWER_SPEED * power01 * modsOf(sim).powerF;
    if (sim.card === 'power') speed *= 1.45;
    const ang = Math.atan2(diry, dirx);
    clone.ball.vx = Math.cos(ang) * speed;
    clone.ball.vy = Math.sin(ang) * speed;

    const pts = [];
    const dt = 1 / 60;
    const n = Math.floor(seconds / dt);
    for (let i = 0; i < n; i++) {
      step(clone, dt);
      clone.time += dt;
      if (i % 3 === 0) pts.push({ x: clone.ball.x, y: clone.ball.y });
      if (!clone.ball.moving) break;
    }
    return pts;
  }

  // Simulate a complete shot on a cloned sim; used by bot AI to plan.
  function simulateShot(sim, dirx, diry, power01, seconds) {
    const clone = {
      hole: sim.hole,
      theme: sim.theme,
      ballSpec: sim.ballSpec,
      mods: sim.mods,
      card: null,
      time: sim.time,
      events: [],
      ball: { x: sim.ball.x, y: sim.ball.y, vx: 0, vy: 0, moving: true, bounces: 0 },
    };
    const speed = MAX_POWER_SPEED * power01 * modsOf(sim).powerF;
    const ang = Math.atan2(diry, dirx);
    clone.ball.vx = Math.cos(ang) * speed;
    clone.ball.vy = Math.sin(ang) * speed;

    const dt = 1 / 60;
    const n = Math.floor((seconds || 4) / dt);
    for (let i = 0; i < n; i++) {
      step(clone, dt);
      clone.time += dt;
      if (!clone.ball.moving) break;
    }
    let sunk = false, splash = false;
    for (const e of clone.events) {
      if (e.type === 'sink') sunk = true;
      if (e.type === 'splash') splash = true;
    }
    return {
      x: clone.ball.x, y: clone.ball.y, sunk, splash,
      dist: Math.hypot(clone.ball.x - sim.hole.cup.x, clone.ball.y - sim.hole.cup.y),
    };
  }

  return { step, shoot, preview, simulateShot, bumperPos, ballRadius, MAX_POWER_SPEED };
})();
