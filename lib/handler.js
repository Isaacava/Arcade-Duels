const crypto = require('crypto');
const { PublicKey } = require('@solana/web3.js');
const { getDb } = require('./db');
const sol = require('./sol');
const vrf = require('./vrf');
const G = require('../public/games.js');

const FEE = 0.1;
const STAKES = [0.01, 0.05, 0.1];
const GAMES = ['drift', 'defenders', 'dojo', 'wave', '2048'];
const LIVE_MS = Number(process.env.LIVE_MS) || 300000;
const VRF_MS = Number(process.env.VRF_MS) || 60000;
const ACTIVE_STATUSES = ['open', 'seeding', 'live', 'settling', 'payout_failed'];
const L = s => Math.round(s * 1e9);
const rnd = () => crypto.randomInt(2 ** 31);
const randomCode = () => crypto.randomBytes(3).toString('hex');
const live = (seed, src) => ({ status: 'live', liveAt: Date.now(), seed, seedSource: src });
const claimable = m => m.status === 'open' || m.status === 'payout_failed' ||
  (m.status === 'live' && Date.now() - m.liveAt > LIVE_MS);

const pub = m => ({
  code: m.code, game: m.game, stake: m.stake, status: m.status,
  matchType: m.matchType || 'invite',
  createdAt: m.createdAt || null, matchedAt: m.matchedAt || null, completedAt: m.completedAt || null,
  claimable: claimable(m),
  seed: m.game === '2048' || ['open', 'seeding'].includes(m.status) ? undefined : m.seed,
  seedSource: m.seedSource, vrfRequestSig: m.vrfRequestSig || null,
  winner: m.winner, payouts: (m.pending || []).map(p => p.sig).filter(Boolean),
  players: m.players.map(p => ({
    wallet: p.wallet, funded: !!p.funded,
    submitted: p.score !== undefined, score: p.score
  }))
});

const SPKI = Buffer.from('302a300506032b6570032100', 'hex');

function walletAddress(wallet) {
  if (typeof wallet !== 'string' || wallet.length < 32 || wallet.length > 50) throw new Error('valid wallet is required');
  return new PublicKey(wallet).toBase58();
}

// Wallet ownership proof: ed25519 signature over "duel:<code>:<action>".
function authMatchmaking(b, action) {
  const wallet = walletAddress(b.wallet);
  const timestamp = Number(b.timestamp);
  if (!Number.isSafeInteger(timestamp) || Math.abs(Date.now() - timestamp) > 60000) {
    throw new Error('matchmaking request expired; try again');
  }
  const game = action === 'queue' ? String(b.game || '') : '';
  const stake = action === 'queue' ? String(b.stake ?? '') : '';
  const message = 'matchmaking:' + action + ':' + wallet + ':' + timestamp + ':' + game + ':' + stake;
  const key = crypto.createPublicKey({
    key: Buffer.concat([SPKI, new PublicKey(wallet).toBytes()]),
    format: 'der',
    type: 'spki'
  });
  if (!crypto.verify(null, Buffer.from(message), key, Buffer.from(String(b.signature || ''), 'base64'))) {
    throw new Error('wallet signature required for matchmaking');
  }
}

function authed(b, m, action) {
  if (!m.players.some(p => p.wallet === b.wallet)) throw new Error('not a player');
  const key = crypto.createPublicKey({
    key: Buffer.concat([SPKI, new PublicKey(b.wallet).toBytes()]),
    format: 'der',
    type: 'spki'
  });
  if (!crypto.verify(
    null,
    Buffer.from('duel:' + m.code + ':' + action),
    key,
    Buffer.from(String(b.signature || ''), 'base64')
  )) throw new Error('bad signature');
}

async function activeRandomMatch(M, wallet) {
  return M.findOne({
    matchType: 'random',
    status: { $in: ACTIVE_STATUSES },
    'players.wallet': wallet
  }, { sort: { matchedAt: -1, createdAt: -1 } });
}

/*
 * Random matchmaking uses a short-lived queue collection. A unique wallet index
 * stops one wallet entering the queue twice. Both entries are locked in wallet
 * order before a match is created, preventing two simultaneous searches from
 * pairing the same player into separate matches.
 */
async function queueRandom(db, M, Q, wallet, game, stake) {
  wallet = walletAddress(wallet);
  if (!GAMES.includes(game) || !STAKES.includes(stake)) throw new Error('choose a valid game and stake');

  const alreadyMatched = await activeRandomMatch(M, wallet);
  if (alreadyMatched && alreadyMatched.players.length === 2) {
    return { status: 'matched', code: alreadyMatched.code, match: pub(alreadyMatched) };
  }

  await Q.createIndex({ wallet: 1 }, { unique: true, name: 'unique_matchmaking_wallet' });

  const staleBefore = Date.now() - 30000;
  await Q.updateMany(
    { status: 'matching', lockedAt: { $lt: staleBefore } },
    { $set: { status: 'waiting' }, $unset: { matchId: '', lockedAt: '' } }
  );

  let own = await Q.findOne({ wallet });
  if (own && own.status === 'matching') return { status: 'waiting' };
  if (own && own.status === 'waiting' && (own.game !== game || own.stake !== stake)) {
    await Q.updateOne(
      { _id: own._id, status: 'waiting' },
      { $set: { game, stake, queuedAt: Date.now() } }
    );
  }
  if (!own) {
    try {
      await Q.insertOne({ wallet, game, stake, status: 'waiting', queuedAt: Date.now() });
    } catch (e) {
      if (e.code !== 11000) throw e;
    }
  }

  own = await Q.findOne({ wallet });
  if (!own || own.status !== 'waiting') return { status: 'waiting' };

  const candidates = await Q.aggregate([
    { $match: { status: 'waiting', wallet: { $ne: wallet }, game, stake } },
    { $sample: { size: 1 } }
  ]).toArray();

  if (!candidates.length) return { status: 'waiting' };

  const candidate = candidates[0];
  const token = crypto.randomBytes(16).toString('hex');
  const orderedWallets = [wallet, candidate.wallet].sort();

  const firstLock = await Q.updateOne(
    { wallet: orderedWallets[0], status: 'waiting', game, stake },
    { $set: { status: 'matching', matchId: token, lockedAt: Date.now() } }
  );
  if (!firstLock.modifiedCount) return { status: 'waiting' };

  const secondLock = await Q.updateOne(
    { wallet: orderedWallets[1], status: 'waiting', game, stake },
    { $set: { status: 'matching', matchId: token, lockedAt: Date.now() } }
  );
  if (!secondLock.modifiedCount) {
    await Q.updateOne(
      { wallet: orderedWallets[0], status: 'matching', matchId: token },
      { $set: { status: 'waiting' }, $unset: { matchId: '', lockedAt: '' } }
    );
    return { status: 'waiting' };
  }

  const players = [
    { wallet: candidate.wallet, funded: false },
    { wallet, funded: false }
  ];
  if (crypto.randomInt(2) === 1) players.reverse();

  const match = {
    code: randomCode(),
    game,
    stake,
    status: 'open',
    matchType: 'random',
    createdAt: Date.now(),
    matchedAt: Date.now(),
    players
  };

  try {
    await M.insertOne(match);
    await Q.deleteMany({ matchId: token });
    return { status: 'matched', code: match.code, match: pub(match) };
  } catch (e) {
    await Q.updateMany(
      { status: 'matching', matchId: token },
      { $set: { status: 'waiting' }, $unset: { matchId: '', lockedAt: '' } }
    );
    throw e;
  }
}

async function queueStatus(db, M, Q, wallet) {
  wallet = walletAddress(wallet);
  const match = await activeRandomMatch(M, wallet);
  if (match && match.players.length === 2) {
    return { status: 'matched', code: match.code, match: pub(match) };
  }
  const entry = await Q.findOne({ wallet });
  if (!entry) return { status: 'idle' };
  return queueRandom(db, M, Q, wallet, entry.game, entry.stake);
}


const V2048_TIME_LIMIT = Math.max(30, Math.min(900, Number(process.env.VERSUS_2048_TIME_LIMIT) || 120));
const V2048_MAX_MOVES = 3000;
const V2048_MIN_MOVE_GAP_MS = Math.max(0, Number(process.env.VERSUS_2048_MIN_MOVE_GAP_MS ?? 60));
function v2048Initial(seed) {
  let board = Array(16).fill(0);
  board = v2048Spawn(board, seed, 0);
  return v2048Spawn(board, seed, 1);
}
function v2048Spawn(board, seed, n) {
  const empty = [];
  for (let i = 0; i < 16; i++) if (board[i] === 0) empty.push(i);
  if (!empty.length) return board;
  const hash = crypto.createHash('sha256').update(String(seed) + ':' + n).digest();
  const a = hash.readUInt32BE(0), b = hash.readUInt32BE(4);
  board[empty[a % empty.length]] = b % 10 === 0 ? 4 : 2;
  return board;
}
function v2048Slide(board, direction) {
  if (!['U','D','L','R'].includes(direction)) throw new Error('invalid 2048 direction');
  let gain = 0;
  const out = board.slice();
  for (let k = 0; k < 4; k++) {
    const idx = [];
    for (let j = 0; j < 4; j++) {
      idx.push(direction === 'L' ? k*4+j :
        direction === 'R' ? k*4+(3-j) :
        direction === 'U' ? j*4+k : (3-j)*4+k);
    }
    const line = idx.map(i => board[i]).filter(v => v !== 0);
    const merged = [];
    for (let p = 0; p < line.length; p++) {
      if (p+1 < line.length && line[p] === line[p+1]) {
        const value = line[p]*2;
        merged.push(value); gain += value; p++;
      } else merged.push(line[p]);
    }
    while (merged.length < 4) merged.push(0);
    idx.forEach((cell,j) => { out[cell] = merged[j]; });
  }
  return { board:out, gain, changed:out.some((v,i) => v !== board[i]) };
}
function v2048HasMoves(board) {
  if (board.includes(0)) return true;
  for (let r=0;r<4;r++) for (let c=0;c<4;c++) {
    const v=board[r*4+c];
    if ((c<3 && board[r*4+c+1]===v) || (r<3 && board[(r+1)*4+c]===v)) return true;
  }
  return false;
}
function v2048State(attempt, now=Date.now()) {
  const remaining = Math.max(0, V2048_TIME_LIMIT*1000 - (now-attempt.startedAt));
  return {
    board:attempt.board, score:attempt.score, moves:attempt.moves,
    maxTile:Math.max(...attempt.board), status:attempt.status,
    time_left_ms:remaining, time_limit:V2048_TIME_LIMIT,
    finish_reason:attempt.finishReason || null
  };
}
async function v2048FinishPlayer(M, match, index, reason='manual') {
  const p = match.players[index], attempt=p.game2048;
  if (!attempt) throw new Error('start Versus 2048 first');
  if (p.score !== undefined) return;
  const score = Number(attempt.score || 0);
  const now = Date.now();
  await M.updateOne(
    { code:match.code, status:'live', ['players.'+index+'.score']:{ $exists:false } },
    { $set:{
      ['players.'+index+'.score']:score,
      ['players.'+index+'.game2048.status']:'finished',
      ['players.'+index+'.game2048.finishReason']:reason,
      ['players.'+index+'.game2048.finishedAt']:now
    } }
  );
  const fresh=await M.findOne({code:match.code});
  if (fresh && fresh.players.length===2 && fresh.players.every(x=>x.score!==undefined)) {
    const [a,b]=fresh.players, tie=a.score===b.score, winner=a.score>b.score?a:b, stake=L(fresh.stake);
    await begin(M,fresh,'live',
      tie?[[a.wallet,stake],[b.wallet,stake]]:[[winner.wallet,Math.floor(stake*2*(1-FEE))]],
      tie?null:winner.wallet,'done');
  }
  return M.findOne({code:match.code});
}
async function v2048EnsureStarted(M, match, index) {
  if(match.status!=='live') throw new Error('match is not ready');
  if(match.game!=='2048') throw new Error('this is not a Versus 2048 match');
  const player=match.players[index];
  if(!player) throw new Error('not a player');
  if(player.score!==undefined) throw new Error('you already finished this game');
  let attempt=player.game2048;
  if(!attempt) {
    const now=Date.now();
    attempt={board:v2048Initial(match.seed),score:0,moves:0,startedAt:now,lastMoveAt:now,status:'playing'};
    await M.updateOne(
      {code:match.code,status:'live',['players.'+index+'.score']:{ $exists:false },['players.'+index+'.game2048']:{ $exists:false }},
      {$set:{['players.'+index+'.game2048']:attempt}}
    );
    match=await M.findOne({code:match.code});
    attempt=match.players[index].game2048;
  }
  if(attempt.status==='finished') throw new Error('you already finished this game');
  if(Date.now()-attempt.startedAt>V2048_TIME_LIMIT*1000+1500) {
    await v2048FinishPlayer(M,match,index,'time');
    throw new Error('your Versus 2048 timer has ended');
  }
  return {match,attempt};
}

function historyItem(m, wallet) {
  const mine = m.players.find(p => p.wallet === wallet);
  const opponent = m.players.find(p => p.wallet !== wallet);
  const finished = m.status === 'done';
  return {
    code: m.code,
    game: m.game,
    stake: m.stake,
    status: m.status,
    result: !finished ? m.status : m.winner === wallet ? 'win' : m.winner === null ? 'draw' : 'loss',
    score: mine && mine.score !== undefined ? mine.score : null,
    opponentScore: opponent && opponent.score !== undefined ? opponent.score : null,
    opponent: opponent ? opponent.wallet : null,
    winner: m.winner || null,
    matchType: m.matchType || 'invite',
    createdAt: m.createdAt || m.liveAt || null,
    completedAt: m.completedAt || null
  };
}

async function readHistory(M, wallet, limit = 100) {
  wallet = walletAddress(wallet);
  const matches = await M.find({ 'players.wallet': wallet })
    .sort({ completedAt: -1, createdAt: -1, liveAt: -1 })
    .limit(limit)
    .toArray();
  return matches.map(m => historyItem(m, wallet));
}

async function readProfile(M, wallet) {
  const history = await readHistory(M, wallet, 5000);
  const completed = history.filter(m => m.status === 'done');
  const wins = completed.filter(m => m.result === 'win').length;
  const losses = completed.filter(m => m.result === 'loss').length;
  const draws = completed.filter(m => m.result === 'draw').length;
  const totalStaked = completed.reduce((sum, m) => sum + m.stake, 0);
  const totalReturned = completed.reduce((sum, m) => {
    if (m.result === 'win') return sum + m.stake * 1.8;
    if (m.result === 'draw') return sum + m.stake;
    return sum;
  }, 0);
  const scores = completed.map(m => m.score).filter(Number.isFinite);
  const byGame = {};
  for (const item of completed) {
    byGame[item.game] = byGame[item.game] || { played: 0, wins: 0 };
    byGame[item.game].played++;
    if (item.result === 'win') byGame[item.game].wins++;
  }
  return {
    wallet: walletAddress(wallet),
    played: completed.length,
    wins, losses, draws,
    winRate: completed.length ? Math.round(wins / completed.length * 100) : 0,
    totalStaked: Number(totalStaked.toFixed(6)),
    returned: Number(totalReturned.toFixed(6)),
    net: Number((totalReturned - totalStaked).toFixed(6)),
    bestScore: scores.length ? Math.max(...scores) : 0,
    byGame,
    recent: history.slice(0, 5)
  };
}

async function readLeaderboard(M) {
  const rows = await M.aggregate([
    { $match: { status: 'done' } },
    { $unwind: '$players' },
    { $group: {
      _id: '$players.wallet',
      played: { $sum: 1 },
      wins: { $sum: { $cond: [{ $eq: ['$winner', '$players.wallet'] }, 1, 0] } },
      draws: { $sum: { $cond: [{ $eq: ['$winner', null] }, 1, 0] } },
      losses: { $sum: { $cond: [{ $and: [{ $ne: ['$winner', null] }, { $ne: ['$winner', '$players.wallet'] }] }, 1, 0] } },
      score: { $sum: { $ifNull: ['$players.score', 0] } }
    } },
    { $sort: { wins: -1, score: -1, played: -1 } },
    { $limit: 50 }
  ]).toArray();
  return rows.map((p, i) => ({
    rank: i + 1,
    wallet: p._id,
    played: p.played,
    wins: p.wins,
    losses: p.losses,
    draws: p.draws,
    score: p.score,
    winRate: p.played ? Math.round(p.wins / p.played * 100) : 0
  }));
}

module.exports = async (req, res) => {
  try {
    const b = req.body || {};
    const { action, code, wallet } = b;
    const db = await getDb();
    const M = db.collection('matches');
    const Q = db.collection('matchmaking_queue');

    if (action === 'config') return res.json({ escrow: sol.escrow(), games: GAMES, stakes: STAKES });

    if (action === 'queue') {
      authMatchmaking(b, 'queue');
      const stake = Number(b.stake);
      const result = await queueRandom(db, M, Q, b.wallet, b.game, stake);
      return res.json(result);
    }
    if (action === 'queue-status') return res.json(await queueStatus(db, M, Q, wallet));
    if (action === 'leave-queue') {
      authMatchmaking(b, 'leave-queue');
      const w = walletAddress(wallet);
      const active = await activeRandomMatch(M, w);
      if (active && active.players.length === 2) return res.json({ status: 'matched', code: active.code });
      const result = await Q.deleteOne({ wallet: w, status: 'waiting' });
      const remaining = await Q.findOne({ wallet: w });
      if (remaining && remaining.status === 'matching') return res.json({ status: 'matching' });
      return res.json({ status: 'left', left: result.deletedCount > 0 });
    }

    if (action === 'history') return res.json({ matches: await readHistory(M, wallet) });
    if (action === 'profile') return res.json(await readProfile(M, wallet));
    if (action === 'leaderboard') return res.json({ players: await readLeaderboard(M) });

    if (action === 'create') {
      const stake = Number(b.stake);
      const w = walletAddress(wallet);
      if (!STAKES.includes(stake) || !GAMES.includes(b.game)) throw new Error('bad request');
      const c = randomCode();
      await M.insertOne({
        code: c, game: b.game, stake, status: 'open', matchType: 'invite',
        createdAt: Date.now(), players: [{ wallet: w, funded: false }]
      });
      return res.json({ code: c });
    }

    let m = await M.findOne({ code });
    if (!m) throw new Error('match not found');

    if (action === 'get') {
      if (m.status === 'seeding') m = await resolveSeed(M, m);
      return res.json(pub(m));
    }

    if (action === 'join') {
      const w = walletAddress(wallet);
      const r = await M.updateOne(
        { code, status: 'open', 'players.1': { $exists: false }, 'players.0.wallet': { $ne: w } },
        { $push: { players: { wallet: w, funded: false } }, $set: { matchedAt: Date.now() } }
      );
      if (!r.modifiedCount) throw new Error('cannot join');
      return res.json({ ok: 1 });
    }

    if (action === 'fund') {
      const w = walletAddress(wallet);
      m = await M.findOne({ code });
      const i = m ? m.players.findIndex(p => p.wallet === w) : -1;
      if (!m || m.players.length !== 2 || i < 0) throw new Error('bad fund request');

      // Wallet adapters and queue polling can deliver the same funding request
      // more than once. Treat the exact same confirmed signature as idempotent,
      // including after the second player has moved the match to seeding/live.
      if (m.players[i].funded) {
        if (m.players[i].sig === b.sig) return res.json({ ok: 1, alreadyFunded: true });
        throw new Error('stake already recorded; do not send another transfer');
      }
      if (m.status !== 'open') throw new Error('match is no longer accepting stakes');
      if (await M.findOne({ 'players.sig': b.sig })) throw new Error('signature already used');
      if (!await sol.verify(b.sig, w, L(m.stake))) throw new Error('deposit not found yet, retry');
      const funded = await M.updateOne(
        { code, status: 'open', ['players.' + i + '.funded']: false },
        { $set: { ['players.' + i + '.funded']: true, ['players.' + i + '.sig']: b.sig } }
      );
      if (!funded.modifiedCount) {
        const latest = await M.findOne({ code });
        if (latest && latest.players[i] && latest.players[i].funded && latest.players[i].sig === b.sig) {
          return res.json({ ok: 1, alreadyFunded: true });
        }
        throw new Error('stake state changed; refresh the duel before trying again');
      }
      const v = vrf.enabled();
      const both = await M.updateOne(
        { code, status: 'open', 'players.0.funded': true, 'players.1.funded': true },
        { $set: v ? { status: 'seeding', seedingAt: Date.now() } : live(rnd(), 'server') }
      );
      if (both.modifiedCount && v) try {
        const signature = await vrf.request(code);
        await M.updateOne({ code, status: 'seeding' }, { $set: { vrfRequestSig: signature } });
      } catch (e) {
        await M.updateOne({ code, status: 'seeding' }, { $set: { ...live(rnd(), 'server'), vrfError: e.message } });
      }
      return res.json({ ok: 1 });
    }

    if (action === '2048-start') {
      authed(b,m,'2048-start');
      const i=m.players.findIndex(p=>p.wallet===wallet);
      const state=await v2048EnsureStarted(M,m,i);
      return res.json({ok:1,attempt:v2048State(state.attempt)});
    }
    if (action === '2048-move') {
      if(!['U','D','L','R'].includes(b.dir))throw new Error('invalid move');
      if(!Number.isSafeInteger(b.seq)||b.seq<0)throw new Error('invalid move sequence');
      authed(b,m,'2048-move:'+b.seq+':'+b.dir);
      const i=m.players.findIndex(p=>p.wallet===wallet);
      const state=await v2048EnsureStarted(M,m,i);
      const a=state.attempt, now=Date.now();
      if(b.seq!==a.moves)throw new Error('stale move sequence; refresh the board');
      if(now-a.startedAt>V2048_TIME_LIMIT*1000+1500){
        await v2048FinishPlayer(M,state.match,i,'time');
        const fresh=await M.findOne({code});
        return res.json({ok:1,finished:true,attempt:v2048State(fresh.players[i].game2048)});
      }
      if(now-a.lastMoveAt<V2048_MIN_MOVE_GAP_MS)throw new Error('too fast');
      const move=v2048Slide(a.board,b.dir);
      if(!move.changed)return res.json({ok:1,valid:false,attempt:v2048State(a)});
      const nextMoves=a.moves+1;
      const board=v2048Spawn(move.board,String(m.seed),2+a.moves);
      const score=a.score+move.gain;
      const finishReason=!v2048HasMoves(board)?'no_moves':(nextMoves>=V2048_MAX_MOVES?'max_moves':null);
      const update={$set:{
        ['players.'+i+'.game2048.board']:board,
        ['players.'+i+'.game2048.score']:score,
        ['players.'+i+'.game2048.moves']:nextMoves,
        ['players.'+i+'.game2048.lastMoveAt']:now
      }};
      if(finishReason){
        update.$set['players.'+i+'.game2048.status']='finished';
        update.$set['players.'+i+'.game2048.finishReason']=finishReason;
        update.$set['players.'+i+'.game2048.finishedAt']=now;
        update.$set['players.'+i+'.score']=score;
      }
      const wrote=await M.updateOne(
        {code,status:'live',['players.'+i+'.game2048.status']:'playing',['players.'+i+'.game2048.moves']:a.moves,['players.'+i+'.game2048.lastMoveAt']:a.lastMoveAt},
        update
      );
      if(!wrote.modifiedCount)throw new Error('move already processed; refresh the board');
      let fresh=await M.findOne({code});
      if(finishReason&&fresh.players.every(p=>p.score!==undefined)){
        const [p1,p2]=fresh.players,tie=p1.score===p2.score,winner=p1.score>p2.score?p1:p2,stake=L(fresh.stake);
        await begin(M,fresh,'live',tie?[[p1.wallet,stake],[p2.wallet,stake]]:[[winner.wallet,Math.floor(stake*2*(1-FEE))]],tie?null:winner.wallet,'done');
        fresh=await M.findOne({code});
      }
      const updated=fresh.players[i].game2048;
      return res.json({ok:1,valid:true,finished:!!finishReason,attempt:v2048State(updated)});
    }
    if (action === '2048-finish') {
      authed(b,m,'2048-finish');
      const i=m.players.findIndex(p=>p.wallet===wallet);
      if(i<0||m.game!=='2048')throw new Error('not a Versus 2048 player');
      m=await M.findOne({code});
      const final=await v2048FinishPlayer(M,m,i,b.reason==='time'?'time':'manual');
      return res.json({ok:1,match:pub(final)});
    }

    if (action === 'submit') {
      authed(b, m, 'submit');
      if(m.game==='2048')throw new Error('Versus 2048 uses server-authoritative moves');
      const i = m.players.findIndex(p => p.wallet === wallet);
      if (m.status !== 'live' || m.players[i].score !== undefined) throw new Error('cannot submit');
      await M.updateOne(
        { code, status: 'live', ['players.' + i + '.score']: { $exists: false } },
        { $set: { ['players.' + i + '.score']: G.run(m.game, m.seed, b.inputs) } }
      );
      m = await M.findOne({ code });
      if (m.players.every(p => p.score !== undefined)) {
        const [a, c] = m.players, tie = a.score === c.score;
        const win = a.score > c.score ? a : c, stake = L(m.stake);
        await begin(M, m, 'live',
          tie ? [[a.wallet, stake], [c.wallet, stake]] : [[win.wallet, Math.floor(stake * 2 * (1 - FEE))]],
          tie ? null : win.wallet, 'done');
      }
      return res.json({ ok: 1 });
    }
    if (action === 'claim') {
      authed(b, m, 'claim');
      await claim(M, m);
      return res.json({ ok: 1 });
    }
    throw new Error('unknown action');
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
};

async function resolveSeed(M, m) {
  let seed = null;
  try { seed = await vrf.read(m.code); } catch (e) {}
  const set = seed !== null ? live(seed, 'vrf')
    : Date.now() - m.seedingAt > VRF_MS ? live(rnd(), 'server') : null;
  if (!set) return m;
  await M.updateOne({ code: m.code, status: 'seeding' }, { $set: set });
  return M.findOne({ code: m.code });
}

async function begin(M, m, from, pays, winner, final) {
  const r = await M.updateOne({ code: m.code, status: from },
    { $set: { status: 'settling', pending: pays.map(([w, l]) => ({ w, l })), winner, final } });
  if (r.modifiedCount) await drain(M, m.code);
}

async function drain(M, code) {
  const m = await M.findOne({ code });
  for (let i = 0; i < m.pending.length; i++) {
    if (m.pending[i].sig) continue;
    try {
      const sig = await sol.pay(m.pending[i].w, m.pending[i].l);
      await M.updateOne({ code }, { $set: { ['pending.' + i + '.sig']: sig } });
    } catch (e) {
      return M.updateOne({ code }, { $set: { status: 'payout_failed', payError: e.message } });
    }
  }
  await M.updateOne({ code }, {
    $set: { status: m.final, completedAt: Date.now() }
  });
}

async function claim(M, m) {
  if (!claimable(m)) throw new Error('nothing to claim yet');
  const stake = L(m.stake);
  if (m.status === 'payout_failed') {
    const r = await M.updateOne({ code: m.code, status: 'payout_failed' }, { $set: { status: 'settling' } });
    return r.modifiedCount && drain(M, m.code);
  }
  if (m.status === 'open') {
    return begin(M, m, 'open', m.players.filter(p => p.funded).map(p => [p.wallet, stake]), null, 'cancelled');
  }
  const sub = m.players.filter(p => p.score !== undefined);
  return begin(M, m, 'live',
    sub.length === 1 ? [[sub[0].wallet, Math.floor(stake * 2 * (1 - FEE))]] : m.players.map(p => [p.wallet, stake]),
    sub.length === 1 ? sub[0].wallet : null, 'done');
}
