// Weekly League: 20-player divisions with promotion/relegation across six
// tiers. Offline, the other 19 players are simulated rivals whose points
// accrue deterministically through the week (seeded per week+tier), so the
// board moves between sessions. Online later: swap the simulated division
// for a server one — the screen and scoring stay identical.
window.PC = window.PC || {};

PC.LEAGUE_TIERS = [
  { name: 'Bronze',   icon: '🥉', botMin: 15,  botMax: 80,  promoteReward: 0 },
  { name: 'Silver',   icon: '🥈', botMin: 35,  botMax: 120, promoteReward: 150 },
  { name: 'Gold',     icon: '🥇', botMin: 55,  botMax: 170, promoteReward: 250 },
  { name: 'Platinum', icon: '💠', botMin: 80,  botMax: 230, promoteReward: 400 },
  { name: 'Diamond',  icon: '💎', botMin: 110, botMax: 300, promoteReward: 650 },
  { name: 'Legend',   icon: '👑', botMin: 140, botMax: 380, promoteReward: 1000 },
];

PC.league = (function () {
  const WEEK_MS = 7 * 86400000;
  const FIRST = ['Sandy', 'Chip', 'Bogey', 'Birdie', 'Ace', 'Wedge', 'Divot', 'Fairway', 'Rusty', 'Bunker', 'Eagle', 'Mully', 'Slice', 'Hook', 'Putter', 'Tee', 'Flop', 'Draw'];
  const LAST = ['McSwing', 'Par-tee', "O'Green", 'Van Putt', 'Ironside', 'Lakeball', 'Gimme', 'Longdrive', 'Shanks', 'de Cup', 'Birdsong', 'Fivewood', 'Tap-in', 'Roughley', 'Caddyshack', 'Niblick'];

  function weekNum() { return Math.floor(Date.now() / WEEK_MS); }
  function weekElapsed() { return Math.min(1, Math.max(0, (Date.now() - weekNum() * WEEK_MS) / WEEK_MS)); }
  function weekTimeLeft() { return (weekNum() + 1) * WEEK_MS - Date.now(); }

  function makeBots(week, tier) {
    const rng = PC.rng.make(PC.rng.hash(`league-w${week}-t${tier}`));
    const t = PC.LEAGUE_TIERS[tier];
    const used = new Set();
    const out = [];
    while (out.length < 19) {
      const name = rng.pick(FIRST) + ' ' + rng.pick(LAST);
      if (used.has(name)) continue;
      used.add(name);
      out.push({
        name,
        target: t.botMin + rng.next() * (t.botMax - t.botMin),
        curve: 0.8 + rng.next() * 0.4,
      });
    }
    return out;
  }

  function botPts(bot, t01) {
    return Math.round(bot.target * Math.min(1, Math.pow(t01, bot.curve)));
  }

  // Sorted standings for a given week/tier at progress t01, with the player in.
  function standingsFor(week, tier, playerPts, t01) {
    const rows = makeBots(week, tier).map((b) => ({ name: b.name, pts: botPts(b, t01), you: false }));
    rows.push({ name: 'You', pts: playerPts, you: true });
    rows.sort((a, b) => b.pts - a.pts || (a.you ? -1 : 1)); // player wins ties
    rows.forEach((r, i) => { r.rank = i + 1; });
    return rows;
  }

  // Initialize league state and process week rollover. Returns the previous
  // week's result (once) so the UI can announce promotion/relegation.
  function ensure(save) {
    const now = weekNum();
    if (!save.league) {
      save.league = { week: now, tier: 0, points: 0, lastResult: null };
      return null;
    }
    if (save.league.week === now) return null;

    // finalize the old week at t=1
    const { week, tier, points } = save.league;
    const final = standingsFor(week, tier, points, 1);
    const rank = final.find((r) => r.you).rank;
    let newTier = tier;
    let reward = 0;
    let outcome = 'stayed';
    if (rank <= 5 && tier < PC.LEAGUE_TIERS.length - 1) {
      newTier = tier + 1;
      reward = PC.LEAGUE_TIERS[newTier].promoteReward;
      outcome = 'promoted';
    } else if (rank >= 16 && tier > 0) {
      newTier = tier - 1;
      outcome = 'demoted';
    }
    if (rank === 1) reward += 100; // division champion bonus
    save.coins += reward;
    const result = { week, tier, rank, newTier, reward, outcome };
    save.league = { week: now, tier: newTier, points: 0, lastResult: result };
    return result;
  }

  function standings(save) {
    return standingsFor(save.league.week, save.league.tier, save.league.points, weekElapsed());
  }

  function myRank(save) {
    return standings(save).find((r) => r.you).rank;
  }

  // League points earned by a finished run.
  function pointsForRun(run, total) {
    if (run.mode === 'versus') {
      const { p, b } = run.holesWon;
      if (p > b) return 18 + Math.round((run.stake || 0) / 5);
      if (p === b) return 8;
      return 4;
    }
    let pts = Math.max(2, Math.min(30, 10 - total * 4));
    if (run.mode === 'daily') pts += 5;
    return Math.round(pts);
  }

  return { ensure, standings, myRank, pointsForRun, weekTimeLeft };
})();
