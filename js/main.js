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
    mods: null,           // skill/equipment physics multipliers
    state: 'menu',        // menu | playing | results
    sub: null,            // pick | aim | roll | sunk | bot | botdone | done
    run: null,
    sim: null,
    theme: null,
    aim: null,
    fx: [],
    shake: 0,
    shotCard: null,
    mulligan: { charged: false },
    preShot: null,
    ballHidden: false,
    botSim: null,
    botHidden: false,
    botStrokes: 0,
    botPre: null,
    rerollUsed: false,
    rescueUsed: false,
    tutorialActive: false,
    hintAimShown: false,
    dealtCards: null,
    cardRng: PC.rng.random(),
  };
  G.ctx = G.canvas.getContext('2d');
  PC.audio.setEnabled(G.save.sound);
  G.mods = PC.progress.getMods(G.save);
  PC.onLoadoutChange = () => { G.mods = PC.progress.getMods(G.save); };
  PC.ads.init();

  // weekly league: init / process rollover
  {
    const result = PC.league.ensure(G.save);
    PC.storage.persist(G.save);
    if (result && result.outcome !== 'stayed') {
      const tier = PC.LEAGUE_TIERS[result.newTier];
      setTimeout(() => {
        if (result.outcome === 'promoted') {
          PC.ui.toast(`🏅 Promoted to ${tier.icon} ${tier.name}! +🪙${result.reward}`, 3200);
          PC.audio.win();
        } else {
          PC.ui.toast(`Relegated to ${tier.icon} ${tier.name} — climb back!`, 3200);
        }
      }, 800);
    } else if (result && result.rank === 1) {
      setTimeout(() => PC.ui.toast(`👑 Division champion! +🪙${result.reward}`, 3200), 800);
    }
  }

  function vibrate(pattern) {
    if (navigator.vibrate) { try { navigator.vibrate(pattern); } catch (e) {} }
  }

  function addShake(v) { G.shake = Math.max(G.shake, v); }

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
      penalties: 0,
      notes: [],
    };
    G.tutorialActive = !G.save.tutorialDone && mode === 'quick';
    if (G.tutorialActive) G.run.holes[0] = PC.tutorialHole(themeId);
    beginRun();
  }

  // Tour matches: fixed seeds per round so courses are learnable.
  function startTour(tour, freeEntry) {
    G.lastMode = 'tour';
    G.lastTour = tour;
    const st = PC.progress.tourState(G.save, tour);
    const round = Math.min(st.round, tour.rounds - 1);
    G.run = {
      mode: 'versus',
      tour,
      stake: tour.stake,
      freeEntry,
      themeId: tour.theme,
      rng: PC.rng.random(),
      holes: [0, 1, 2].map((i) =>
        PC.genHole(PC.rng.make(PC.rng.hash(`${tour.id}-r${round}-h${i}`)), tour.theme, i)),
      holeIndex: 0,
      strokes: 0,
      scores: [],
      coins: 0,
      penalties: 0,
      notes: [],
      botId: tour.bot,
      holesWon: { p: 0, b: 0 },
      botScores: [],
    };
    G.tutorialActive = false;
    const bot = PC.BOTS[tour.bot];
    setTimeout(() => ui.toast(`⚔️ ${tour.name} R${round + 1} vs ${bot.icon} ${bot.name}`, 2400), 500);
    beginRun();
  }

  function beginRun() {
    G.theme = PC.THEMES[G.run.themeId];
    G.state = 'playing';
    PC.ads.gameplayStart();
    ui.showScreen(null);
    ui.show($('hud'), true);
    loadHole();
  }

  function enterTour(tour) {
    if (G.save.coins >= tour.stake) {
      G.save.coins -= tour.stake;
      PC.storage.persist(G.save);
      ui.toast(`Stake paid 🪙${tour.stake} — win the pot!`);
      startTour(tour, false);
    } else {
      PC.ads.showRewarded('stake', (ok) => {
        if (ok) { ui.toast('Free entry — win the pot!'); startTour(tour, true); }
        else ui.toast(`Need 🪙${tour.stake} to enter`);
      });
    }
  }

  function loadHole() {
    const hole = G.run.holes[G.run.holeIndex];
    G.sim = {
      hole,
      theme: G.theme,
      ballSpec: PC.BALLS[G.save.ball] || PC.BALLS.standard,
      mods: G.mods,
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
    G.botSim = null;
    G.botHidden = false;
    G.rerollUsed = false;
    G.rescueUsed = false;
    G.fx = [];
    G.aim = null;
    ui.show($('btn-mulligan'), false);
    ui.show($('btn-rescue'), false);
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
      G.sim.cardLv = G.save.cardLv[card.id] || 1;
      ui.hideCards();
      ui.show($('btn-reroll'), false);
      G.sub = 'aim';
      if (G.tutorialActive && !G.hintAimShown) {
        G.hintAimShown = true;
        ui.showHint('👆 Touch & drag anywhere to pull back, then release to shoot', 'center');
      }
    });
    ui.show($('btn-reroll'), !G.rerollUsed && !G.tutorialActive);
    ui.show($('btn-rescue'),
      G.run.strokes > 0 && !G.mulligan.charged && !G.rescueUsed && !G.tutorialActive && !!G.preShot);
    if (G.tutorialActive && !G.hintCardsShown) {
      G.hintCardsShown = true;
      ui.showHint('🃏 Pick a caddie card — each one bends this shot’s physics', 'bottom');
    }
  }

  function takeShot(dirx, diry, power) {
    ui.hideHint();
    G.preShot = { x: G.sim.ball.x, y: G.sim.ball.y, strokes: G.run.strokes };
    G.run.strokes++;
    if (G.shotCard === 'mulligan') G.mulligan.charged = true;
    ui.show($('btn-mulligan'), false);
    ui.show($('btn-rescue'), false);
    PC.physics.shoot(G.sim, dirx, diry, power);
    G.sub = 'roll';
    PC.audio.hit(power);
    vibrate(8);
    if (power > 0.85) addShake(0.25);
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

  function spawnSinkAnim(cup, color) {
    G.fx.push({ kind: 'dot', x: cup.x, y: cup.y, vx: 0, vy: 0, r: 10, color: color || '#ffffff', life: 0.35, maxLife: 0.35 });
  }

  function handleEvents() {
    for (const ev of G.sim.events) {
      if (ev.type === 'bounce') { PC.audio.bounce(); }
      else if (ev.type === 'bumper') {
        PC.audio.bumper();
        addShake(0.35);
        vibrate(6);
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
    vibrate(25);
    spawnFx(ev.x, ev.y, G.theme.colors.waterHi, 14);
    spawnFx(ev.x, ev.y, '#ffffff', 6, 'ring');
    G.run.strokes++; // penalty stroke
    G.run.penalties++;
    ui.toast(`Into ${G.theme.waterName}! +1 penalty`);
    G.sim.ball.x = G.preShot.x;
    G.sim.ball.y = G.preShot.y;
    afterShotSettled();
  }

  const NEAR_MISS = ['So close!', 'Lipped out!', 'Inches away!', 'Heartbreaker!'];

  function onStop(ev) {
    if (ev.sand) PC.audio.sand();
    const hole = G.sim.hole;
    const d = Math.hypot(G.sim.ball.x - hole.cup.x, G.sim.ball.y - hole.cup.y);
    if (d < 75 && d > hole.cupR) {
      ui.toast(NEAR_MISS[Math.floor(Math.random() * NEAR_MISS.length)]);
      PC.audio.almost();
      vibrate([10, 30, 10]);
    }
    afterShotSettled();
  }

  function afterShotSettled() {
    G.sim.card = null;
    ui.updateHud(G);
    const hole = G.sim.hole;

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
    vibrate([20, 40, 30]);
    addShake(0.5);
    const hole = G.sim.hole;
    spawnSinkAnim(hole.cup, (PC.BALLS[G.save.ball] || PC.BALLS.standard).color);
    spawnFx(hole.cup.x, hole.cup.y, '#ffd95e', 18);
    spawnFx(hole.cup.x, hole.cup.y, '#ffffff', 10, 'ring');
    G.ballHidden = true;
    G.sub = 'sunk';
    ui.hideCards();
    ui.show($('btn-mulligan'), false);
    ui.show($('btn-rescue'), false);
    if (G.run.strokes === 1) PC.ads.happy();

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
    if (G.sub === 'done' || G.sub === 'bot' || G.sub === 'botdone') return;
    G.sub = 'done';
    const hole = G.sim.hole;
    G.run.scores.push({ par: hole.par, strokes });
    G.run.coins += holeCoins(hole.par, strokes);
    if (strokes === 1) {
      G.save.stats.aces++;
      G.run.notes.push('Ace bonus!');
    }
    if (G.tutorialActive && G.run.holeIndex === 0) {
      G.save.tutorialDone = true;
      G.tutorialActive = false;
      PC.storage.persist(G.save);
      ui.hideHint();
      ui.toast('Nice! You’re ready. ⛳');
    }
    if (G.run.mode === 'versus') {
      startBotTurn();
      return;
    }
    advanceHole();
  }

  function advanceHole() {
    if (G.run.holeIndex < 2) {
      G.run.holeIndex++;
      loadHole();
    } else {
      finishRun();
    }
  }

  // ---------- Versus: the bot's turn ----------

  function startBotTurn() {
    G.sub = 'bot';
    ui.hideCards();
    ui.show($('btn-mulligan'), false);
    ui.show($('btn-rescue'), false);
    const hole = G.sim.hole;
    const bot = PC.BOTS[G.run.botId];
    G.botSim = {
      hole,
      theme: G.theme,
      ballSpec: PC.BALLS.standard,
      card: null,
      time: G.sim.time,
      events: [],
      ball: { x: hole.tee.x, y: hole.tee.y, vx: 0, vy: 0, moving: false, bounces: 0 },
    };
    G.botHidden = false;
    G.botStrokes = 0;
    G.botPre = null;
    ui.toast(`${bot.icon} ${bot.name}'s turn`, 1500);
    scheduleBotShot(1100);
  }

  function scheduleBotShot(delay) {
    setTimeout(() => {
      if (G.state !== 'playing' || G.sub !== 'bot' || !G.botSim) return;
      const bot = PC.BOTS[G.run.botId];
      const plan = PC.bot.planShot(G.botSim, bot.skill, G.cardRng);
      G.botPre = { x: G.botSim.ball.x, y: G.botSim.ball.y };
      G.botStrokes++;
      PC.physics.shoot(G.botSim, Math.cos(plan.ang), Math.sin(plan.ang), plan.pow);
      PC.audio.hit(plan.pow * 0.6);
    }, delay);
  }

  function botShotDone() {
    const hole = G.sim.hole;
    if (G.botStrokes >= hole.par + 4) {
      ui.toast(`${PC.BOTS[G.run.botId].icon} picks up`);
      resolveVersusHole(hole.par + 4);
    } else {
      scheduleBotShot(700);
    }
  }

  function handleBotEvents() {
    const bot = PC.BOTS[G.run.botId];
    for (const ev of G.botSim.events) {
      if (ev.type === 'bounce') PC.audio.bounce();
      else if (ev.type === 'bumper') { PC.audio.bumper(); spawnFx(G.botSim.ball.x, G.botSim.ball.y, '#cfd4ff', 5); }
      else if (ev.type === 'splash') {
        PC.audio.splash();
        spawnFx(ev.x, ev.y, G.theme.colors.waterHi, 10);
        G.botStrokes++;
        ui.toast(`${bot.icon} found ${G.theme.waterName}! +1`);
        G.botSim.ball.x = G.botPre.x;
        G.botSim.ball.y = G.botPre.y;
        botShotDone();
      }
      else if (ev.type === 'sink') {
        PC.audio.sink();
        spawnSinkAnim(G.sim.hole.cup, '#cfd4ff');
        spawnFx(G.sim.hole.cup.x, G.sim.hole.cup.y, '#cfd4ff', 12);
        G.botHidden = true;
        resolveVersusHole(G.botStrokes);
      }
      else if (ev.type === 'stop') botShotDone();
    }
    G.botSim.events.length = 0;
  }

  function resolveVersusHole(botStrokes) {
    if (G.sub === 'botdone') return;
    G.sub = 'botdone';
    G.run.botScores.push({ par: G.sim.hole.par, strokes: botStrokes });
    const ps = G.run.scores[G.run.scores.length - 1].strokes;
    let msg, color;
    if (ps < botStrokes) { G.run.holesWon.p++; msg = 'HOLE WON'; color = '#9dffb0'; PC.audio.coin(); }
    else if (ps > botStrokes) { G.run.holesWon.b++; msg = 'HOLE LOST'; color = '#ff8a8a'; }
    else { msg = 'HALVED'; color = '#ffffff'; }
    ui.sinkBanner(msg, color);
    ui.updateHud(G);
    setTimeout(advanceHole, 1400);
  }

  // ---------- Run end ----------

  function finishRun() {
    const total = G.run.scores.reduce((s, x) => s + (x.strokes - x.par), 0);
    const notes = [];
    let outcomeTitle = null;
    if (G.run.notes.length) notes.push(...G.run.notes);
    if (total < 0) { G.run.coins += 25; notes.push('Under par +25'); }
    if (G.run.penalties === 0) { G.run.coins += 15; notes.push('Splash-free +15'); }

    if (G.run.mode === 'quick') {
      if (total < 0) {
        G.save.hotStreak++;
        if (G.save.hotStreak > 1) {
          const bonus = Math.min(G.save.hotStreak * 5, 25);
          G.run.coins += bonus;
          notes.push(`🔥 Hot streak x${G.save.hotStreak} +${bonus}`);
        }
      } else {
        G.save.hotStreak = 0;
      }
      const pb = G.save.pb[G.run.themeId];
      if (pb === undefined || total < pb) {
        G.save.pb[G.run.themeId] = total;
        notes.push('🏆 New course best!');
      } else {
        notes.push(`Course best: ${ui.scoreLabel(pb)}${total === pb ? ' — tied it!' : ''}`);
      }
    }

    if (G.run.mode === 'daily') {
      const key = PC.todayKey();
      if (G.save.daily[key] === undefined) {
        G.run.coins += 50;
        notes.push('First daily +50');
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

    if (G.run.mode === 'versus') {
      const tour = G.run.tour;
      const bot = PC.BOTS[G.run.botId];
      const stake = G.run.stake;
      const { p, b } = G.run.holesWon;
      if (p > b) {
        G.run.coins += stake * 2;
        notes.push(`Won the pot 🪙${stake * 2}`);
        const st = PC.progress.tourState(G.save, tour);
        if (!st.done) {
          const newSt = { round: st.round + 1, done: st.round + 1 >= tour.rounds };
          G.save.tours[tour.id] = newSt;
          if (newSt.done) {
            G.run.coins += tour.reward;
            notes.push(`🏆 ${tour.name} CHAMPION +${tour.reward}`);
            const next = PC.progress.currentTour(G.save);
            if (next) notes.push(`${PC.THEMES[next.theme].icon} ${next.name} unlocked!`);
            outcomeTitle = '🏆 Tour Champion!';
          } else {
            notes.push(`Round ${newSt.round}/${tour.rounds} of ${tour.name}`);
            outcomeTitle = `You beat ${bot.name}!`;
          }
        } else {
          outcomeTitle = `You beat ${bot.name}!`;
        }
        PC.audio.win();
        PC.ads.happy();
      } else if (p === b) {
        if (!G.run.freeEntry) { G.run.coins += stake; notes.push('Drawn — stake returned'); }
        else notes.push('Drawn match');
        outcomeTitle = `Drew with ${bot.name}`;
      } else {
        notes.push('Stake lost — run it back?');
        outcomeTitle = `${bot.name} takes it`;
        PC.audio.lose();
      }
    }

    // XP + level-ups
    const beforeLv = PC.progress.levelFromXp(G.save.xp).level;
    const xpGain = PC.progress.runXp(G.run, total);
    G.save.xp += xpGain;
    const afterLv = PC.progress.levelFromXp(G.save.xp).level;
    notes.push(`+${xpGain} XP`);
    for (let lv = beforeLv + 1; lv <= afterLv; lv++) {
      const reward = PC.progress.levelReward(lv);
      G.run.coins += reward;
      notes.push(`⬆️ Level ${lv}! +🪙${reward}`);
      if (PC.progress.cardMaxLv(lv) > PC.progress.cardMaxLv(lv - 1)) {
        notes.push(`Card cap raised to Lv${PC.progress.cardMaxLv(lv)}`);
      }
    }
    if (afterLv > beforeLv) PC.audio.win();

    // league points
    PC.league.ensure(G.save);
    const lp = PC.league.pointsForRun(G.run, total);
    G.save.league.points += lp;
    notes.push(`🏅 +${lp} league pts (#${PC.league.myRank(G.save)})`);

    G.save.coins += G.run.coins;
    G.save.stats.runs++;
    G.save.runsCompleted++;
    if (G.save.stats.best === null || total < G.save.stats.best) G.save.stats.best = total;
    PC.storage.persist(G.save);
    if (G.run.mode !== 'versus') PC.audio.coin();
    PC.ads.gameplayStop();

    const showResults = () => {
      G.state = 'results';
      ui.show($('hud'), false);
      ui.hideCards();
      ui.buildResults(G, { coins: G.run.coins, notes, outcomeTitle });
    };
    // capped interstitial: every 3rd completed run
    if (G.save.runsCompleted % 3 === 0) PC.ads.showInterstitial(showResults);
    else showResults();
  }

  function quitRun() {
    G.state = 'menu';
    G.run = null;
    G.sim = null;
    G.botSim = null;
    PC.ads.gameplayStop();
    ui.hideHint();
    ui.show($('hud'), false);
    ui.hideCards();
    ui.show($('btn-mulligan'), false);
    ui.show($('btn-rescue'), false);
    ui.updateMenu(G);
    ui.showScreen('menu');
  }

  // ---------- Mulligan / rescue ----------

  function undoShot() {
    G.sim.ball.x = G.preShot.x;
    G.sim.ball.y = G.preShot.y;
    G.sim.ball.vx = 0; G.sim.ball.vy = 0;
    G.run.strokes = G.preShot.strokes;
    ui.show($('btn-mulligan'), false);
    ui.show($('btn-rescue'), false);
    PC.audio.card();
    ui.updateHud(G);
    enterCardPick();
  }

  $('btn-mulligan').addEventListener('click', () => {
    if (!G.mulligan.charged || !G.preShot) return;
    G.mulligan.charged = false;
    ui.toast('Mulligan! Shot undone');
    undoShot();
  });

  $('btn-rescue').addEventListener('click', () => {
    if (!G.preShot || G.rescueUsed) return;
    PC.ads.showRewarded('rescue', (ok) => {
      if (!ok || G.sub !== 'pick') return;
      G.rescueUsed = true;
      ui.toast('Shot undone!');
      undoShot();
    });
  });

  $('btn-reroll').addEventListener('click', () => {
    if (G.rerollUsed || G.sub !== 'pick') return;
    PC.ads.showRewarded('reroll', (ok) => {
      if (!ok || G.sub !== 'pick') return;
      G.rerollUsed = true;
      PC.audio.card();
      enterCardPick();
    });
  });

  $('btn-double').addEventListener('click', () => {
    if (G.state !== 'results' || !G.run || G.run.doubled || !G.run.coins) return;
    PC.ads.showRewarded('double', (ok) => {
      if (!ok || !G.run) return;
      G.run.doubled = true;
      G.save.coins += G.run.coins;
      PC.storage.persist(G.save);
      PC.audio.coin();
      ui.show($('btn-double'), false);
      $('results-coins').innerHTML = `+🪙 ${G.run.coins * 2} earned<small>📺 Doubled!</small>`;
    });
  });

  // ---------- Aiming input ----------
  // Power is normalized to the screen's short side so full power is always
  // physically reachable; pulling past max keeps adjusting the angle.

  let drag = null;

  function pullMax() {
    return Math.min(Math.max(Math.min(window.innerWidth, window.innerHeight) * 0.5, 180), 420);
  }

  G.canvas.addEventListener('pointerdown', (e) => {
    PC.audio.unlock();
    if (G.state !== 'playing' || G.sub !== 'aim') return;
    ui.hideHint();
    drag = { sx: e.clientX, sy: e.clientY, id: e.pointerId, max: pullMax(), maxed: false };
    G.canvas.setPointerCapture(e.pointerId);
    e.preventDefault();
  });

  G.canvas.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = drag.sx - e.clientX;
    const dy = drag.sy - e.clientY;
    const len = Math.hypot(dx, dy);
    if (len < 4) { G.aim = null; return; }
    const power = Math.min(len / drag.max, 1);
    if (power >= 0.999 && !drag.maxed) { drag.maxed = true; vibrate(12); }
    if (power < 0.999) drag.maxed = false;
    const dirx = dx / len, diry = dy / len;
    G.aim = { dirx, diry, power, previewPts: null };
    if (G.shotCard === 'windread' && power > 0.05) {
      const seconds = 1.4 + 0.4 * (G.sim.cardLv || 1);
      G.aim.previewPts = PC.physics.preview(G.sim, dirx, diry, power, seconds);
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
  $('btn-versus').addEventListener('click', () => {
    PC.audio.unlock(); PC.audio.tap();
    ui.buildTours(G, enterTour);
    ui.showScreen('tour');
  });
  $('btn-league').addEventListener('click', () => {
    PC.audio.tap();
    PC.league.ensure(G.save);
    PC.storage.persist(G.save);
    ui.buildLeague(G);
    ui.showScreen('league');
  });
  $('btn-profile').addEventListener('click', () => { PC.audio.tap(); ui.buildProfile(G); ui.showScreen('profile'); });
  $('btn-shop').addEventListener('click', () => { PC.audio.tap(); ui.buildShop(G, 'balls'); ui.showScreen('shop'); });
  $('btn-help').addEventListener('click', () => { PC.audio.tap(); ui.showScreen('help'); });
  $('btn-quit').addEventListener('click', quitRun);
  $('btn-again').addEventListener('click', () => {
    PC.audio.tap();
    if (G.lastMode === 'tour' && G.lastTour) enterTour(G.lastTour);
    else startRun(G.lastMode || 'quick');
  });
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
      G.shake = Math.max(0, G.shake - dt * 2.2);

      if (G.sub === 'roll') {
        PC.physics.step(G.sim, dt);
        handleEvents();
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

      if (G.sub === 'bot' && G.botSim) {
        G.botSim.time += dt;
        PC.physics.step(G.botSim, dt);
        handleBotEvents();
      }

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
