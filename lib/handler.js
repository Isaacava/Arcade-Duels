const crypto = require('crypto');
const { PublicKey } = require('@solana/web3.js');
const { getDb } = require('./db');
const sol = require('./sol');
const vrf = require('./vrf');
const G = require('../public/games.js');
const FEE = 0.1, STAKES = [0.01, 0.05, 0.1], GAMES = ['drift', 'defenders', 'dojo', 'wave', '2048'];
const LIVE_MS = +process.env.LIVE_MS || 600000, VRF_MS = +process.env.VRF_MS || 60000;
const L = s => Math.round(s * 1e9), rnd = () => crypto.randomInt(2 ** 31);
const live = (seed, src) => ({ status: 'live', liveAt: Date.now(), seed, seedSource: src });
const claimable = m => m.status === 'open' || m.status === 'payout_failed' || (m.status === 'live' && Date.now() - m.liveAt > LIVE_MS);
const pub = m => ({
  code: m.code, game: m.game, stake: m.stake, status: m.status, claimable: claimable(m),
  seed: ['open', 'seeding'].includes(m.status) ? undefined : m.seed, seedSource: m.seedSource,
  vrfRequestSig: m.vrfRequestSig || null,
  winner: m.winner, payouts: (m.pending || []).map(p => p.sig).filter(Boolean),
  players: m.players.map(p => ({ wallet: p.wallet, funded: p.funded, submitted: p.score !== undefined, score: p.score }))
});
// Wallet ownership proof: ed25519 signature over "duel:<code>:<action>" (Phantom signMessage).
const SPKI = Buffer.from('302a300506032b6570032100', 'hex');
function authed(b, m, action) {
  if (!m.players.some(p => p.wallet === b.wallet)) throw new Error('not a player');
  const key = crypto.createPublicKey({ key: Buffer.concat([SPKI, new PublicKey(b.wallet).toBytes()]), format: 'der', type: 'spki' });
  if (!crypto.verify(null, Buffer.from(`duel:${m.code}:${action}`), key, Buffer.from(String(b.signature || ''), 'base64'))) throw new Error('bad signature');
}

module.exports = async (req, res) => {
  try {
    const b = req.body || {}, { action, code, wallet } = b;
    const M = (await getDb()).collection('matches');
    if (action === 'config') return res.json({ escrow: sol.escrow() });
    if (action === 'create') {
      const stake = Number(b.stake);
      if (!STAKES.includes(stake) || !GAMES.includes(b.game) || !wallet) throw new Error('bad request');
      const c = crypto.randomBytes(3).toString('hex');
      await M.insertOne({ code: c, game: b.game, stake, status: 'open', players: [{ wallet, funded: false }] });
      return res.json({ code: c });
    }
    let m = await M.findOne({ code });
    if (!m) throw new Error('match not found');
    if (action === 'get') {
      if (m.status === 'seeding') m = await resolveSeed(M, m);
      return res.json(pub(m));
    }
    if (action === 'join') {
      const r = await M.updateOne(
        { code, status: 'open', 'players.1': { $exists: false }, 'players.0.wallet': { $ne: wallet } },
        { $push: { players: { wallet, funded: false } } });
      if (!r.modifiedCount) throw new Error('cannot join');
      return res.json({ ok: 1 });
    }
    if (action === 'fund') {
      const i = m.players.findIndex(p => p.wallet === wallet);
      if (m.status !== 'open' || i < 0 || m.players[i].funded) throw new Error('bad fund request');
      if (await M.findOne({ 'players.sig': b.sig })) throw new Error('signature already used');
      if (!await sol.verify(b.sig, wallet, L(m.stake))) throw new Error('deposit not found yet, retry');
      await M.updateOne({ code, status: 'open' }, { $set: { ['players.' + i + '.funded']: true, ['players.' + i + '.sig']: b.sig } });
      const v = vrf.enabled();
      const both = await M.updateOne({ code, status: 'open', 'players.0.funded': true, 'players.1.funded': true },
        { $set: v ? { status: 'seeding', seedingAt: Date.now() } : live(rnd(), 'server') });
      if (both.modifiedCount && v) try {
        const signature = await vrf.request(code);
        await M.updateOne(
          { code, status: 'seeding' },
          { $set: { vrfRequestSig: signature } }
        );
      } catch (e) {
        await M.updateOne(
          { code, status: 'seeding' },
          { $set: { ...live(rnd(), 'server'), vrfError: e.message } }
        );
      }
      return res.json({ ok: 1 });
    }
    if (action === 'submit') {
      authed(b, m, 'submit');
      const i = m.players.findIndex(p => p.wallet === wallet);
      if (m.status !== 'live' || m.players[i].score !== undefined) throw new Error('cannot submit');
      await M.updateOne({ code, status: 'live', ['players.' + i + '.score']: { $exists: false } },
        { $set: { ['players.' + i + '.score']: G.run(m.game, m.seed, b.inputs) } });
      m = await M.findOne({ code });
      if (m.players.every(p => p.score !== undefined)) {
        const [a, c] = m.players, tie = a.score === c.score, win = a.score > c.score ? a : c, stake = L(m.stake);
        await begin(M, m, 'live', tie ? [[a.wallet, stake], [c.wallet, stake]] : [[win.wallet, Math.floor(stake * 2 * (1 - FEE))]], tie ? null : win.wallet, 'done');
      }
      return res.json({ ok: 1 });
    }
    if (action === 'claim') { authed(b, m, 'claim'); await claim(M, m); return res.json({ ok: 1 }); }
    throw new Error('unknown action');
  } catch (e) { res.status(400).json({ error: e.message }); }
};

// VRF result is read lazily; falls back to a server seed if the oracle is silent for VRF_MS.
async function resolveSeed(M, m) {
  let seed = null; try { seed = await vrf.read(m.code); } catch (e) {}
  const set = seed !== null ? live(seed, 'vrf') : Date.now() - m.seedingAt > VRF_MS ? live(rnd(), 'server') : null;
  if (!set) return m;
  await M.updateOne({ code: m.code, status: 'seeding' }, { $set: set });
  return M.findOne({ code: m.code });
}
// Locks the match, records what to pay, then pays each entry once (retry-safe: paid entries keep their sig).
async function begin(M, m, from, pays, winner, final) {
  const r = await M.updateOne({ code: m.code, status: from },
    { $set: { status: 'settling', pending: pays.map(([w, l]) => ({ w, l })), winner, final } });
  if (r.modifiedCount) await drain(M, m.code);
}
async function drain(M, code) {
  const m = await M.findOne({ code });
  for (let i = 0; i < m.pending.length; i++) {
    if (m.pending[i].sig) continue;
    try { const sig = await sol.pay(m.pending[i].w, m.pending[i].l); await M.updateOne({ code }, { $set: { ['pending.' + i + '.sig']: sig } }); }
    catch (e) { return M.updateOne({ code }, { $set: { status: 'payout_failed', payError: e.message } }); }
  }
  await M.updateOne({ code }, { $set: { status: m.final } });
}
// Escape hatch: cancel an open match, forfeit/refund after the play window, or retry a failed payout.
async function claim(M, m) {
  if (!claimable(m)) throw new Error('nothing to claim yet');
  const stake = L(m.stake);
  if (m.status === 'payout_failed') {
    const r = await M.updateOne({ code: m.code, status: 'payout_failed' }, { $set: { status: 'settling' } });
    return r.modifiedCount && drain(M, m.code);
  }
  if (m.status === 'open') return begin(M, m, 'open', m.players.filter(p => p.funded).map(p => [p.wallet, stake]), null, 'cancelled');
  const sub = m.players.filter(p => p.score !== undefined);
  return begin(M, m, 'live', sub.length === 1 ? [[sub[0].wallet, Math.floor(stake * 2 * (1 - FEE))]] : m.players.map(p => [p.wallet, stake]), sub.length === 1 ? sub[0].wallet : null, 'done');
}
