// Server B (LIVE_MS=3000, VRF_MS=1500, bogus DUEL_PROGRAM_ID): VRF fallback, timeouts, cancel, payout retry.
const { W, G, api, keys, ok, stake, autopilot, fund, bal, sleep } = require('./util');
const { MongoClient } = require('mongodb');
(async () => {
  const db = (await new MongoClient(process.env.MONGODB_URI).connect()).db('duels'), M = db.collection('matches');
  const cfg = await api({ action: 'config' });
  const p1 = W.Keypair.generate(), p2 = W.Keypair.generate(); await fund(p1, 3); await fund(p2, 3);
  const a = p1.publicKey.toBase58(), b = p2.publicKey.toBase58();
  const full = async (game, amt) => { const { code } = await api({ action: 'create', wallet: a, game, stake: amt });
    await api({ action: 'join', code, wallet: b }); await stake(p1, code, amt, cfg); await stake(p2, code, amt, cfg); return code; };
  let code, m;
  console.log('== random matchmaking -> both stakes -> duplicate callback after live');
  const q1 = await api({ action: 'queue', wallet: a, game: 'drift', stake: 0.01 });
  ok(q1.status === 'waiting', 'first wallet waits in random queue');
  const q2 = await api({ action: 'queue', wallet: b, game: 'drift', stake: 0.01 });
  ok(q2.status === 'matched' && !!q2.code, 'second wallet randomly matches the first');
  code = q2.code;
  m = await api({ action: 'get', code });
  ok(m.matchType === 'random' && m.players.length === 2, 'random match contains both wallets');
  const [randomSigA, randomFundA] = await stake(p1, code, 0.01, cfg);
  ok(randomFundA.ok, 'first random-match stake accepted');
  const [randomSigB, randomFundB] = await stake(p2, code, 0.01, cfg);
  ok(randomFundB.ok, 'second random-match stake accepted');
  m = await api({ action: 'get', code });
  ok(m.status === 'live', 'random match becomes live after both stakes');
  const repeatedRandomFund = await api({ action: 'fund', code, wallet: a, sig: randomSigA });
  ok(repeatedRandomFund.ok && repeatedRandomFund.alreadyFunded,
    'repeated random-match stake callback is idempotent after match becomes live');
  ok((await api({ action: 'submit', code, wallet: a, inputs: [] })).ok, 'first random player submits');
  ok((await api({ action: 'submit', code, wallet: b, inputs: autopilot('drift', m.seed) })).ok, 'second random player submits');
  m = await api({ action: 'get', code });
  ok(m.status === 'done' && m.winner === b, 'random match settles to the higher-scoring player');
  console.log('== VRF enabled but program missing -> server-seed fallback');
  code = await full('drift', 0.01); m = await api({ action: 'get', code });
  ok(m.status === 'live' && m.seedSource === 'server', 'fell back to server seed, match live');
  ok(/./.test((await M.findOne({ code })).vrfError || ''), 'vrfError recorded: ' + ((await M.findOne({ code })).vrfError || '').slice(0, 50));
  console.log('== VRF oracle silent -> timeout fallback');
  await M.insertOne({ code: 'aaaaaa', game: 'wave', stake: 0.01, status: 'seeding', seedingAt: Date.now() - 5000, players: [{ wallet: a, funded: true }, { wallet: b, funded: true }] });
  await M.insertOne({ code: 'bbbbbb', game: 'wave', stake: 0.01, status: 'seeding', seedingAt: Date.now(), players: [{ wallet: a, funded: true }, { wallet: b, funded: true }] });
  m = await api({ action: 'get', code: 'aaaaaa' }); ok(m.status === 'live' && m.seedSource === 'server' && Number.isInteger(m.seed), 'stale seeding -> live with server seed');
  m = await api({ action: 'get', code: 'bbbbbb' }); ok(m.status === 'seeding' && m.seed === undefined, 'fresh seeding stays waiting, seed hidden');
  console.log('== cancel open match');
  { const { code } = await api({ action: 'create', wallet: a, game: 'dojo', stake: 0.05 });
    await api({ action: 'join', code, wallet: b }); await stake(p1, code, 0.05, cfg);
    const before = await bal(p1);
    const outsider = W.Keypair.generate().publicKey.toBase58();
    ok((await api({ action: 'claim', code, wallet: outsider })).error, 'non-player cannot cancel');
    ok((await api({ action: 'claim', code, wallet: a, signWith: p2 })).error, 'cancel with wrong signature rejected');
    ok((await api({ action: 'claim', code, wallet: a })).ok, 'creator cancels');
    const f = await api({ action: 'get', code });
    ok(f.status === 'cancelled' && f.payouts.length === 1, 'status cancelled, 1 refund');
    ok(Math.abs((await bal(p1)) - before - 0.05) < 1e-6, 'stake refunded in full');
    ok((await api({ action: 'join', code, wallet: b })).error, 'cannot join cancelled match');
    ok((await api({ action: 'claim', code, wallet: a })).error, 'cannot cancel twice'); }
  console.log('== timeout forfeit (one player never plays)');
  { const code = await full('wave', 0.05), m = await api({ action: 'get', code }), before = await bal(p1);
    ok((await api({ action: 'submit', code, wallet: a, inputs: autopilot('wave', m.seed) })).ok, 'p1 plays');
    ok((await api({ action: 'claim', code, wallet: a })).error, 'claim too early rejected');
    await sleep(3300);
    ok((await api({ action: 'get', code })).claimable === true, 'claimable after window');
    ok((await api({ action: 'claim', code, wallet: a })).ok, 'p1 claims forfeit');
    const f = await api({ action: 'get', code });
    ok(f.status === 'done' && f.winner === a, 'p1 wins by forfeit');
    ok(Math.abs((await bal(p1)) - before - 0.09) < 1e-3, 'p1 paid 90% of pot'); }
  console.log('== timeout, nobody plays -> refund both');
  { const code = await full('drift', 0.01); await sleep(3300); const b1 = await bal(p1), b2 = await bal(p2);
    ok((await api({ action: 'claim', code, wallet: b })).ok, 'claim by p2');
    const f = await api({ action: 'get', code }); ok(f.status === 'done' && f.winner === null && f.payouts.length === 2, 'both refunded');
    ok(Math.abs((await bal(p1)) - b1 - 0.01) < 1e-6 && Math.abs((await bal(p2)) - b2 - 0.01) < 1e-6, 'exact stakes returned'); }
  console.log('== payout retry never double-pays');
  { await M.insertOne({ code: 'cccccc', game: 'wave', stake: 0.01, status: 'payout_failed', final: 'done', winner: a, liveAt: Date.now(),
      players: [{ wallet: a, funded: true, score: 1 }, { wallet: b, funded: true, score: 1 }], pending: [{ w: a, l: 5000000 }, { w: b, l: 7000000, sig: 'already-paid' }] });
    const b1 = await bal(p1), b2 = await bal(p2);
    ok((await api({ action: 'get', code: 'cccccc' })).claimable, 'payout_failed is claimable');
    ok((await api({ action: 'claim', code: 'cccccc', wallet: a })).ok, 'retry payout');
    ok((await api({ action: 'get', code: 'cccccc' })).status === 'done', 'status done after retry');
    ok(Math.abs((await bal(p1)) - b1 - 0.005) < 1e-6 && (await bal(p2)) === b2, 'only unpaid entry paid'); }
  ok.finish();
})().catch(e => { console.error('CRASH', e); process.exit(2); });
