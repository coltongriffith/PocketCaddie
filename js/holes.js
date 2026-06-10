// Procedural hole generation. World is 720 x 1080; tee at the bottom, cup near the top.
window.PC = window.PC || {};

PC.genHole = (function () {
  const W = 720, H = 1080;
  const MARGIN = 26; // implicit outer wall thickness (rendered fringe)

  function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }

  function baseHole(themeId) {
    return {
      w: W, h: H, themeId,
      par: 3, label: '',
      tee: { x: W / 2, y: H - 110 },
      cup: { x: W / 2, y: 150 },
      cupR: 15,
      wind: { x: 0, y: 0, mag: 0 },
      walls: [], bumpers: [], sand: [], water: [], ice: [], slopes: [],
      margin: MARGIN,
    };
  }

  function setWind(hole, rng, theme, scale) {
    const mag = rng.range(0, theme.windMax) * (scale === undefined ? 1 : scale);
    if (mag < 10) { hole.wind = { x: 0, y: 0, mag: 0 }; return; }
    const ang = rng.range(0, Math.PI * 2);
    hole.wind = { x: Math.cos(ang) * mag, y: Math.sin(ang) * mag, mag };
  }

  // Keep tee and cup approaches clear of hazards.
  function clearOf(hole, x, y, r) {
    const pads = [{ p: hole.tee, d: 110 }, { p: hole.cup, d: 80 }];
    return pads.every(({ p, d }) => Math.hypot(p.x - x, p.y - y) > d + r);
  }

  function addBumper(hole, rng, x, y, r, mover) {
    if (!clearOf(hole, x, y, r)) return;
    const b = { x, y, r };
    if (mover) {
      b.move = {
        axis: rng.chance(0.5) ? 'x' : 'y',
        amp: rng.range(50, 110),
        speed: rng.range(0.8, 1.6),
        phase: rng.range(0, Math.PI * 2),
      };
    }
    hole.bumpers.push(b);
  }

  function addSand(hole, x, y, r) {
    if (clearOf(hole, x, y, r)) hole.sand.push({ x, y, r });
  }

  function addIce(hole, x, y, w, h) {
    hole.ice.push({ x, y, w, h });
  }

  function sprinkle(hole, rng, theme, count) {
    // Theme-flavored decoration hazards in the midfield.
    const wsum = theme.weights;
    for (let i = 0; i < count; i++) {
      const x = rng.range(90, W - 90);
      const y = rng.range(250, H - 280);
      const roll = rng.next() * (wsum.sand + wsum.bumper + wsum.ice);
      if (roll < wsum.sand) addSand(hole, x, y, rng.range(38, 70));
      else if (roll < wsum.sand + wsum.bumper) addBumper(hole, rng, x, y, rng.range(20, 32), rng.chance(0.25));
      else if (clearOf(hole, x, y, 70)) addIce(hole, x - 70, y - 50, 140, 100);
    }
  }

  function maybeSlope(hole, rng, theme) {
    if (!rng.chance(Math.min(0.6, theme.weights.slope * 0.35))) return;
    const w = rng.range(150, 260), h = rng.range(120, 200);
    const x = rng.range(70, W - 70 - w), y = rng.range(300, H - 320 - h);
    const ang = rng.pick([0, Math.PI / 2, Math.PI, -Math.PI / 2]);
    const f = rng.range(160, 260);
    hole.slopes.push({ x, y, w, h, ax: Math.cos(ang) * f, ay: Math.sin(ang) * f });
  }

  // ---------- Templates ----------

  function tStraight(hole, rng, theme, diff) {
    hole.label = 'Fairway';
    hole.cup.x = rng.range(140, W - 140);
    hole.cup.y = rng.range(120, 200);
    sprinkle(hole, rng, theme, 2 + diff + rng.int(0, 2));
    maybeSlope(hole, rng, theme);
    setWind(hole, rng, theme, 0.7);
    hole.par = dist(hole.tee, hole.cup) > 860 || diff > 0 ? 3 : 2;
  }

  function tDogleg(hole, rng, theme, diff) {
    hole.label = 'Dogleg';
    const left = rng.chance(0.5);
    const wallY = rng.range(H * 0.42, H * 0.55);
    const wallW = rng.range(W * 0.52, W * 0.66);
    hole.walls.push({ x: left ? 0 : W - wallW, y: wallY, w: wallW, h: 34 });
    hole.cup.x = left ? rng.range(110, 240) : rng.range(W - 240, W - 110);
    hole.cup.y = rng.range(120, 190);
    // sand guarding the corner
    addSand(hole, left ? wallW + 90 : W - wallW - 90, wallY + rng.pick([-90, 110]), rng.range(45, 70));
    sprinkle(hole, rng, theme, 1 + diff);
    setWind(hole, rng, theme, 0.9);
    hole.par = 3 + (diff > 1 && rng.chance(0.5) ? 1 : 0);
  }

  function tIsland(hole, rng, theme, diff) {
    hole.label = 'The Carry';
    const bandY = rng.range(H * 0.36, H * 0.46);
    const bandH = rng.range(120, 160);
    const gapW = rng.range(110, 150) - diff * 10;
    const gapX = rng.range(110, W - 110 - gapW);
    hole.water.push({ x: 0, y: bandY, w: gapX, h: bandH });
    hole.water.push({ x: gapX + gapW, y: bandY, w: W - gapX - gapW, h: bandH });
    hole.cup.x = rng.range(150, W - 150);
    hole.cup.y = rng.range(130, bandY - 180);
    // a bumper or two beyond the water
    if (rng.chance(0.7)) addBumper(hole, rng, rng.range(120, W - 120), rng.range(220, bandY - 90), rng.range(20, 30), false);
    sprinkle(hole, rng, theme, diff);
    setWind(hole, rng, theme, 1.0);
    hole.par = 3;
  }

  function tBumperAlley(hole, rng, theme, diff) {
    hole.label = 'Pinball Alley';
    hole.cup.x = rng.range(150, W - 150);
    hole.cup.y = rng.range(120, 190);
    const n = 6 + diff * 2;
    for (let i = 0; i < n; i++) {
      const x = rng.range(90, W - 90);
      const y = rng.range(260, H - 300);
      addBumper(hole, rng, x, y, rng.range(20, 34), rng.chance(0.3));
    }
    setWind(hole, rng, theme, 0.6);
    hole.par = 3;
  }

  function tIceRink(hole, rng, theme, diff) {
    hole.label = 'The Rink';
    addIce(hole, 60, H * 0.28, W - 120, H * 0.42);
    hole.cup.x = rng.range(150, W - 150);
    hole.cup.y = rng.range(130, 200);
    // banks to play off
    hole.walls.push({ x: rng.range(120, 240), y: H * 0.3, w: 30, h: rng.range(140, 220) });
    hole.walls.push({ x: W - rng.range(150, 270), y: H * 0.52, w: 30, h: rng.range(140, 220) });
    if (diff > 0) addBumper(hole, rng, W / 2 + rng.range(-120, 120), H * 0.45, 26, rng.chance(0.5));
    setWind(hole, rng, theme, 0.8);
    hole.par = diff > 1 ? 3 : 2;
  }

  function tSlalom(hole, rng, theme, diff) {
    hole.label = 'The Squeeze';
    hole.cup.x = rng.range(180, W - 180);
    hole.cup.y = rng.range(120, 180);
    const rows = 3;
    for (let i = 0; i < rows; i++) {
      const y = 280 + i * rng.range(180, 220);
      const fromLeft = i % 2 === 0;
      const len = rng.range(W * 0.45, W * 0.6);
      hole.walls.push({ x: fromLeft ? 0 : W - len, y, w: len, h: 30 });
      addSand(hole, fromLeft ? len + 100 : W - len - 100, y + rng.pick([-80, 100]), rng.range(40, 60));
    }
    setWind(hole, rng, theme, 0.7);
    hole.par = 4;
  }

  const TEMPLATES = [
    { fn: tStraight,    w: 1.2 },
    { fn: tDogleg,      w: 1.0 },
    { fn: tIsland,      w: 1.0 },
    { fn: tBumperAlley, w: 0.9 },
    { fn: tIceRink,     w: 0.7 },
    { fn: tSlalom,      w: 0.8 },
  ];

  function pickTemplate(rng, holeIndex) {
    // Hole 1 of a run stays gentle; later holes can be anything.
    const opts = holeIndex === 0
      ? TEMPLATES.filter((t) => t.fn === tStraight || t.fn === tBumperAlley || t.fn === tIceRink)
      : TEMPLATES;
    const total = opts.reduce((s, t) => s + t.w, 0);
    let r = rng.next() * total;
    for (const t of opts) { r -= t.w; if (r <= 0) return t.fn; }
    return opts[0].fn;
  }

  // Remove hazards that ended up on top of the tee or cup despite checks
  // (water bands and walls are placed without clearOf, so fix the cup instead).
  function sanitize(hole) {
    const pads = [hole.tee, hole.cup];
    for (const p of pads) {
      // push cup/tee out of any wall
      for (const w of hole.walls) {
        if (p.x > w.x - 50 && p.x < w.x + w.w + 50 && p.y > w.y - 50 && p.y < w.y + w.h + 50) {
          p.y = (p.y < w.y + w.h / 2) ? w.y - 60 : w.y + w.h + 60;
        }
      }
      for (const r of hole.water) {
        if (p.x > r.x - 40 && p.x < r.x + r.w + 40 && p.y > r.y - 40 && p.y < r.y + r.h + 40) {
          p.y = (p.y < r.y + r.h / 2) ? r.y - 60 : r.y + r.h + 60;
        }
      }
    }
    hole.cup.x = Math.min(Math.max(hole.cup.x, 80), W - 80);
    hole.cup.y = Math.min(Math.max(hole.cup.y, 90), H - 90);
    hole.bumpers = hole.bumpers.filter((b) => clearOf(hole, b.x, b.y, b.r));
    hole.sand = hole.sand.filter((s) => Math.hypot(hole.cup.x - s.x, hole.cup.y - s.y) > s.r + 50);
  }

  return function genHole(rng, themeId, holeIndex) {
    const theme = PC.THEMES[themeId];
    const hole = baseHole(themeId);
    const diff = holeIndex; // 0..2 ramps difficulty inside a run
    pickTemplate(rng, holeIndex)(hole, rng, theme, diff);
    sanitize(hole);
    return hole;
  };
})();

// Hand-authored first hole for the tutorial: dead simple, no hazards,
// forgiving cup.
PC.tutorialHole = function (themeId) {
  return {
    w: 720, h: 1080, themeId,
    par: 2, label: 'First Tee',
    tee: { x: 360, y: 950 },
    cup: { x: 360, y: 230 },
    cupR: 18,
    wind: { x: 0, y: 0, mag: 0 },
    walls: [], bumpers: [], sand: [], water: [], ice: [], slopes: [],
    margin: 26,
  };
};
