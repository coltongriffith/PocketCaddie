// Phase 1 progression: trainable skills, upgradeable club equipment, and
// tour ladders with entry stakes. Skills/equipment map onto physics
// multipliers ("mods") consumed by physics.js.
window.PC = window.PC || {};

PC.SKILLS = {
  power:    { id: 'power',    name: 'Power',    icon: '💪', max: 10, desc: '+3% shot power per level' },
  accuracy: { id: 'accuracy', name: 'Accuracy', icon: '🎯', max: 10, desc: 'Steadier Power Drives, longer aim guide' },
  spin:     { id: 'spin',     name: 'Spin',     icon: '🌀', max: 10, desc: 'Backspin brakes 15% harder per level' },
  recovery: { id: 'recovery', name: 'Recovery', icon: '🛟', max: 10, desc: 'Sand slows you 6% less per level' },
  touch:    { id: 'touch',    name: 'Touch',    icon: '🤏', max: 10, desc: '+2% cup sweet-spot per level' },
};

PC.CLUBS = {
  starter: { name: 'Starter Sticks', icon: '🏌️', price: 0,   rarity: 'Common', maxLv: 5,
    desc: 'Everyone starts somewhere.', stats: { power: 0 },                  growth: { power: 0.01 } },
  forged:  { name: 'Fairway Forged', icon: '⚒️', price: 250, rarity: 'Rare',   maxLv: 5,
    desc: 'Raw distance off the tee.',  stats: { power: 0.04 },               growth: { power: 0.02 } },
  aero:    { name: 'Aero Carbon',    icon: '🪶', price: 400, rarity: 'Rare',   maxLv: 5,
    desc: 'Surgical control.',          stats: { wobble: 0.15, guide: 0.10 }, growth: { wobble: 0.05, guide: 0.04 } },
  blades:  { name: 'Tour Blades',    icon: '👑', price: 900, rarity: 'Epic',   maxLv: 5,
    desc: 'The pro’s choice.',          stats: { power: 0.05, touch: 0.04 },  growth: { power: 0.015, touch: 0.015 } },
};

PC.TOURS = [
  { id: 't1', name: 'Willow Meadow Open',    theme: 'meadow',  bot: 'rookie', stake: 25,  rounds: 3, reward: 150 },
  { id: 't2', name: 'Dune Drift Classic',    theme: 'desert',  bot: 'pro',    stake: 50,  rounds: 3, reward: 300 },
  { id: 't3', name: 'Caldera Championship',  theme: 'volcano', bot: 'ace',    stake: 100, rounds: 3, reward: 600 },
];

PC.progress = (function () {
  function skillCost(lvl) {
    return Math.round(40 * Math.pow(lvl + 1, 1.7) / 5) * 5;
  }

  function clubUpgradeCost(club, lv) {
    return Math.round((60 + club.price * 0.25) * lv / 5) * 5;
  }

  // Combined physics multipliers from skills + equipped club level.
  function getMods(save) {
    const s = save.skills;
    const club = PC.CLUBS[save.club] || PC.CLUBS.starter;
    const lv = (save.clubLv && save.clubLv[save.club]) || 1;
    const cs = (stat) => (club.stats[stat] || 0) + (club.growth[stat] || 0) * (lv - 1);
    return {
      powerF:  1 + 0.03 * s.power + cs('power'),
      wobbleF: Math.max(0.25, (1 - 0.07 * s.accuracy) * (1 - cs('wobble'))),
      guideF:  1 + 0.06 * s.accuracy + cs('guide'),
      spinF:   1 + 0.15 * s.spin,
      sandF:   Math.max(0.3, 1 - 0.06 * s.recovery),
      capF:    1 + 0.02 * s.touch + cs('touch'),
    };
  }

  // One-line summary of a club's bonuses at a given level, for the shop.
  function clubSummary(club, lv) {
    const parts = [];
    const cs = (stat) => (club.stats[stat] || 0) + (club.growth[stat] || 0) * (lv - 1);
    if (cs('power')) parts.push(`+${Math.round(cs('power') * 100)}% power`);
    if (cs('wobble')) parts.push(`−${Math.round(cs('wobble') * 100)}% wobble`);
    if (cs('guide')) parts.push(`+${Math.round(cs('guide') * 100)}% aim guide`);
    if (cs('touch')) parts.push(`+${Math.round(cs('touch') * 100)}% sweet-spot`);
    return parts.length ? parts.join(', ') : 'No bonuses yet — upgrade it!';
  }

  function tourState(save, tour) {
    return save.tours[tour.id] || { round: 0, done: false };
  }

  function tourUnlocked(save, idx) {
    if (idx === 0) return true;
    return tourState(save, PC.TOURS[idx - 1]).done;
  }

  function currentTour(save) {
    for (let i = 0; i < PC.TOURS.length; i++) {
      if (tourUnlocked(save, i) && !tourState(save, PC.TOURS[i]).done) return PC.TOURS[i];
    }
    return null; // all tours conquered
  }

  return { skillCost, clubUpgradeCost, getMods, clubSummary, tourState, tourUnlocked, currentTour };
})();
