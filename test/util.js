const W = require('@solana/web3.js'), crypto = require('crypto'), G = require('../public/games.js'), sol = require('../lib/sol');
const conn = new W.Connection(process.env.SOLANA_RPC, 'confirmed');
const keys = {}; let pass = 0, fail = 0, API = process.env.API || 'http://127.0.0.1:3000/api/match';
const ok = (c, m) => { c ? pass++ : fail++; console.log(c ? '  ✓' : '  ✗ FAIL:', m); };
ok.finish = () => { console.log(`\nRESULT: ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0); };
const PK8 = Buffer.from('302e020100300506032b657004220420', 'hex');
const signMsg = (kp, msg) => crypto.sign(null, Buffer.from(msg), crypto.createPrivateKey({ key: Buffer.concat([PK8, Buffer.from(kp.secretKey.slice(0, 32))]), format: 'der', type: 'pkcs8' })).toString('base64');
// api(): auto-signs submit/claim with the registered key of b.wallet (override with signWith: keypair | 'none').
const api = async b => {
  b = { ...b };
  if (['submit', 'claim', '2048-start', '2048-finish'].includes(b.action) && b.signWith !== 'none') {
    const kp = b.signWith || keys[b.wallet];
    if (kp) b.signature = signMsg(kp, `duel:${b.code}:${b.action}`);
  }
  if (b.action === '2048-move' && b.signWith !== 'none') {
    const kp = b.signWith || keys[b.wallet];
    if (kp) b.signature = signMsg(kp, `duel:${b.code}:2048-move:${b.seq}:${b.dir}`);
  }
  if (['queue', 'leave-queue'].includes(b.action) && b.signWith !== 'none') {
    const kp = b.signWith || keys[b.wallet];
    if (kp) {
      b.timestamp = Date.now();
      const game = b.action === 'queue' ? String(b.game || '') : '';
      const stake = b.action === 'queue' ? String(b.stake ?? '') : '';
      b.signature = signMsg(kp, `matchmaking:${b.action}:${b.wallet}:${b.timestamp}:${game}:${stake}`);
    }
  }
  delete b.signWith;
  return (await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) })).json();
};
const bal = async k => (await conn.getBalance(k.publicKey)) / 1e9, sleep = ms => new Promise(r => setTimeout(r, ms));
async function fund(kp, n) { const s = await conn.requestAirdrop(kp.publicKey, n * 1e9); await conn.confirmTransaction(s, 'confirmed'); keys[kp.publicKey.toBase58()] = kp; }
async function stake(kp, code, amt, cfg) {
  const tx = new W.Transaction().add(W.SystemProgram.transfer({ fromPubkey: kp.publicKey, toPubkey: new W.PublicKey(cfg.escrow), lamports: Math.round(amt * 1e9) }));
  const sig = await W.sendAndConfirmTransaction(conn, tx, [kp], { commitment: 'confirmed' });
  return [sig, await api({ action: 'fund', code, wallet: kp.publicKey.toBase58(), sig })];
}
function autopilot(game, seed) {
  const g = G[game], s = g.init(seed), inp = [];
  let hold = 0, last = -9, lastDir = -99;
  const Wave = game === 'wave' ? require('../public/wave-engine.js') : null;
  for (let t = 0; t < g.maxFrames && !s.dead; t++) {
    let c = -1;
    if (game === 'drift') {
      const want = s.x > s.CX[s.t] + 2 ? 1 : s.x < s.CX[s.t] - 2 ? 0 : hold;
      if (want !== hold && t - last >= 3) { hold = want; c = hold; }
    } else if (game === 'defenders') {
      const dir = Math.floor(t / 75) % 3;
      if (dir !== lastDir) { c = dir; lastDir = dir; }
    } else if (game === 'dojo') {
      if (t % 5 === 0) {
        const next = s.engine.segs[0];
        c = next.s === 1 ? 1 : next.s === 2 ? 0 : ((t / 5 | 0) % 2);
      }
    } else if (game === 'wave') {
      const e = s.engine, x = e.dist + 64;
      const target = (Wave.ay(e.F, x) + Wave.ay(e.C, x)) / 2;
      const want = e.y > target ? 1 : 0;
      if (want !== hold && t - last >= 3) { hold = want; c = hold; }
    }
    if (c >= 0) {
      inp.push([t, c]);
      last = t;
    }
    g.step(s, c);
  }
  return inp;
}
module.exports = { W, G, conn, api, keys, ok, stake, autopilot, fund, bal, sleep, sol };
