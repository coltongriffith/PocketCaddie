// DOM UI: screens, HUD, card picker, shop, profile, tours, results, toasts.
window.PC = window.PC || {};

PC.ui = (function () {
  const $ = (id) => document.getElementById(id);
  let toastTimer = null;

  const SCREENS = ['screen-menu', 'screen-shop', 'screen-help', 'screen-results', 'screen-profile', 'screen-tour', 'screen-league'];

  function show(el, on) { el.classList.toggle('hidden', !on); }

  function showScreen(name) {
    for (const s of SCREENS) show($(s), name && s === 'screen-' + name);
  }

  function toast(msg, ms) {
    const el = $('toast');
    el.textContent = msg;
    show(el, true);
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => show(el, false), ms || 1800);
  }

  function showHint(text, pos) {
    const el = $('hint');
    el.textContent = text;
    el.className = pos; // 'bottom' | 'center'
  }

  function hideHint() {
    $('hint').className = 'hidden';
  }

  function scoreLabel(total) {
    if (total === 0) return 'E';
    return total > 0 ? '+' + total : String(total);
  }

  function updateHud(G) {
    if (!G.run) return;
    const hole = G.sim.hole;
    $('hud-hole').textContent = `Hole ${G.run.holeIndex + 1}/3 · Par ${hole.par}`;
    $('hud-strokes').textContent = `Stroke ${G.run.strokes}`;
    if (G.run.mode === 'versus' && G.run.holesWon) {
      const bot = PC.BOTS[G.run.botId];
      $('hud-total').textContent = `You ${G.run.holesWon.p}–${G.run.holesWon.b} ${bot.icon}`;
    } else {
      const played = G.run.scores.reduce((s, x) => s + (x.strokes - x.par), 0);
      $('hud-total').textContent = scoreLabel(played);
    }
    $('hud-coins').textContent = `🪙 ${G.save.coins}`;
    const wind = hole.wind;
    const wEl = $('hud-wind-arrow');
    if (wind.mag < 10) {
      wEl.style.transform = 'none';
      wEl.textContent = '·';
      $('hud-wind-val').textContent = 'calm';
    } else {
      wEl.textContent = '➤';
      wEl.style.transform = `rotate(${Math.atan2(wind.y, wind.x)}rad)`;
      $('hud-wind-val').textContent = Math.round(wind.mag / 10);
    }
  }

  function holeBanner(G) {
    const el = $('hole-banner');
    const hole = G.sim.hole;
    el.innerHTML = `Hole ${G.run.holeIndex + 1} · Par ${hole.par}<small>${hole.label} — ${G.theme.name}</small>`;
    show(el, true);
    setTimeout(() => show(el, false), 1600);
  }

  function sinkBanner(text, color) {
    const el = $('sink-banner');
    el.textContent = text;
    el.style.color = color || '#fff';
    show(el, true);
    setTimeout(() => show(el, false), 1300);
  }

  function showCards(cards, onPick) {
    const list = $('card-list');
    list.innerHTML = '';
    for (const card of cards) {
      const div = document.createElement('div');
      div.className = 'caddie-card';
      div.innerHTML = `<div class="ic">${card.icon}</div><div class="nm">${card.name}</div><div class="ds">${card.desc}</div>`;
      div.addEventListener('pointerdown', (e) => {
        e.stopPropagation();
        PC.audio.card();
        onPick(card);
      });
      list.appendChild(div);
    }
    show($('card-bar'), true);
  }

  function hideCards() { show($('card-bar'), false); }

  function updateMenu(G) {
    $('menu-coins').textContent = `🪙 ${G.save.coins}`;
    const ball = PC.BALLS[G.save.ball];
    const club = PC.CLUBS[G.save.club] || PC.CLUBS.starter;
    const clubLv = (G.save.clubLv && G.save.clubLv[G.save.club]) || 1;
    const theme = PC.THEMES[G.save.course];
    const pb = G.save.pb[G.save.course];
    const pbTxt = pb !== undefined ? ` · Best ${scoreLabel(pb)}` : '';
    $('menu-loadout').textContent = `${ball.icon} ${ball.name} · ${club.icon} Lv${clubLv} · ${theme.icon}${pbTxt}`;
    $('btn-sound').textContent = G.save.sound ? '🔊' : '🔇';

    const cur = PC.progress.currentTour(G.save);
    if (cur) {
      const st = PC.progress.tourState(G.save, cur);
      $('btn-versus').innerHTML = `🏆 Tour Mode <span style="color:#ffd95e;font-size:13px">R${st.round + 1} · ${cur.name}</span>`;
    } else {
      $('btn-versus').innerHTML = '🏆 Tour Mode <span style="color:#ffd95e">All Champion! 👑</span>';
    }

    // level bar
    const lp = PC.progress.levelFromXp(G.save.xp);
    $('level-fill').style.width = `${Math.round((lp.into / lp.need) * 100)}%`;
    $('level-text').textContent = `Lv ${lp.level} · ${lp.into}/${lp.need} XP`;

    // league button
    if (G.save.league) {
      const tier = PC.LEAGUE_TIERS[G.save.league.tier];
      const rank = PC.league.myRank(G.save);
      $('btn-league').innerHTML = `🏅 League <span style="color:#ffd95e">${tier.icon} ${tier.name} · #${rank}</span>`;
    }

    if (G.save.hotStreak > 1) {
      $('btn-play').innerHTML = `▶ Quick Run <span style="color:#ffd95e">🔥x${G.save.hotStreak}</span>`;
    } else {
      $('btn-play').textContent = '▶ Quick Run';
    }

    const streakEl = $('daily-streak');
    const today = PC.todayKey();
    if (G.save.daily[today] !== undefined) {
      streakEl.textContent = `✓ ${scoreLabel(G.save.daily[today])}`;
    } else if (G.save.dailyStreak > 0) {
      streakEl.textContent = `🔥${G.save.dailyStreak}`;
    } else {
      streakEl.textContent = '';
    }
  }

  // ---------- Shop ----------

  function buildShop(G, tab) {
    $('shop-coins').textContent = `🪙 ${G.save.coins}`;
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === tab));
    const wrap = $('shop-items');
    wrap.innerHTML = '';
    if (tab === 'clubs') { buildClubShop(G, wrap); return; }
    if (tab === 'cards') { buildCardShop(G, wrap); return; }

    const defs = tab === 'balls' ? PC.BALLS : tab === 'trails' ? PC.TRAILS : PC.THEMES;
    const owned = tab === 'balls' ? G.save.balls : tab === 'trails' ? G.save.trails : G.save.courses;
    const equippedKey = tab === 'balls' ? 'ball' : tab === 'trails' ? 'trail' : 'course';

    for (const id of Object.keys(defs)) {
      const item = defs[id];
      const has = !!owned[id];
      const equipped = G.save[equippedKey] === id;
      const row = document.createElement('div');
      row.className = 'shop-item';
      const btnLabel = equipped ? 'Equipped' : has ? 'Equip' : `🪙 ${item.price}`;
      const btnClass = equipped ? 'equipped' : has ? 'equip' : (G.save.coins >= item.price ? 'buy' : 'buy cant');
      row.innerHTML = `
        <div class="sw">${item.icon}</div>
        <div class="info"><b>${item.name}</b><small>${item.desc}</small></div>
        <button class="${btnClass}">${btnLabel}</button>`;
      row.querySelector('button').addEventListener('click', () => {
        if (equipped) return;
        if (has) {
          G.save[equippedKey] = id;
          PC.audio.tap();
        } else if (G.save.coins >= item.price) {
          G.save.coins -= item.price;
          owned[id] = true;
          G.save[equippedKey] = id;
          PC.audio.buy();
          toast(`Unlocked ${item.name}!`);
        } else {
          PC.audio.denied();
          toast(`Need 🪙 ${item.price - G.save.coins} more`);
          return;
        }
        PC.storage.persist(G.save);
        if (PC.onLoadoutChange) PC.onLoadoutChange();
        buildShop(G, tab);
        updateMenu(G);
      });
      wrap.appendChild(row);
    }
  }

  function buildClubShop(G, wrap) {
    for (const id of Object.keys(PC.CLUBS)) {
      const club = PC.CLUBS[id];
      const has = !!G.save.clubs[id];
      const equipped = G.save.club === id;
      const lv = (G.save.clubLv && G.save.clubLv[id]) || 1;
      const row = document.createElement('div');
      row.className = 'shop-item';
      const summary = PC.progress.clubSummary(club, lv);
      let buttons = '';
      if (!has) {
        buttons = `<button class="${G.save.coins >= club.price ? 'buy' : 'buy cant'}" data-act="buy">🪙 ${club.price}</button>`;
      } else {
        buttons = `<button class="${equipped ? 'equipped' : 'equip'}" data-act="equip">${equipped ? 'Equipped' : 'Equip'}</button>`;
        if (lv < club.maxLv) {
          const cost = PC.progress.clubUpgradeCost(club, lv);
          buttons += `<button class="upg-btn" data-act="upgrade">↑Lv${lv + 1} 🪙${cost}</button>`;
        }
      }
      row.innerHTML = `
        <div class="sw">${club.icon}</div>
        <div class="info"><b>${club.name} ${has ? `· Lv${lv}` : ''} <span class="rarity-${club.rarity}">${club.rarity}</span></b><small>${club.desc}<br>${summary}</small></div>
        ${buttons}`;
      row.querySelectorAll('button').forEach((btn) => btn.addEventListener('click', () => {
        const act = btn.dataset.act;
        if (act === 'buy') {
          if (G.save.coins < club.price) { PC.audio.denied(); toast(`Need 🪙 ${club.price - G.save.coins} more`); return; }
          G.save.coins -= club.price;
          G.save.clubs[id] = true;
          G.save.clubLv[id] = 1;
          G.save.club = id;
          PC.audio.buy();
          toast(`Unlocked ${club.name}!`);
        } else if (act === 'equip') {
          if (equipped) return;
          G.save.club = id;
          PC.audio.tap();
        } else if (act === 'upgrade') {
          const cost = PC.progress.clubUpgradeCost(club, lv);
          if (G.save.coins < cost) { PC.audio.denied(); toast(`Need 🪙 ${cost - G.save.coins} more`); return; }
          G.save.coins -= cost;
          G.save.clubLv[id] = lv + 1;
          PC.audio.buy();
          toast(`${club.name} → Lv${lv + 1}!`);
        }
        PC.storage.persist(G.save);
        if (PC.onLoadoutChange) PC.onLoadoutChange();
        buildShop(G, 'clubs');
        updateMenu(G);
      }));
      wrap.appendChild(row);
    }
  }

  function buildCardShop(G, wrap) {
    const playerLv = PC.progress.levelFromXp(G.save.xp).level;
    const cap = PC.progress.cardMaxLv(playerLv);
    const note = document.createElement('p');
    note.className = 'tour-blurb';
    note.textContent = `Upgrade your caddie cards — effects scale with level. Card cap: Lv${cap} (raise it by levelling up).`;
    wrap.appendChild(note);
    for (const id of Object.keys(PC.CARDS)) {
      const card = PC.CARDS[id];
      const lv = G.save.cardLv[id] || 1;
      const maxLv = id === 'mulligan' ? 1 : 5;
      const row = document.createElement('div');
      row.className = 'shop-item';
      let btn;
      if (lv >= maxLv) btn = '<button class="equipped">MAX</button>';
      else if (lv >= cap) btn = `<button class="buy cant">Lv${(cap) * 2} req.</button>`;
      else {
        const cost = PC.progress.cardUpgradeCost(lv);
        btn = `<button class="${G.save.coins >= cost ? 'buy' : 'buy cant'}" data-cost="${cost}">↑Lv${lv + 1} 🪙${cost}</button>`;
      }
      row.innerHTML = `
        <div class="sw">${card.icon}</div>
        <div class="info"><b>${card.name} · Lv${lv}</b><small>${PC.progress.cardSummary(id, lv)}</small></div>
        ${btn}`;
      const b = row.querySelector('button');
      if (b.dataset.cost) {
        b.addEventListener('click', () => {
          const cost = +b.dataset.cost;
          if (G.save.coins < cost) { PC.audio.denied(); toast(`Need 🪙 ${cost - G.save.coins} more`); return; }
          G.save.coins -= cost;
          G.save.cardLv[id] = lv + 1;
          PC.storage.persist(G.save);
          PC.audio.buy();
          toast(`${card.name} → Lv${lv + 1}!`);
          buildShop(G, 'cards');
          updateMenu(G);
        });
      }
      wrap.appendChild(row);
    }
  }

  // ---------- League ----------

  function buildLeague(G) {
    $('league-coins').textContent = `🪙 ${G.save.coins}`;
    const tier = PC.LEAGUE_TIERS[G.save.league.tier];
    const msLeft = PC.league.weekTimeLeft();
    const days = Math.floor(msLeft / 86400000);
    const hours = Math.floor((msLeft % 86400000) / 3600000);
    $('league-head').innerHTML = `
      <span class="tier-name">${tier.icon} ${tier.name} Division</span>
      <small>Earn points from every run · resets in ${days}d ${hours}h</small>
      <small>Top 5 promote ⬆ · Bottom 5 relegate ⬇</small>`;
    const list = $('league-list');
    list.innerHTML = '';
    const rows = PC.league.standings(G.save);
    rows.forEach((r) => {
      if (r.rank === 6) {
        const z = document.createElement('div');
        z.className = 'league-zone';
        z.textContent = '— safe zone —';
        list.appendChild(z);
      }
      if (r.rank === 16) {
        const z = document.createElement('div');
        z.className = 'league-zone';
        z.textContent = '— relegation zone —';
        list.appendChild(z);
      }
      const div = document.createElement('div');
      div.className = 'league-row' + (r.rank <= 5 ? ' promote' : r.rank >= 16 ? ' demote' : '') + (r.you ? ' you' : '');
      div.innerHTML = `<span class="rk">${r.rank}</span><span class="nm">${r.you ? '⭐ You' : r.name}</span><span class="pt">${r.pts} pts</span>`;
      list.appendChild(div);
    });
  }

  // ---------- Profile (skills) ----------

  function buildProfile(G) {
    $('profile-coins').textContent = `🪙 ${G.save.coins}`;
    const trophies = PC.TOURS.filter((t) => PC.progress.tourState(G.save, t).done).length;
    const lp = PC.progress.levelFromXp(G.save.xp);
    const tier = G.save.league ? PC.LEAGUE_TIERS[G.save.league.tier] : null;
    $('profile-stats').innerHTML = `
      <span class="stat-chip">⛳ Lv ${lp.level}</span>
      ${tier ? `<span class="stat-chip">${tier.icon} ${tier.name}</span>` : ''}
      <span class="stat-chip">🏃 ${G.save.stats.runs} runs</span>
      <span class="stat-chip">⭐ Best ${G.save.stats.best === null ? '—' : scoreLabel(G.save.stats.best)}</span>
      <span class="stat-chip">🎯 ${G.save.stats.aces} aces</span>
      <span class="stat-chip">🏆 ${trophies}/${PC.TOURS.length} trophies</span>`;

    const wrap = $('skill-list');
    wrap.innerHTML = '';
    for (const id of Object.keys(PC.SKILLS)) {
      const def = PC.SKILLS[id];
      const lvl = G.save.skills[id];
      const maxed = lvl >= def.max;
      const cost = PC.progress.skillCost(lvl);
      const pips = '●'.repeat(lvl) + '○'.repeat(def.max - lvl);
      const row = document.createElement('div');
      row.className = 'skill-row';
      const btn = maxed
        ? '<button class="maxed">MAX</button>'
        : `<button class="${G.save.coins >= cost ? '' : 'cant'}">🪙 ${cost}</button>`;
      row.innerHTML = `
        <div class="sw">${def.icon}</div>
        <div class="info"><b>${def.name} · Lv${lvl}</b><small>${def.desc}</small><div class="skill-pips">${pips}</div></div>
        ${btn}`;
      row.querySelector('button').addEventListener('click', () => {
        if (maxed) return;
        if (G.save.coins < cost) { PC.audio.denied(); toast(`Need 🪙 ${cost - G.save.coins} more`); return; }
        G.save.coins -= cost;
        G.save.skills[id]++;
        PC.storage.persist(G.save);
        if (PC.onLoadoutChange) PC.onLoadoutChange();
        PC.audio.buy();
        buildProfile(G);
        updateMenu(G);
      });
      wrap.appendChild(row);
    }
  }

  // ---------- Tours ----------

  function buildTours(G, onEnter) {
    $('tour-coins').textContent = `🪙 ${G.save.coins}`;
    const wrap = $('tour-list');
    wrap.innerHTML = '';
    PC.TOURS.forEach((tour, idx) => {
      const theme = PC.THEMES[tour.theme];
      const bot = PC.BOTS[tour.bot];
      const unlocked = PC.progress.tourUnlocked(G.save, idx);
      const st = PC.progress.tourState(G.save, tour);
      const row = document.createElement('div');
      row.className = 'tour-row' + (unlocked ? '' : ' locked');
      const status = st.done
        ? '<span class="tour-progress">🏆 Champion</span>'
        : unlocked
          ? `<span class="tour-progress">Round ${st.round + 1}/${tour.rounds}</span>`
          : '🔒 Win the previous tour';
      row.innerHTML = `
        <div class="sw">${theme.icon}</div>
        <div class="info">
          <b>${tour.name}</b>
          <small>vs ${bot.icon} ${bot.name} · stake 🪙${tour.stake} · win the pot 🪙${tour.stake * 2}<br>${status}${st.done ? '' : ` · trophy bonus 🪙${tour.reward}`}</small>
        </div>
        <button ${unlocked ? '' : 'disabled'}>${st.done ? 'Replay' : 'Play'}</button>`;
      const btn = row.querySelector('button');
      if (unlocked) btn.addEventListener('click', () => { PC.audio.tap(); onEnter(tour); });
      wrap.appendChild(row);
    });
  }

  // ---------- Results ----------

  function termFor(strokes, par) {
    if (strokes === 1) return { text: 'ACE!', cls: 'great' };
    const d = strokes - par;
    if (d <= -2) return { text: 'EAGLE', cls: 'great' };
    if (d === -1) return { text: 'BIRDIE', cls: 'good' };
    if (d === 0) return { text: 'PAR', cls: '' };
    if (d === 1) return { text: 'BOGEY', cls: 'bad' };
    if (d === 2) return { text: 'DOUBLE', cls: 'bad' };
    return { text: '+' + d, cls: 'bad' };
  }

  function buildResults(G, summary) {
    const isVersus = G.run.mode === 'versus';
    $('results-title').textContent = summary.outcomeTitle ||
      (G.run.mode === 'daily' ? 'Daily Complete' : 'Run Complete');
    const card = $('scorecard');
    card.innerHTML = '';
    let total = 0;
    G.run.scores.forEach((s, i) => {
      total += s.strokes - s.par;
      const row = document.createElement('div');
      row.className = 'score-row';
      if (isVersus) {
        const bs = G.run.botScores[i];
        const botStr = bs ? bs.strokes : '—';
        const res = !bs ? { text: '—', cls: '' }
          : s.strokes < bs.strokes ? { text: 'WON', cls: 'good' }
          : s.strokes > bs.strokes ? { text: 'LOST', cls: 'bad' }
          : { text: 'HALVED', cls: '' };
        row.innerHTML = `<span>Hole ${i + 1} · Par ${s.par}</span><span>You ${s.strokes} · ${PC.BOTS[G.run.botId].icon} ${botStr}</span><span class="term ${res.cls}">${res.text}</span>`;
      } else {
        const t = termFor(s.strokes, s.par);
        row.innerHTML = `<span>Hole ${i + 1} · Par ${s.par}</span><span>${s.strokes} strokes</span><span class="term ${t.cls}">${t.text}</span>`;
      }
      card.appendChild(row);
    });
    const totalRow = document.createElement('div');
    totalRow.className = 'score-row total';
    if (isVersus) {
      const bot = PC.BOTS[G.run.botId];
      totalRow.innerHTML = `<span>Match</span><span>You ${G.run.holesWon.p} — ${G.run.holesWon.b} ${bot.icon} ${bot.name}</span>`;
    } else {
      totalRow.innerHTML = `<span>Total</span><span>${scoreLabel(total)}</span>`;
    }
    card.appendChild(totalRow);

    $('results-coins').innerHTML = `+🪙 ${summary.coins} earned<small>${summary.notes.join(' · ')}</small>`;
    const dbl = $('btn-double');
    dbl.textContent = `📺 Double Coins (+🪙${summary.coins})`;
    show(dbl, summary.coins > 0);
    showScreen('results');
  }

  return {
    $, show, showScreen, toast, updateHud, holeBanner, sinkBanner,
    showCards, hideCards, updateMenu, buildShop, buildProfile, buildTours,
    buildLeague, buildResults, termFor, scoreLabel, showHint, hideHint,
  };
})();
