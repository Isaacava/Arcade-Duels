// Deterministic 60Hz sims shared by browser + server. Only + - * / used (no Math.sin etc) so results match everywhere.
(function (g) {
  const N = 3600, R = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const G = { N };
  // Drift Boss style: hold = turn one way, release = other way. Stay on the zigzag road.
  G.drift = {
    init(seed) {
      const r = R(seed), CX = [], Y = []; let cx = 0, y = 0, sl = 1, nb = 60 + r() * 80;
      for (let t = 0; t < N + 200; t++) { CX.push(cx); Y.push(y); const v = 2 + t * .0008; cx += sl * v; y += v; if (y >= nb) { sl = -sl; nb += 60 + r() * 80; } }
      return { CX, Y, x: 0, d: 1, t: 0, dead: 0, score: 0 };
    },
    step(s, c) {
      if (c >= 0) s.d = c ? -1 : 1;
      s.x += s.d * (2 + s.t * .0008); s.t++;
      if (Math.abs(s.x - s.CX[s.t]) > 24) s.dead = 1;
      s.score = Math.floor(s.Y[s.t]);
    }
  };
  // Wave: hold = up, release = down, fly through the shrinking corridor.
  G.wave = {
    init(seed) {
      const r = R(seed), C = []; let c = 150, k = 0, st = 0;
      for (let t = 0; t < N + 100; t++) {
        if (k <= 0) { k = 30 + (r() * 40 | 0); const tg = Math.min(220, Math.max(80, c + (r() - .5) * 2 * k * 2.2)); st = (tg - c) / k; }
        c += st; k--; C.push(c);
      }
      return { C, y: 150, h: 0, t: 0, dead: 0, score: 0 };
    },
    step(s, c) {
      if (c >= 0) s.h = c;
      s.y += s.h ? -3 : 3;
      if (Math.abs(s.y - s.C[s.t]) > Math.max(70, 130 - s.t * .015) / 2) s.dead = 1;
      s.t++; s.score = s.t;
    }
  };
  // Ninja: sticks fall in 3 lanes, slash the lane when a stick is in the zone. 3 lives.
  G.ninja = {
    init(seed) {
      const r = R(seed), S = []; let t = 20;
      while (t < N) { S.push({ t, l: r() * 3 | 0, sp: 4 + t * .0015, done: 0 }); t += Math.max(14, 40 - (t / 90 | 0) + (r() * 10 | 0)); }
      return { S, t: 0, live: 3, dead: 0, score: 0 };
    },
    step(s, c) {
      if (c >= 0) {
        const q = s.S.find(q => !q.done && q.l === c && (s.t - q.t) * q.sp >= 300 && (s.t - q.t) * q.sp <= 390);
        if (q) { q.done = 1; s.score++; } else s.live--;
      }
      for (const q of s.S) if (!q.done && (s.t - q.t) * q.sp > 400) { q.done = 2; s.live--; }
      if (s.live <= 0) s.dead = 1;
      s.t++;
    }
  };
  // Server replay: validates the input log (ints, ascending, >=3 ticks apart) then re-simulates.
  G.run = (game, seed, inp) => {
    if (!G[game] || !G[game].init || !Array.isArray(inp) || inp.length > 1500) return 0;
    let last = -9;
    for (const x of inp) {
      if (!Array.isArray(x) || !Number.isInteger(x[0]) || !Number.isInteger(x[1]) || x[0] < 0 || x[0] >= N || x[1] < 0 || x[1] > 2 || x[0] - last < 3) return 0;
      last = x[0];
    }
    const s = G[game].init(seed); let i = 0;
    for (let t = 0; t < N && !s.dead; t++) { let c = -1; if (i < inp.length && inp[i][0] === t) c = inp[i++][1]; G[game].step(s, c); }
    return s.score;
  };
  typeof module !== 'undefined' ? module.exports = G : g.G = G;
})(this);
