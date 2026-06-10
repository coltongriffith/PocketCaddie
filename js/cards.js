// Caddie cards — one is picked before every shot and bends that shot's physics.
window.PC = window.PC || {};

PC.CARDS = {
  backspin: {
    id: 'backspin', name: 'Backspin', icon: '🌀',
    desc: 'Ball brakes hard once it slows. Stick the landing.',
  },
  punch: {
    id: 'punch', name: 'Punch Shot', icon: '🥊',
    desc: 'Low runner. Completely ignores the wind.',
    avail: (hole) => hole.wind.mag > 8,
  },
  lucky: {
    id: 'lucky', name: 'Lucky Bounce', icon: '🍀',
    desc: 'First bounce is boosted and bends toward the cup.',
  },
  magnet: {
    id: 'magnet', name: 'Magnet Pin', icon: '🧲',
    desc: 'The cup gently pulls your ball when it gets close.',
  },
  mulligan: {
    id: 'mulligan', name: 'Mulligan', icon: '↩️',
    desc: 'No effect now — but you may undo this shot after.',
  },
  power: {
    id: 'power', name: 'Power Drive', icon: '💥',
    desc: '+45% power, but the aim gets a little wild.',
  },
  sandcut: {
    id: 'sandcut', name: 'Sand Cutter', icon: '🏖️',
    desc: 'Bunkers don’t slow you down this shot.',
    avail: (hole) => hole.sand.length > 0,
  },
  windread: {
    id: 'windread', name: 'Wind Read', icon: '🧭',
    desc: 'See your true ball path while you aim.',
  },
};

// Deal 3 distinct cards valid for this hole.
PC.dealCards = function (rng, hole) {
  const pool = Object.values(PC.CARDS).filter((c) => !c.avail || c.avail(hole));
  return rng.shuffle(pool).slice(0, 3);
};
