// Drives the real public/index.html in jsdom with a mock Phantom wallet against the local validator + API.
const { JSDOM, VirtualConsole } = require('jsdom'), fs = require('fs'), crypto = require('crypto');
const { W, G, conn, api, ok, autopilot, fund, sleep } = require('./util');
const BASE = 'http://127.0.0.1:3000/', PK8 = Buffer.from('302e020100300506032b657004220420', 'hex');
const HTML = fs.readFileSync('public/index.html', 'utf8').replace(/<script src="https:\/\/cdn[^>]*><\/script>/, '').replace(/<link rel="stylesheet" href="https:\/\/fonts[^>]*>/, '');
function page(kp) {
  const P = { errs: [], planned: [], frames: 0, f: 0 }, vc = new VirtualConsole(); let clock = 0;
  vc.on('jsdomError', e => P.errs.push('jsdomError: ' + e.message)); vc.on('error', m => P.errs.push('console.error: ' + m));
  const pk = crypto.createPrivateKey({ key: Buffer.concat([PK8, Buffer.from(kp.secretKey.slice(0, 32))]), format: 'der', type: 'pkcs8' });
  P.dom = new JSDOM(HTML, { url: BASE, runScripts: 'dangerously', resources: 'usable', virtualConsole: vc, beforeParse(w) {
    w.solanaWeb3 = { ...W, clusterApiUrl: () => process.env.SOLANA_RPC };
    w.fetch = (u, o) => fetch(new URL(u, BASE), o); w.alert = m => P.errs.push('alert: ' + m); w.document.documentElement;  w.TextEncoder = TextEncoder; w.DecompressionStream = DecompressionStream; w.Response = Response; w.Blob = Blob;
    w.HTMLCanvasElement.prototype.getContext = () => new Proxy({}, { get: () => () => {}, set: () => true });
    w.Element.prototype.setPointerCapture = () => {};
    Object.defineProperty(w, 'performance', { value: { now: () => clock } });
    w.requestAnimationFrame = cb => setImmediate(() => { clock += 1000 / 60 + 0.001; drive(w); cb(clock); });
    w.solana = {
      connect: async () => ({ publicKey: kp.publicKey }),
      signAndSendTransaction: async tx => { tx.sign(kp); return { signature: await conn.sendRawTransaction(tx.serialize()) }; },
      signMessage: async m => ({ signature: new Uint8Array(crypto.sign(null, Buffer.from(m), pk)) })
    };
  } });
  const drive = w => { const cv = w.document.getElementById('cv'); if (!cv || cv.hidden) return;
    Object.defineProperty(cv, 'clientWidth', { value: 360, configurable: true }); P.frames++;
    while (P.planned.length && P.planned[0][0] <= P.frames - 1) { const [, c, ninja] = P.planned.shift();
      if (ninja) cv.onpointerdown({ offsetX: c * 120 + 60, pointerId: 1 }); else c ? cv.onpointerdown({ pointerId: 1 }) : cv.onpointerup(); } };
  P.w = P.dom.window; P.el = id => P.w.document.getElementById(id); P.text = id => P.el(id).textContent;
  return P;
}
const until = async (fn, ms = 60000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true; } catch (e) {} await sleep(40); } return false; };
const ready = async P => { await sleep(300); P.el('conn').click(); return until(() => !P.el('lobby').hidden && typeof P.w.beginGame === 'function', 20000); };
(async () => {
  const k1 = W.Keypair.generate(), k2 = W.Keypair.generate(); await fund(k1, 3); await fund(k2, 3);
  for (const game of ['drift']) {
    console.log('\n== UI duel:', game);
    const A = page(k1), B = page(k2);
    ok(await ready(A) && await ready(B), 'both wallets connect, lobby shown');
    for (const extra of ['defenders','dojo','wave','2048']) {
      ok(!!A.w.document.querySelector(`[data-g="${extra}"]`), 'Telegram source game card exists: '+extra);
    }
    ok(!A.w.document.querySelector('[data-g="ninja"]') &&
      !A.w.document.querySelector('[data-g="orb"]') &&
      !A.w.document.querySelector('[data-g="board"]'),
      'removed games are not offered in the lobby');
    A.w.document.querySelector(`[data-g="${game}"]`).click(); A.w.document.querySelector('[data-s="0.01"]').click();
    ok(A.el('game').value === game && A.text('pot').includes('0.02') && A.text('win').includes('0.018') && A.text('create').includes('Find random opponent'), 'game card + stake selector update summary (pot 0.02, winner 0.018)');
    B.w.document.querySelector(`[data-g="${game}"]`).click(); B.w.document.querySelector('[data-s="0.01"]').click();
    A.el('create').click();
    ok(await until(() => !A.el('searching').hidden, 15000), 'p1 enters random matchmaking');
    B.el('create').click();
    const aWallet = k1.publicKey.toBase58();
    ok(await until(async () => { await A.w.refresh(); await B.w.refresh(); return !A.el('info').hidden && !B.el('info').hidden; }, 45000), 'random opponent found for both players');
    const queued = await api({ action: 'queue-status', wallet: aWallet });
    const code = queued.code;
    ok(!!code, 'randomly paired match code returned');
    ok(await until(async () => { await A.w.refresh(); await B.w.refresh(); return A.el('go') && B.el('go'); }, 30000), 'both see the selected game ready to play');
    const m = await api({ action: 'get', code }); ok(m.game === game && m.status === 'live' && m.matchType === 'random', 'server: random ' + m.game + ' match live');
    A.planned = autopilot(game, m.seed).map(([t, c]) => [t, c, game === 'ninja']);
    A.el('go').click(); ok(await until(() => A.frames > 0 && A.el('cv').hidden, 120000), 'p1 run finished (' + A.frames + ' frames)');
    B.el('go').click(); ok(await until(() => B.frames > 0 && B.el('cv').hidden, 120000), 'p2 run finished (' + B.frames + ' frames)');
    ok(await until(async () => { await A.w.refresh(); return A.text('info').includes('You won'); }, 30000), 'p1 sees "You won"');
    ok(await until(async () => { await B.w.refresh(); return B.text('info').includes('You lost'); }, 30000), 'p2 sees "You lost"');
    ok(A.text('info').includes('+0.018 SOL') && /explorer\.solana\.com\/tx\//.test(A.el('info').innerHTML), 'winner sees +0.018 SOL and an explorer link');
    ok(B.text('info').includes('−0.01 SOL') && B.el('rematch') && B.el('back'), 'loser sees stake lost, rematch + back buttons');
    const f = await api({ action: 'get', code });
    const scoreA = f.players.find(p => p.wallet === aWallet)?.score;
    const scoreB = f.players.find(p => p.wallet !== aWallet)?.score;
    ok(f.status === 'done' && scoreA > scoreB, `server settled: wallet A ${scoreA} vs wallet B ${scoreB}`);
    ok(A.errs.length + B.errs.length === 0, 'no page errors/alerts ' + JSON.stringify([...A.errs, ...B.errs].slice(0, 3)));
    A.el('back').click();
    ok(await until(() => !A.el('appnav').hidden, 5000), 'player can return to main navigation');
    A.el('nav-history').click();
    ok(await until(() => A.text('historyList').includes('WON'), 15000), 'history page includes the completed match');
    A.el('nav-profile').click();
    ok(await until(() => A.text('profileBody').includes('Player profile') && A.text('profileBody').includes('Wins'), 15000), 'profile page loads player statistics');
    A.el('nav-leaderboard').click();
    ok(await until(() => A.text('leaderboardList').length > 0, 15000), 'leaderboard page loads');
    A.el('nav-play').click();
    await sleep(300); A.w.close(); B.w.close();
  }
  console.log('\n== UI random queue cancellation');
  const A = page(k1); await ready(A); A.el('create').click();
  ok(await until(() => !A.el('searching').hidden, 15000), 'searching screen appears');
  A.el('cancelQueue').click();
  ok(await until(async () => !A.el('lobby').hidden && A.el('searching').hidden, 10000), 'player can cancel matchmaking');
  ok((await api({ action: 'queue-status', wallet: k1.publicKey.toBase58() })).status === 'idle', 'cancel removes wallet from queue');
  ok(A.errs.length === 0, 'no page errors ' + JSON.stringify(A.errs.slice(0, 3)));
  ok.finish();
})().catch(e => { console.error('CRASH', e); process.exit(2); });
