// Pocket Caddie — main game controller.
window.PC = window.PC || {};

PC.todayKey = function () {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
};

(function () {
  const ui = PC.ui;
  const $ = ui.$;

  const G = {
    canvas: document.getElementById('game'),
    ctx: null,
    view: { scale: 1, ox: 0, oy: 0, dpr: 1 },
    save: PC.storage.load(),
    state: 'menu',        // menu | playing | results
    sub: null,            // pick | aim | roll | sunk | done
    run: null,
    sim: null,
    theme: null,
    aim: null,
    fx: [],
    shotCard: null,       // card id active for the current shot
    mulligan: { charged: false },
    preShot: null,        // { x, y, strokes } snapshot for water reset + mulligan
    ballHidden: false,
    dealtCards: null,
    cardRng: PC.rng.random(),
  };
  G.ctx = G.canvas.getContext('2d');
  PC.audio.setEnabled(G.save.sound);

  // ---------- View / resize ----------

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cw = window.innerWidth, ch = window.innerHeight;
    G.canvas.width = cw * dpr;
    G.canvas.height = ch * dpr;
    G.view.dpr = dpr;
    const W = 720, H = 1080;
    G.view.scale = Math.min(cw / W, ch / H);
    G.view.ox = (cw - W * G.view.scale) / 2;
    G.view.oy = (ch - H * G.view.scale) / 2;
  }
  window.addEventListener('resize', resize);
  resize();

  function toWorld(e) {
    const rect = G.canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left - G.view.ox) / G.view.scale,
      y: (e.clientY - rect.top - G.view.oy) / G.view.scale,
    };
  }

  // ---------- Run lifecycle ----------

  function startRun(mode) {
    G.lastMode = mode;
    let rng, themeId;
    if (mode === 'daily') {
      const key = PC.todayKey();
      rng = PC.rng.make(PC.rng.hash('pocket-caddie-' + key));
      const dayNum = Math.floor(Date.now() / 86400000);
      themeId = PC.THEME_ORDER[dayNum % PC.THEME_ORDER.length];
    } else {
      rng = PC.rng.random();
      themeId = G.save.course;
    }

    G.run = {
      mode,
      themeId,
      rng,
      holes: [0, 1, 2].map((i) => PC.genHole(rng, themeId, i)),
      holeIndex: 0,
      strokes: 0,
      scores: [],
      coins: 0,
      notes: [],
    };
    G.theme = PC.THEMES[themeId];
    G.state = 'playing';
    ui.showScreen(null);
    ui.show($('hud'), true);
    loadHole();
  }

  function loadHole() {
    const hole = G.run.holes[G.run.holeIndex];
    G.sim = {
      hole,
      theme: G.theme,
      ballSpec: PC.BALLS[G.save.ball] || PC.BALLS.standard,
      card: null,
      time: 0,
      events: [],
      shotRng: G.run.rng,
      ball: { x: hole.tee.x, y: hole.tee.y, vx: 0, vy: 0, moving: false, bounces: 0 },
    };
    G.run.strokes = 0;
    G.shotCard = null;
    G.mulligan.charged = false;
    G.preShot = null;
    G.ballHidden = false;
    G.fx = [];
    G.aim = null;
    ui.show($('btn-mulligan'), false);
    ui.updateHud(G);
    ui.holeBanner(G);
    enterCardPick();
  }

  function enterCardPick() {
    G.sub = 'pick';
    G.aim = null;
    G.dealtCards = PC.dealCards(G.cardRng, G.sim.hole);
    ui.showCards(G.dealtCards, (card) => {
      G.shotCard = card.id;
      G.sim.card = card.id === 'mulligan' ? null : card.id;
      ui.hideCards();
      G.sub = 'aim';
    });
  }

  function takeShot(dirx, diry, power) {
    G.preShot = { x: G.sim.ball.x, y: G.sim.ball.y, strokes: G.run.strokes };
    G.run.strokes++;
    if (G.shotCard === 'mulligan') G.mulligan.charged = true;
    ui.show($('btn-mulligan'), false);
    PC.physics.shoot(G.sim, dirx, diry, power);
    G.sub = 'roll';
    PC.audio.hit(power);
    ui.updateHud(G);
  }

  function spawnFx(x, y, color, count, kind) {
    for (let i = 0; i < (count || 8); i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 40 + Math.random() * 160;
      G.fx.push({
        kind: kind || 'dot',
        x, y,
        vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        r: 3 + Math.random() * 4,
        color,
        life: 0.6 + Math.random() * 0.4,
        maxLife: 1,
      });
    }
  }

  function handleEvents() {
    for (const ev of G.sim.events) {
      if (ev.type === 'bounce') { PC.audio.bounce(); }
      else if (ev.type === 'bumper') {
        PC.audio.bumper();
        spawnFx(G.sim.ball.x, G.sim.ball.y, '#ffd95e', 6);
      }
      else if (ev.type === 'splash') onWater(ev);
      else if (ev.type === 'sink') onSink();
      else if (ev.type === 'stop') onStop(ev);
    }
    G.sim.events.length = 0;
  }

  function onWater(ev) {
    PC.audio.splash();
    spawnFx(ev.x, ev.y, G.theme.colors.waterHi, 14);
    spawnFx(ev.x, ev.y, '#ffffff', 6, 'ring');
    G.run.strokes++; // penalty stroke
    const name = G.theme.waterName;
    ui.toast(`Into ${name}! +1 penalty`);
    G.sim.ball.x = G.preShot.x;
    G.sim.ball.y = G.preShot.y;
    afterShotSettled();
  }

  function onStop(ev) {
    if (ev.sand) PC.audio.sand();
    afterShotSettled();
  }

  function afterShotSettled() {
    G.sim.card = null;
    ui.updateHud(G);
    const hole = G.sim.hole;

    // mercy rule: cap a blowout hole
    if (G.run.strokes >= hole.par + 4) {
      ui.toast('Picking up — max strokes');
      finishHole(hole.par + 4);
      return;
    }
    if (G.mulligan.charged) ui.show($('btn-mulligan'), true);
    enterCardPick();
  }

  function onSink() {
    PC.audio.sink();
    const hole = G.sim.hole;
    spawnFx(hole.cup.x, hole.cup.y, '#ffd95e', 18);
    spawnFx(hole.cup.x, hole.cup.y, '#ffffff', 10, 'ring');
    G.ballHidden = true;
    G.sub = 'sunk';
    ui.hideCards();
    ui.show($('btn-mulligan'), false);

    const t = ui.termFor(G.run.strokes, hole.par);
    ui.sinkBanner(t.text, t.cls === 'great' ? '#ffd95e' : t.cls === 'bad' ? '#ff8a8a' : '#9dffb0');
    const strokes = G.run.strokes;
    setTimeout(() => finishHole(strokes), 1400);
  }

  function holeCoins(par, strokes) {
    let coins = 5;
    const d = strokes - par;
    if (strokes === 1) coins += 30;
    if (d <= -2) coins += 35;
    else if (d === -1) coins += 20;
    else if (d === 0) coins += 10;
    return coins;
  }

  function finishHole(strokes) {
    if (G.sub === 'done') return;
    G.sub = 'done';
    const hole = G.sim.hole;
    G.run.scores.push({ par: hole.par, strokes });
    const c = holeCoins(hole.par, strokes);
    G.run.coins += c;
    if (strokes === 1) {
      G.save.stats.aces++;
      G.run.notes.push('Ace bonus!');
    }
    if (G.run.holeIndex < 2) {
      G.run.holeIndex++;
      loadHole();
    } else {
      finishRun();
    }
  }

  function finishRun() {
    const total = G.run.scores.reduce((s, x) => s + (x.strokes - x.par), 0);
    const notes = [`${G.run.scores.length} holes`];
    if (G.run.notes.length) notes.push(...G.run.notes);
    if (total < 0) { G.run.coins += 25; notes.push('Under par +25'); }

    if (G.run.mode === 'daily') {
      const key = PC.todayKey();
      if (G.save.daily[key] === undefined) {
        G.run.coins += 50;
        notes.push('First daily +50');
        // streak: consecutive calendar days
        const yest = new Date(Date.now() - 86400000);
        const ymm = String(yest.getMonth() + 1).padStart(2, '0');
        const ydd = String(yest.getDate()).padStart(2, '0');
        const yKey = `${yest.getFullYear()}-${ymm}-${ydd}`;
        G.save.dailyStreak = (G.save.lastDaily === yKey) ? G.save.dailyStreak + 1 : 1;
        G.save.lastDaily = key;
        G.save.daily[key] = total;
      } else if (total < G.save.daily[key]) {
        G.save.daily[key] = total;
        notes.push('New daily best!');
      }
    }

    G.save.coins += G.run.coins;
    G.save.stats.runs++;
    if (G.save.stats.best === null || total < G.save.stats.best) G.save.stats.best = total;
    PC.storage.persist(G.save);
    PC.audio.coin();

    G.state = 'results';
    ui.show($('hud'), false);
    ui.hideCards();
    ui.buildResults(G, { coins: G.run.coins, notes });
  }

  function quitRun() {
    G.state = 'menu';
    G.run = null;
    G.sim = null;
    ui.show($('hud'), false);
    ui.hideCards();
    ui.show($('btn-mulligan'), false);
    ui.updateMenu(G);
    ui.showScreen('menu');
  }

  // ---------- Mulligan ----------

  $('btn-mulligan').addEventListener('click', () => {
    if (!G.mulligan.charged || !G.preShot) return;
    G.mulligan.charged = false;
    G.sim.ball.x = G.preShot.x;
    G.sim.ball.y = G.preShot.y;
    G.sim.ball.vx = 0; G.sim.ball.vy = 0;
    G.run.strokes = G.preShot.strokes;
    ui.show($('btn-mulligan'), false);
    ui.toast('Mulligan! Shot undone');
    PC.audio.card();
    ui.updateHud(G);
    enterCardPick();
  });

  // ---------- Aiming input ----------

  let drag = null;

  G.canvas.addEventListener('pointerdown', (e) => {
    PC.audio.unlock();
    if (G.state !== 'playing' || G.sub !== 'aim') return;
    drag = { sx: e.clientX, sy: e.clientY, id: e.pointerId };
    G.canvas.setPointerCapture(e.pointerId);
    e.preventDefault();
  });

  G.canvas.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = drag.sx - e.clientX;
    const dy = drag.sy - e.clientY;
    const len = Math.hypot(dx, dy);
    const power = Math.min(len / 260, 1);
    if (len < 4) { G.aim = null; return; }
    const dirx = dx / len, diry = dy / len;
    G.aim = { dirx, diry, power, previewPts: null };
    if (G.shotCard === 'windread' && power > 0.05) {
      G.aim.previewPts = PC.physics.preview(G.sim, dirx, diry, power, 2.2);
    }
    e.preventDefault();
  });

  function endDrag(e) {
    if (!drag || e.pointerId !== drag.id) return;
    drag = null;
    if (G.aim && G.aim.power > 0.07 && G.state === 'playing' && G.sub === 'aim') {
      takeShot(G.aim.dirx, G.aim.diry, G.aim.power);
    }
    G.aim = null;
  }
  G.canvas.addEventListener('pointerup', endDrag);
  G.canvas.addEventListener('pointercancel', endDrag);

  // ---------- Menu / screen buttons ----------

  $('btn-play').addEventListener('click', () => { PC.audio.unlock(); PC.audio.tap(); startRun('quick'); });
  $('btn-daily').addEventListener('click', () => { PC.audio.unlock(); PC.audio.tap(); startRun('daily'); });
  $('btn-shop').addEventListener('click', () => { PC.audio.tap(); ui.buildShop(G, 'balls'); ui.showScreen('shop'); });
  $('btn-help').addEventListener('click', () => { PC.audio.tap(); ui.showScreen('help'); });
  $('btn-quit').addEventListener('click', quitRun);
  $('btn-again').addEventListener('click', () => { PC.audio.tap(); startRun(G.lastMode || 'quick'); });
  $('btn-results-menu').addEventListener('click', quitRun);
  $('btn-sound').addEventListener('click', () => {
    G.save.sound = !G.save.sound;
    PC.audio.setEnabled(G.save.sound);
    PC.storage.persist(G.save);
    ui.updateMenu(G);
    if (G.save.sound) PC.audio.tap();
  });

  document.querySelectorAll('[data-back]').forEach((b) =>
    b.addEventListener('click', () => { PC.audio.tap(); ui.updateMenu(G); ui.showScreen('menu'); }));

  document.querySelectorAll('.tab').forEach((t) =>
    t.addEventListener('click', () => { PC.audio.tap(); ui.buildShop(G, t.dataset.tab); }));

  // ---------- Main loop ----------

  let lastT = performance.now();
  function frame(now) {
    const dt = Math.min((now - lastT) / 1000, 1 / 30);
    lastT = now;

    if (G.state === 'playing' && G.sim) {
      G.sim.time += dt;

      if (G.sub === 'roll') {
        PC.physics.step(G.sim, dt);
        handleEvents();
        // trail particles
        const ball = G.sim.ball;
        const sp = Math.hypot(ball.vx, ball.vy);
        if (ball.moving && sp > 120) {
          const trail = G.save.trail;
          let color = 'rgba(255,255,255,0.5)';
          if (trail === 'flame') color = ['#ff6b35', '#ffaa44', '#ff4444'][Math.floor(Math.random() * 3)];
          else if (trail === 'rainbow') color = `hsl(${(now / 4) % 360}, 90%, 60%)`;
          else if (trail === 'bubble') color = 'rgba(170,220,255,0.8)';
          G.fx.push({
            kind: trail === 'bubble' ? 'ring' : 'dot',
            x: ball.x, y: ball.y, vx: 0, vy: 0,
            r: trail === 'none' ? 3.5 : 5,
            color,
            life: 0.4, maxLife: 0.4,
          });
        }
      }

      // particles
      for (let i = G.fx.length - 1; i >= 0; i--) {
        const p = G.fx[i];
        p.life -= dt;
        p.x += (p.vx || 0) * dt;
        p.y += (p.vy || 0) * dt;
        if (p.life <= 0) G.fx.splice(i, 1);
      }

      PC.render.draw(G);
    }

    requestAnimationFrame(frame);
  }

  // ---------- Boot ----------

  ui.updateMenu(G);
  ui.showScreen('menu');
  requestAnimationFrame(frame);
})();
