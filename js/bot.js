// Bot opponents for Versus mode. A bot plans by simulating candidate shots
// with the real physics engine and picking the best, then executes with
// skill-based noise. The same "opponent plays shots on the same hole"
// structure is what async online opponents will use later.
window.PC = window.PC || {};

PC.BOTS = {
  rookie: {
    id: 'rookie', name: 'Putt-Putt Pete', icon: '🐢', skill: 0.35, reward: 40,
    taunt: 'Slow and steady wins… sometimes.',
  },
  pro: {
    id: 'pro', name: 'Birdie Bot', icon: '🤖', skill: 0.65, reward: 90,
    taunt: 'Calculating optimal trajectory…',
  },
  ace: {
    id: 'ace', name: 'Ace Iverson', icon: '🦅', skill: 0.92, reward: 180,
    taunt: 'I don’t miss twice.',
  },
};

PC.BOT_ORDER = ['rookie', 'pro', 'ace'];

PC.bot = (function () {
  function clamp(v, lo, hi) { return Math.min(Math.max(v, lo), hi); }

  // The next bot on the ladder; once all are beaten, rematch the ace.
  function nextOpponent(save) {
    for (const id of PC.BOT_ORDER) if (!save.botsBeaten[id]) return id;
    return 'ace';
  }

  // Search candidate shots, score by outcome, return the best with noise.
  function planShot(sim, skill, rng) {
    const cup = sim.hole.cup;
    const ball = sim.ball;
    const baseAng = Math.atan2(cup.y - ball.y, cup.x - ball.x);
    const distToCup = Math.hypot(cup.x - ball.x, cup.y - ball.y);
    const directPow = clamp(distToCup / 950, 0.18, 1);

    const samples = Math.round(6 + skill * 30);
    let best = null, second = null;
    for (let i = 0; i < samples; i++) {
      let ang, pow;
      if (i === 0) { ang = baseAng; pow = directPow; }
      else if (i < samples * 0.6) {
        // refine around the direct line
        ang = baseAng + rng.range(-0.5, 0.5);
        pow = clamp(directPow * rng.range(0.6, 1.4), 0.15, 1);
      } else {
        // wild ideas: banks, big detours
        ang = baseAng + rng.range(-1.6, 1.6);
        pow = rng.range(0.2, 1);
      }
      const r = PC.physics.simulateShot(sim, Math.cos(ang), Math.sin(ang), pow, 4);
      const score = r.sunk ? 1e6 : -r.dist - (r.splash ? 900 : 0);
      const cand = { ang, pow, score };
      if (!best || score > best.score) { second = best; best = cand; }
      else if (!second || score > second.score) second = cand;
    }

    // low-skill bots sometimes commit to the wrong plan entirely
    let pick = best;
    if (second && rng.chance((1 - skill) * 0.45)) pick = second;

    // execution noise: low skill = shaky hands
    const err = 1 - skill;
    pick = { ang: pick.ang, pow: pick.pow };
    pick.ang += rng.range(-1, 1) * err * 0.30;
    pick.pow = clamp(pick.pow * (1 + rng.range(-1, 1) * err * 0.35), 0.15, 1);
    return pick;
  }

  return { nextOpponent, planShot };
})();
