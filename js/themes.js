// Course themes: palette + hazard mix + physics flavor.
window.PC = window.PC || {};

PC.THEMES = {
  meadow: {
    id: 'meadow', name: 'Willow Meadow', icon: '🌳', price: 0,
    desc: 'Where every caddie learns the trade.',
    windMax: 55, muScale: 1.0, waterName: 'water',
    weights: { sand: 1, water: 1, ice: 0.2, bumper: 1, slope: 1 },
    colors: {
      bg1: '#2f8f4a', bg2: '#2a8344', fringe: '#1f6b36',
      wall: '#7a5230', wallTop: '#9a6c41',
      sand: '#e7cf8d', sandEdge: '#cdb273',
      water: '#2e7bd6', waterHi: '#5da3ec',
      ice: '#cfeaf5', slope: 'rgba(255,255,255,0.10)',
      sky: '#0b3d20',
    },
  },
  desert: {
    id: 'desert', name: 'Dune Drift', icon: '🌵', price: 300,
    desc: 'Sand everywhere. Hot gusty crosswinds.',
    windMax: 90, muScale: 1.0, waterName: 'oasis',
    weights: { sand: 2.5, water: 0.5, ice: 0, bumper: 0.8, slope: 1.2 },
    colors: {
      bg1: '#d2a25a', bg2: '#c89952', fringe: '#a87c3e',
      wall: '#8c5a33', wallTop: '#ad7647',
      sand: '#f2dca2', sandEdge: '#d4ba7e',
      water: '#2fa6a0', waterHi: '#67cdc7',
      ice: '#cfeaf5', slope: 'rgba(80,40,0,0.12)',
      sky: '#5e3f17',
    },
  },
  glacier: {
    id: 'glacier', name: 'Glacier Bay', icon: '🧊', price: 500,
    desc: 'Slick ice sheets over freezing water.',
    windMax: 70, muScale: 0.95, waterName: 'ice water',
    weights: { sand: 0.2, water: 1.3, ice: 3, bumper: 0.8, slope: 0.8 },
    colors: {
      bg1: '#7fb6c9', bg2: '#75accc', fringe: '#5b91a8',
      wall: '#4a6b8a', wallTop: '#6a8cab',
      sand: '#e8e2cd', sandEdge: '#c9c2ab',
      water: '#1d4f8f', waterHi: '#3e77bd',
      ice: '#ddf2fb', slope: 'rgba(255,255,255,0.16)',
      sky: '#16344a',
    },
  },
  volcano: {
    id: 'volcano', name: 'Caldera Club', icon: '🌋', price: 800,
    desc: 'Lava carries a one-stroke penalty. Obviously.',
    windMax: 45, muScale: 1.0, waterName: 'lava',
    weights: { sand: 0.6, water: 1.6, ice: 0, bumper: 2, slope: 1.3 },
    colors: {
      bg1: '#5a4a45', bg2: '#52423e', fringe: '#3a2d2a',
      wall: '#2c2220', wallTop: '#473733',
      sand: '#9c8d77', sandEdge: '#7e7160',
      water: '#e2541f', waterHi: '#ffa040',
      ice: '#cfeaf5', slope: 'rgba(255,120,40,0.14)',
      sky: '#26120c',
    },
  },
  space: {
    id: 'space', name: 'Lunar Links', icon: '🌌', price: 1200,
    desc: 'Low traction, brutal solar wind. Golf, evolved.',
    windMax: 120, muScale: 0.65, waterName: 'the void',
    weights: { sand: 0.4, water: 1, ice: 0.6, bumper: 1.5, slope: 0.6 },
    colors: {
      bg1: '#3c3358', bg2: '#372f51', fringe: '#262040',
      wall: '#6e5fa8', wallTop: '#9183cf',
      sand: '#b3a8d6', sandEdge: '#938ab0',
      water: '#10081f', waterHi: '#5333a0',
      ice: '#cdd9f8', slope: 'rgba(160,140,255,0.16)',
      sky: '#0d0a1c',
    },
  },
};

PC.THEME_ORDER = ['meadow', 'desert', 'glacier', 'volcano', 'space'];
