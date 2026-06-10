// Save data: coins, unlocks, equipped gear, daily challenge records.
window.PC = window.PC || {};

PC.BALLS = {
  standard: { name: 'Standard',  icon: '⚪', price: 0,   desc: 'Trusty club ball. No frills.',                  rest: 1.0,  windF: 1.0,  muF: 1.0,  capF: 1.0,  color: '#f5f5f0' },
  bouncy:   { name: 'Bouncer',   icon: '🟠', price: 150, desc: 'Livelier off walls and bumpers.',               rest: 1.18, windF: 1.0,  muF: 1.0,  capF: 1.0,  color: '#ff9d45' },
  heavy:    { name: 'Anvil',     icon: '⚫', price: 200, desc: 'Barely feels the wind.',                        rest: 0.92, windF: 0.45, muF: 1.05, capF: 1.0,  color: '#9aa3ad' },
  smooth:   { name: 'Glider',    icon: '🔵', price: 250, desc: 'Rolls farther on every surface.',               rest: 1.0,  windF: 1.0,  muF: 0.8,  capF: 1.0,  color: '#5db7ff' },
  lucky:    { name: 'Lucky 7',   icon: '🟡', price: 400, desc: 'Bigger sweet spot — drops in easier.',          rest: 1.05, windF: 0.9,  muF: 0.95, capF: 1.35, color: '#ffd95e' },
};

PC.TRAILS = {
  none:    { name: 'Classic',  icon: '➖', price: 0,   desc: 'A subtle white wake.' },
  flame:   { name: 'Heater',   icon: '🔥', price: 120, desc: 'Leave fire in your wake.' },
  rainbow: { name: 'Prism',    icon: '🌈', price: 180, desc: 'Full spectrum roll.' },
  bubble:  { name: 'Fizz',     icon: '🫧', price: 150, desc: 'Bubbly little trail.' },
};

PC.storage = (function () {
  const KEY = 'pocketcaddie_save_v1';

  const DEFAULTS = {
    coins: 0,
    sound: true,
    balls: { standard: true },
    ball: 'standard',
    trails: { none: true },
    trail: 'none',
    courses: { meadow: true },
    course: 'meadow',
    daily: {},          // 'YYYY-MM-DD' -> best score (relative to par)
    dailyStreak: 0,
    lastDaily: '',
    pb: {},             // courseId -> best quick-run score
    hotStreak: 0,       // consecutive under-par quick runs
    botsBeaten: {},     // botId -> true
    skills: { power: 0, accuracy: 0, spin: 0, recovery: 0, touch: 0 },
    clubs: { starter: true },
    club: 'starter',
    clubLv: { starter: 1 },
    tours: {},          // tourId -> { round, done }
    tutorialDone: false,
    runsCompleted: 0,
    xp: 0,
    cardLv: { backspin: 1, punch: 1, lucky: 1, magnet: 1, mulligan: 1, power: 1, sandcut: 1, windread: 1 },
    league: null,       // initialized by PC.league.ensure()
    stats: { runs: 0, best: null, aces: 0 },
  };

  function load() {
    let data = {};
    try { data = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) {}
    const save = JSON.parse(JSON.stringify(DEFAULTS));
    for (const k of Object.keys(data)) {
      if (typeof DEFAULTS[k] === 'object' && DEFAULTS[k] !== null && !Array.isArray(DEFAULTS[k])) {
        save[k] = Object.assign({}, DEFAULTS[k], data[k]);
      } else if (data[k] !== undefined) {
        save[k] = data[k];
      }
    }
    return save;
  }

  function persist(save) {
    try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) {}
  }

  return { load, persist };
})();
