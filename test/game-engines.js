'use strict';
const assert = require('node:assert/strict');
const G = require('../public/games.js');
const Wave = require('../public/wave-engine.js');

const EXPECTED = ['drift', 'defenders', 'dojo', 'wave', '2048'];
const actual = Object.keys(G).filter(name => G[name] && typeof G[name].init === 'function').sort();
assert.deepEqual(actual, EXPECTED.slice().sort(), 'Only the five approved arcade games should be registered');

function makeReplay(game, seed) {
  const definition = G[game];
  const state = definition.init(seed);
  const inputs = [];
  let hold = 0;
  let lastInputFrame = -9;

  for (let frame = 0; frame < definition.maxFrames && !state.dead; frame++) {
    let action = -1;

    if (game === 'drift') {
      const wanted = state.x > state.CX[state.t] + 2 ? 1
        : state.x < state.CX[state.t] - 2 ? 0 : hold;
      if (wanted !== hold && frame - lastInputFrame >= 3) {
        hold = wanted;
        action = hold;
      }
    } else if (game === 'defenders') {
      if (frame === 0 || frame % 80 === 0) {
        action = state.engine.px > 18000 ? 4 : 5;
      }
    } else if (game === 'dojo') {
      if (frame % 8 === 0) {
        const nextBlock = state.engine.segs[1] || state.engine.segs[0];
        action = nextBlock.s === 1 ? 1 : nextBlock.s === 2 ? 0 : ((frame / 8 | 0) % 2);
      }
    } else if (game === 'wave') {
      const engine = state.engine;
      const x = engine.dist + 64;
      const floor = Wave.ay(engine.F, x) - 96;
      const ceiling = Wave.ay(engine.C, x) + 96;
      const wanted = engine.y > (floor + ceiling) / 2 ? 1 : 0;
      if (wanted !== hold && frame - lastInputFrame >= 3) {
        hold = wanted;
        action = hold;
      }
    } else if (game === '2048') {
      if (frame % 6 === 0) action = (frame / 6 | 0) % 4;
    }

    if (action >= 0) {
      inputs.push([frame, action]);
      lastInputFrame = frame;
    }
    definition.step(state, action);
  }

  return { inputs, score: Math.floor(state.score || 0) };
}

let verified = 0;
for (const game of EXPECTED) {
  for (let seed = 1; seed <= 10; seed++) {
    const replay = makeReplay(game, seed);
    assert.ok(replay.inputs.length <= G.MAX_INPUTS, game + '/' + seed + ': replay exceeded input cap');
    assert.ok(replay.score > 0, game + '/' + seed + ': deterministic test player should achieve a score');
    assert.equal(
      G.run(game, seed, replay.inputs),
      replay.score,
      game + '/' + seed + ': server replay must match the browser simulation'
    );
    assert.equal(
      G.run(game, seed, replay.inputs),
      G.run(game, seed, replay.inputs),
      game + '/' + seed + ': replay must be deterministic'
    );
    verified++;
  }
}

assert.equal(G.run('ninja', 1, []), 0, 'Removed Ninja Chop game must not be accepted');
assert.equal(G.run('orb', 1, []), 0, 'Excluded Globe Run must not be accepted');
assert.equal(G.run('board-adventure', 1, []), 0, 'Excluded Board Adventure must not be accepted');
assert.equal(G.run('unknown', 1, []), 0, 'Unknown games must not be accepted');
assert.equal(G.run('drift', 1, [[-1, 0]]), 0, 'Negative input frames must be rejected');
assert.equal(G.run('2048', 1, [[0, 4]]), 0, 'Out-of-range actions must be rejected');
console.log('PASS: ' + verified + ' seeded game replays matched the server validator; exclusions and input validation passed.');
