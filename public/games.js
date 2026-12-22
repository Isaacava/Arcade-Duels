// Deterministic 60Hz game simulations shared by browser + server.
// The added games are adapted from the user's Telegram game project. Browser and
// server both execute the same engines; the server awards the score by replay.
(function (root) {
  'use strict';
  const DRIFT_FRAMES = 3600;
  const MAX_INPUTS = 5000;
  const random = seed => {
    let s = seed >>> 0 || 1;
    return () => {
      s ^= s << 13; s >>>= 0;
      s ^= s >>> 17;
      s ^= s << 5; s >>>= 0;
      return s >>> 0;
    };
  };
  const G = { N: DRIFT_FRAMES, MAX_INPUTS };
  const DF = typeof module !== 'undefined' ? require('./defenders-engine.js') : root.DFEngine;
  const Dojo = typeof module !== 'undefined' ? require('./dojo-engine.js') : root.DojoEngine;
  const Wave = typeof module !== 'undefined' ? require('./wave-engine.js') : root.WaveEngine;

  // Drift Boss: retain the original Arcade Duels track generator.
  const driftRandom = seed => () => { let s = seed | 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  G.drift = {
    maxFrames: DRIFT_FRAMES, maxAction: 1,
    init(seed) {
      const next = driftRandom(seed), CX = [], Y = [];
      let cx = 0, y = 0, side = 1, nextBend = 60 + next() * 80;
      for (let t = 0; t < DRIFT_FRAMES + 2; t++) {
        CX.push(cx); Y.push(y);
        const v = 2 + t * .0008; cx += side * v; y += v;
        if (y >= nextBend) { side = -side; nextBend += 60 + next() * 80; }
      }
      return { CX, Y, x: 0, d: 1, t: 0, dead: 0, score: 0 };
    },
    step(s, c) {
      if (c >= 0) s.d = c ? -1 : 1;
      s.x += s.d * (2 + s.t * .0008); s.t++;
      if (Math.abs(s.x - s.CX[s.t]) > 24) s.dead = 1;
      s.score = Math.floor(s.Y[s.t]);
    }
  };

  // Earth Defenders: action encodes direction and fire state in one replay event.
  // 0 idle, 1 left, 2 right, 3 fire, 4 left+fire, 5 right+fire.
  G.defenders = {
    maxFrames: DF.MAX_FRAMES, maxAction: 5,
    init(seed) {
      const events = [], engine = new DF(seed, events);
      return { engine, events, t: 0, dead: false, score: 0 };
    },
    step(s, c) {
      if (c >= 0) {
        const map = [[0,0],[-1,0],[1,0],[0,1],[-1,1],[1,1]][c];
        s.events.push([s.t, map[0], map[1]]);
      }
      s.engine.step(); s.t = s.engine.frame;
      s.dead = s.engine.over; s.score = s.engine.score;
    }
  };

  // Karate Kiddo: tap the left/right side of the pole; the server mirror is DojoEngine.
  G.dojo = {
    maxFrames: Dojo.MAX_FRAMES, maxAction: 1,
    init(seed) {
      const events = [], engine = new Dojo(seed, events);
      return { engine, events, t: 0, dead: false, score: 0 };
    },
    step(s, c) {
      if (c >= 0) s.events.push([s.t, c]);
      s.engine.step(); s.t = s.engine.frame;
      s.dead = s.engine.over; s.score = s.engine.score;
    }
  };

  // Neon Waves: hold to rise, release to dive through the generated corridor.
  G.wave = {
    maxFrames: Wave.MAX_FRAMES, maxAction: 1,
    init(seed) {
      const events = [], engine = new Wave(seed, events);
      return { engine, events, t: 0, dead: false, score: 0 };
    },
    step(s, c) {
      if (c >= 0) s.events.push([s.t, c]);
      s.engine.step(); s.t = s.engine.frame;
      s.dead = s.engine.over; s.score = s.engine.score;
    }
  };

  // Versus 2048: seeded opening tiles and seeded subsequent spawns, replayed as a single run.
  // Actions: 0 left, 1 right, 2 up, 3 down. Invalid/no-op moves do not spawn tiles.
  const board2048 = {
    spawn(board, next) {
      const empty = [];
      for (let i = 0; i < 16; i++) if (board[i] === 0) empty.push(i);
      if (!empty.length) return board;
      const pos = empty[next() % empty.length];
      board[pos] = next() % 10 === 0 ? 4 : 2;
      return board;
    },
    slide(board, dir) {
      const out = board.slice(); let gain = 0;
      for (let line = 0; line < 4; line++) {
        const idx = [];
        for (let j = 0; j < 4; j++) {
          idx.push(dir === 0 ? line * 4 + j : dir === 1 ? line * 4 + (3-j) : dir === 2 ? j * 4 + line : (3-j) * 4 + line);
        }
        const values = idx.map(i => board[i]).filter(Boolean), merged = [];
        for (let j = 0; j < values.length; j++) {
          if (j + 1 < values.length && values[j] === values[j+1]) {
            const v = values[j] * 2; merged.push(v); gain += v; j++;
          } else merged.push(values[j]);
        }
        while (merged.length < 4) merged.push(0);
        idx.forEach((i,j) => { out[i] = merged[j]; });
      }
      return { board: out, gain, changed: out.some((v,i) => v !== board[i]) };
    },
    hasMoves(board) {
      if (board.some(v => v === 0)) return true;
      for (let r=0;r<4;r++) for (let c=0;c<4;c++) {
        const v=board[r*4+c];
        if ((c<3 && board[r*4+c+1]===v) || (r<3 && board[(r+1)*4+c]===v)) return true;
      }
      return false;
    }
  };
  G['2048'] = {
    maxFrames: 3600, maxAction: 3,
    init(seed) {
      const next = random(seed), board = Array(16).fill(0);
      board2048.spawn(board,next); board2048.spawn(board,next);
      return { board, next, t: 0, dead: false, score: 0, moves: 0, maxTile: Math.max(...board) };
    },
    step(s,c) {
      if (c >= 0) {
        const moved = board2048.slide(s.board,c);
        if (moved.changed) {
          s.board = board2048.spawn(moved.board,s.next); s.score += moved.gain;
          s.moves++; s.maxTile = Math.max(...s.board);
          if (!board2048.hasMoves(s.board)) s.dead = true;
        }
      }
      s.t++;
      if (s.t >= 3600) s.dead = true;
    }
  };

  const actionBounds = { drift:1, defenders:5, dojo:1, wave:1, '2048':3 };
  G.run = (game, seed, inputs) => {
    const def = G[game];
    if (!def || typeof def.init !== 'function' || !Array.isArray(inputs) || inputs.length > MAX_INPUTS) return 0;
    let last = -9;
    for (const event of inputs) {
      if (!Array.isArray(event) || event.length !== 2 || !Number.isInteger(event[0]) || !Number.isInteger(event[1]) ||
          event[0] < 0 || event[0] >= def.maxFrames || event[1] < 0 || event[1] > actionBounds[game] || event[0] - last < 3) return 0;
      last = event[0];
    }
    const s = def.init(seed);
    let i = 0;
    for (let t=0; t<def.maxFrames && !s.dead; t++) {
      let action = -1;
      if (i < inputs.length && inputs[i][0] === t) action = inputs[i++][1];
      def.step(s,action);
    }
    return Number.isFinite(s.score) ? Math.floor(s.score) : 0;
  };

  root.G = G;
  if (typeof module !== 'undefined') module.exports = G;
})(typeof window !== 'undefined' ? window : globalThis);
