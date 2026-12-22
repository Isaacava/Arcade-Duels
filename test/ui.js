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
    w.fetch = (u, o) => fetch(new URL(u, BASE), o); w.alert = m => P.errs.push('alert: ' + m); w.document.documentElement;  w.TextEncoder = TextEncoder;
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
    while (P.planned.length && P.planned[0][0] <= P.frames - 1) {
      const [, c, game] = P.planned.shift();
      if (game === 'dojo') cv.onpointerdown({ offsetX: c ? 300 : 60, pointerId: 1 });
      else if (game === '2048') {
        const p = c === 0 ? [[250,400],[100,400]] : c === 1 ? [[100,400],[250,400]] : c === 2 ? [[180,500],[180,250]] : [[180,250],[180,500]];
        cv.onpointerdown({ clientX:p[0][0], clientY:p[0][1], pointerId:1 });
        cv.onpointerup({ clientX:p[1][0], clientY:p[1][1], pointerId:1 });
      } else if (game === 'defenders') {
        const offsetX = c === 4 ? 60 : c === 5 ? 300 : 180;
        cv.onpointerdown({ offsetX, pointerId: 1 });
      } else if (c) cv.onpointerdown({ pointerId: 1 });
      else cv.onpointerup();
    }
  };
  P.w = P.dom.window; P.el = id => P.w.document.getElementById(id); P.text = id => P.el(id).textContent;
  return P;
}
const until = async (fn, ms = 60000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await fn()) return true; } catch (e) {} await sleep(40); } return false; };
const ready = async P => { await sleep(300); P.el('conn').click(); return until(() => !P.el('lobby').hidden, 15000); };
(async () => {
  const k1 = W.Keypair.generate(), k2 = W.Keypair.generate(); await fund(k1, 3); await fund(k2, 3);
  for (const game of ['drift', 'defenders', 'dojo', 'wave', '2048']) {
    console.log('\n== UI duel:', game);
    const A = page(k1), B = page(k2);
    ok(await ready(A) && await ready(B), 'both wallets connect, lobby shown');
    A.w.document.querySelector(`[data-g="${game}"]`).click(); A.w.document.querySelector('[data-s="0.01"]').click();
    ok(A.el('game').value === game && A.text('pot').includes('0.02') && A.text('win').includes('0.018') && A.text('create').includes('Stake 0.01 SOL'), 'game card + stake selector update summary (pot 0.02, winner 0.018)');
    A.el('create').click();
    ok(await until(() => /Duel [0-9a-f]{6}/.test(A.text('info')), 40000), 'p1 created + staked via UI');
    const code = (A.text('info').match(/Duel ([0-9a-f]{6})/) || [])[1]; ok(!!code, 'invite code shown: ' + code);
    B.el('code').value = code; B.el('join').click();
    ok(await until(() => /Duel [0-9a-f]{6}/.test(B.text('info')), 40000), 'p2 joined + staked via UI');
    ok(await until(async () => { await A.w.refresh(); await B.w.refresh(); return A.el('go') && B.el('go'); }, 20000), 'both see Start button (match live)');
    const m = await api({ action: 'get', code }); ok(m.game === game && m.status === 'live', 'server: game ' + m.game + ' live');
    A.planned = autopilot(game, m.seed).map(([t, c]) => [t, c, game]);
    A.el('go').click(); ok(await until(() => A.frames > 0 && A.el('cv').hidden, 120000), 'p1 run finished (' + A.frames + ' frames)');
    B.el('go').click(); ok(await until(() => B.frames > 0 && B.el('cv').hidden, 120000), 'p2 run finished (' + B.frames + ' frames)');
    ok(await until(async () => { await A.w.refresh(); return A.text('info').includes('You won'); }, 30000), 'p1 sees "You won"');
    ok(await until(async () => { await B.w.refresh(); return B.text('info').includes('You lost'); }, 30000), 'p2 sees "You lost"');
    ok(A.text('info').includes('+0.018 SOL') && /explorer\.solana\.com\/tx\//.test(A.el('info').innerHTML), 'winner sees +0.018 SOL and an explorer link');
    ok(B.text('info').includes('−0.01 SOL') && B.el('rematch') && B.el('back'), 'loser sees stake lost, rematch + back buttons');
    const f = await api({ action: 'get', code });
    ok(f.status === 'done' && f.players[0].score > f.players[1].score, `server settled: ${f.players[0].score} vs ${f.players[1].score}`);
    ok(A.errs.length + B.errs.length === 0, 'no page errors/alerts ' + JSON.stringify([...A.errs, ...B.errs].slice(0, 3)));
    A.w.close(); B.w.close();
  }
  console.log('\n== UI cancel/refund');
  const A = page(k1); await ready(A); A.el('create').click();
  ok(await until(async () => { await A.w.refresh(); return A.el('claim') && A.el('copy'); }, 40000), 'Cancel & refund button visible');
  A.el('claim').click();
  ok(await until(async () => { await A.w.refresh(); return A.text('info').includes('cancelled'); }, 20000), 'match shows cancelled after claim');
  ok(A.errs.length === 0, 'no page errors ' + JSON.stringify(A.errs.slice(0, 3)));
  ok.finish();
})().catch(e => { console.error('CRASH', e); process.exit(2); });
