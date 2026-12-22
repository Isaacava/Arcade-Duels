const { W, G, conn, api, keys, ok, stake, autopilot, fund, bal, sleep } = require('./util');
(async () => {
  const cfg = await api({ action: 'config' }); console.log('escrow', cfg.escrow);
  const p1 = W.Keypair.generate(), p2 = W.Keypair.generate();
  await fund(p1, 3); await fund(p2, 3);
  for (const game of ['drift', 'defenders', 'dojo', 'wave']) {
    console.log('\n== duel:', game);
    const a = p1.publicKey.toBase58(), b = p2.publicKey.toBase58();
    const { code } = await api({ action: 'create', wallet: a, game, stake: 0.05 });
    ok(/^[0-9a-f]{6}$/.test(code), 'match created ' + code);
    ok((await api({ action: 'get', code })).status === 'open', 'status open before funding');
    ok((await api({ action: 'submit', code, wallet: a, inputs: [] })).error, 'cannot submit before live');
    ok((await api({ action: 'join', code, wallet: b })).ok, 'p2 joined');
    let [sig1, r] = await stake(p1, code, 0.05, cfg); ok(r.ok, 'p1 funded');
    const duplicateFund = await api({ action: 'fund', code, wallet: a, sig: sig1 });
    ok(duplicateFund.ok && duplicateFund.alreadyFunded, 'repeated funding callback is idempotent for the same confirmed signature');
    [, r] = await stake(p2, code, 0.05, cfg); ok(r.ok, 'p2 funded');
    const duplicateAfterLive = await api({ action: 'fund', code, wallet: a, sig: sig1 });
    ok(duplicateAfterLive.ok && duplicateAfterLive.alreadyFunded, 'same confirmed stake remains idempotent after opponent funding starts the match');
    const m = await api({ action: 'get', code });
    ok(m.status === 'live' && Number.isInteger(m.seed) && m.seedSource === 'server', 'live with seed (' + m.seedSource + ')');
    const beforeA = await bal(p1), beforeB = await bal(p2);
    const inp = autopilot(game, m.seed);
    const expected = G.run(game, m.seed, inp);
    ok(expected > 0, 'autopilot score ' + expected);
    ok((await api({ action: 'submit', code, wallet: b, inputs: [] })).ok, 'p2 submits empty run');
    ok((await api({ action: 'submit', code, wallet: b, inputs: inp })).error, 'p2 cannot submit twice');
    ok((await api({ action: 'submit', code, wallet: a, inputs: inp })).ok, 'p1 submits');
    const f = await api({ action: 'get', code });
    const scoreA = f.players.find(p => p.wallet === a).score;
    const scoreB = f.players.find(p => p.wallet === b).score;
    const expectedWinner = scoreA > scoreB ? a : scoreB > scoreA ? b : null;
    ok(f.status === 'done' && f.winner === expectedWinner, 'settled winner matches replayed scores (status ' + f.status + ')');
    ok(scoreA === expected, 'server score matches replay');
    const gainA = (await bal(p1)) - beforeA, gainB = (await bal(p2)) - beforeB;
    const expectedA = f.winner === a ? 0.09 : f.winner === null ? 0.05 : 0;
    const expectedB = f.winner === b ? 0.09 : f.winner === null ? 0.05 : 0;
    ok(Math.abs(gainA - expectedA) < 0.001 && Math.abs(gainB - expectedB) < 0.001,
      '90% payout or tie refunds match the verified winner');
  }
  console.log('\n== Versus 2048 server-authoritative duel');
  {
    const a = p1.publicKey.toBase58(), b = p2.publicKey.toBase58();
    const { code } = await api({ action: 'create', wallet: a, game: '2048', stake: 0.01 });
    await api({ action: 'join', code, wallet: b });
    await stake(p1, code, 0.01, cfg);
    await stake(p2, code, 0.01, cfg);
    const match = await api({ action: 'get', code });
    ok(match.status === 'live' && match.game === '2048' && match.seed === undefined,
      '2048 match is live without exposing the server seed');
    const start1 = await api({ action: '2048-start', code, wallet: a });
    const start2 = await api({ action: '2048-start', code, wallet: b });
    ok(start1.ok && start2.ok, 'both players receive original 2048 game boards');
    ok(JSON.stringify(start1.attempt.board) === JSON.stringify(start2.attempt.board),
      'both players start from the same seeded board');
    const directions = ['L','U','R','D','L','D','R','U','L','D','R','U'];
    async function makeMoves(wallet) {
      let attempt = (await api({ action: '2048-start', code, wallet })).attempt;
      for (const dir of directions) {
        await sleep(75);
        const res = await api({
          action: '2048-move', code, wallet, dir, seq: attempt.moves
        });
        ok(!res.error, wallet === a ? 'p1 2048 move accepted' : 'p2 2048 move accepted');
        if (res.attempt) attempt = res.attempt;
        if (attempt.status === 'finished') break;
      }
      return attempt;
    }
    const aRun = await makeMoves(a), bRun = await makeMoves(b);
    ok(aRun.moves > 0 && bRun.moves > 0, 'both players made valid 2048 moves');
    ok(aRun.score === bRun.score && JSON.stringify(aRun.board) === JSON.stringify(bRun.board),
      'same move sequence and seed produce the same board and score');
    ok((await api({ action: '2048-finish', code, wallet: a, reason: 'manual' })).ok, 'p1 locks their 2048 score');
    ok((await api({ action: '2048-finish', code, wallet: b, reason: 'manual' })).ok, 'p2 locks their 2048 score');
    const finished = await api({ action: 'get', code });
    ok(finished.status === 'done' && finished.winner === null,
      'equal Versus 2048 scores settle as a draw');
    ok(finished.players.every(p => p.score === aRun.score),
      'server stored authoritative final tile scores for both players');
  }
  console.log('\n== tie refunds');
  { const a = p1.publicKey.toBase58(), b = p2.publicKey.toBase58();
    const { code } = await api({ action: 'create', wallet: a, game: 'wave', stake: 0.01 });
    await api({ action: 'join', code, wallet: b }); await stake(p1, code, 0.01, cfg); await stake(p2, code, 0.01, cfg);
    const m = await api({ action: 'get', code }); const b1 = await bal(p1), b2 = await bal(p2);
    await api({ action: 'submit', code, wallet: a, inputs: [] }); await api({ action: 'submit', code, wallet: b, inputs: [] });
    const f = await api({ action: 'get', code });
    ok(f.status === 'done' && f.winner === null && f.payouts.length === 2, 'tie settled with 2 refunds');
    ok(Math.abs((await bal(p1)) - b1 - 0.01) < 1e-6 && Math.abs((await bal(p2)) - b2 - 0.01) < 1e-6, 'both got exact stake back'); }
  console.log('\n== validation / abuse');
  { const a = p1.publicKey.toBase58(), b = p2.publicKey.toBase58();
    ok((await api({ action: 'create', wallet: a, game: 'nope', stake: 0.01 })).error, 'bad game rejected');
    ok((await api({ action: 'create', wallet: a, game: 'drift', stake: 5 })).error, 'bad stake rejected');
    ok((await api({ action: 'get', code: 'zzzzzz' })).error, 'unknown code rejected');
    const { code } = await api({ action: 'create', wallet: a, game: 'drift', stake: 0.01 });
    ok((await api({ action: 'join', code, wallet: a })).error, 'cannot join own match');
    ok((await api({ action: 'fund', code, wallet: a, sig: '1111111111111111111111111111111111111111111111111111111111111111111111111111111111111' })).error, 'fund with fake signature rejected');
    await api({ action: 'join', code, wallet: b });
    const [sig, r1] = await stake(p1, code, 0.01, cfg); ok(r1.ok, 'real funding ok');
    const repeated = await api({ action: 'fund', code, wallet: a, sig });
    ok(repeated.ok && repeated.alreadyFunded, 'duplicate confirmed funding callback is idempotent');
    ok((await api({ action: 'join', code, wallet: W.Keypair.generate().publicKey.toBase58() })).error, 'third player cannot join');
    ok((await api({ action: 'fund', code, wallet: b, sig })).error, "p2 cannot reuse p1's deposit signature");
    const tx = new W.Transaction().add(W.SystemProgram.transfer({ fromPubkey: p2.publicKey, toPubkey: new W.PublicKey(cfg.escrow), lamports: 1000 }));
    const small = await W.sendAndConfirmTransaction(conn, tx, [p2], { commitment: 'confirmed' });
    ok((await api({ action: 'fund', code, wallet: b, sig: small })).error, 'under-stake deposit rejected');
    await stake(p2, code, 0.01, cfg);
    const m = await api({ action: 'get', code });
    const ap = autopilot('drift', m.seed);
    ok((await api({ action: 'submit', code, wallet: a, inputs: ap, signWith: p2 })).error, 'submit signed by the wrong wallet rejected');
    ok((await api({ action: 'submit', code, wallet: a, inputs: ap, signWith: 'none' })).error, 'unsigned submit rejected');
    ok((await api({ action: 'submit', code, wallet: W.Keypair.generate().publicKey.toBase58(), inputs: ap })).error, 'non-player cannot submit');
    ok((await api({ action: 'submit', code, wallet: a, inputs: [[5, 1], [6, 0], [7, 1]] })).ok, 'bot-speed inputs accepted but scored');
    const f1 = await api({ action: 'get', code });
    ok(f1.players.find(p => p.wallet === a).score === 0, 'bot-speed inputs score 0');
    await api({ action: 'submit', code, wallet: b, inputs: ap });
    const f = await api({ action: 'get', code }); ok(f.status === 'done' && f.winner === b, 'honest player wins vs cheater'); }
  console.log('\n== random matchmaking');
  {
    const q1 = W.Keypair.generate(), q2 = W.Keypair.generate(), q3 = W.Keypair.generate();
    await fund(q1, 3); await fund(q2, 3); await fund(q3, 3);
    const w1 = q1.publicKey.toBase58(), w2 = q2.publicKey.toBase58(), w3 = q3.publicKey.toBase58();
    ok((await api({ action: 'queue', wallet: w3, game: 'wave', stake: 0.05, signWith: 'none' })).error, 'unsigned queue entry rejected');
    const first = await api({ action: 'queue', wallet: w1, game: 'drift', stake: 0.05 });
    ok(first.status === 'waiting', 'first player waits in the random queue');
    const otherGame = await api({ action: 'queue', wallet: w3, game: 'wave', stake: 0.05 });
    ok(otherGame.status === 'waiting', 'different game stays in a separate queue');
    const second = await api({ action: 'queue', wallet: w2, game: 'drift', stake: 0.05 });
    ok(second.status === 'matched' && !!second.code, 'second compatible player is paired');
    const status1 = await api({ action: 'queue-status', wallet: w1 });
    ok(status1.status === 'matched' && status1.code === second.code, 'the waiting player sees the same matched duel');
    const status3 = await api({ action: 'queue-status', wallet: w3 });
    ok(status3.status === 'waiting', 'different game is not accidentally paired');
    const match = await api({ action: 'get', code: second.code });
    ok(match.matchType === 'random' && match.players.length === 2 && match.game === 'drift', 'random match contains exactly two players and the selected game');
    await stake(q1, second.code, 0.05, cfg);
    await stake(q2, second.code, 0.05, cfg);
    const liveMatch = await api({ action: 'get', code: second.code });
    ok(liveMatch.status === 'live', 'randomly paired match becomes ready after both stakes');
    const winningInputs = autopilot('drift', liveMatch.seed);
    await api({ action: 'submit', code: second.code, wallet: w2, inputs: [] });
    await api({ action: 'submit', code: second.code, wallet: w1, inputs: winningInputs });
    const finished = await api({ action: 'get', code: second.code });
    ok(finished.status === 'done' && finished.winner === w1, 'random matchmaking duel settles through the normal score replay');
    ok((await api({ action: 'leave-queue', wallet: w3, signWith: 'none' })).error, 'unsigned queue cancellation rejected');
    const leave = await api({ action: 'leave-queue', wallet: w3 });
    ok(leave.status === 'left', 'a waiting player can leave the random queue');
    ok((await api({ action: 'queue-status', wallet: w3 })).status === 'idle', 'cancelled queue entry is removed');
  }
  ok.finish();
})().catch(e => { console.error('CRASH', e); process.exit(2); });
