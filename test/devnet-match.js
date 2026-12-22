// Real Solana Devnet two-wallet matchmaking + MagicBlock VRF smoke test.
// Uses a dedicated Devnet deployer keypair as the test escrow; never use this pattern on mainnet.
const W = require('@solana/web3.js');
const { parseSecret } = require('../lib/key');
const { sleep } = require('./util');

const PROGRAM_ID = process.env.DUEL_PROGRAM_ID;
const RPC = process.env.SOLANA_RPC || 'https://rpc.magicblock.app/devnet';
const API = process.env.API || 'http://127.0.0.1:3000/api/match';
const STAKE = 0.01;
const FUNDING = 0.05;

function assert(condition, message) {
  if (!condition) throw new Error(message);
  console.log('✓ ' + message);
}
async function post(body) {
  const response = await fetch(API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const value = await response.json();
  if (!response.ok || value.error) throw new Error(value.error || 'API request failed');
  return value;
}
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

async function main() {
  if (!PROGRAM_ID) throw new Error('DUEL_PROGRAM_ID is required');
  const payer = W.Keypair.fromSecretKey(parseSecret(process.env.DEVNET_DEPLOYER_KEYPAIR));
  // The local API uses the same signer as escrow and as the MagicBlock VRF request payer.
  process.env.ESCROW_SECRET = JSON.stringify([...payer.secretKey]);

  const connection = new W.Connection(RPC, 'confirmed');
  const program = new W.PublicKey(PROGRAM_ID);
  const account = await connection.getAccountInfo(program, 'confirmed');
  assert(!!account && account.executable, 'deployed Anchor VRF program is executable on Devnet');

  const escrow = payer.publicKey.toBase58();
  const cfg = await post({ action: 'config' });
  assert(cfg.escrow === escrow, 'local API escrow matches the funded Devnet test signer');

  const a = W.Keypair.generate();
  const b = W.Keypair.generate();
  const fundPlayer = async player => {
    const tx = new W.Transaction().add(W.SystemProgram.transfer({
      fromPubkey: payer.publicKey,
      toPubkey: player.publicKey,
      lamports: Math.round(FUNDING * W.LAMPORTS_PER_SOL)
    }));
    await W.sendAndConfirmTransaction(connection, tx, [payer], { commitment: 'confirmed' });
  };
  await fundPlayer(a);
  await fundPlayer(b);
  const keys = {
    [a.publicKey.toBase58()]: a,
    [b.publicKey.toBase58()]: b
  };

  const sign = (kp, message) => {
    const crypto = require('crypto');
    const prefix = Buffer.from('302e020100300506032b657004220420', 'hex');
    const privateKey = crypto.createPrivateKey({
      key: Buffer.concat([prefix, Buffer.from(kp.secretKey.slice(0, 32))]),
      format: 'der',
      type: 'pkcs8'
    });
    return crypto.sign(null, Buffer.from(message), privateKey).toString('base64');
  };
  const matchmaking = async (action, wallet, game = '', stake = '') => {
    const timestamp = Date.now();
    const signature = sign(keys[wallet], `matchmaking:${action}:${wallet}:${timestamp}:${game}:${stake}`);
    return post({ action, wallet, game, stake, timestamp, signature });
  };
  const submit = async (wallet, code, inputs) => {
    const signature = sign(keys[wallet], `duel:${code}:submit`);
    return post({ action: 'submit', wallet, code, inputs, signature });
  };
  const sendStake = async (player, code) => {
    const tx = new W.Transaction().add(W.SystemProgram.transfer({
      fromPubkey: player.publicKey,
      toPubkey: new W.PublicKey(escrow),
      lamports: Math.round(STAKE * W.LAMPORTS_PER_SOL)
    }));
    const sig = await W.sendAndConfirmTransaction(connection, tx, [player], { commitment: 'confirmed' });
    const accepted = await post({ action: 'fund', code, wallet: player.publicKey.toBase58(), sig });
    assert(accepted.ok, 'stake accepted for ' + player.publicKey.toBase58().slice(0, 8));
    return sig;
  };

  const walletA = a.publicKey.toBase58();
  const walletB = b.publicKey.toBase58();
  const q1 = await matchmaking('queue', walletA, 'drift', STAKE);
  assert(q1.status === 'waiting', 'first wallet enters random matchmaking');
  const q2 = await matchmaking('queue', walletB, 'drift', STAKE);
  assert(q2.status === 'matched' && !!q2.code, 'second wallet is randomly matched');
  const code = q2.code;

  await sendStake(a, code);
  await sendStake(b, code);
  let match;
  const deadline = Date.now() + 180000;
  while (Date.now() < deadline) {
    match = await post({ action: 'get', code });
    if (match.status === 'live') break;
    if (match.status === 'payout_failed' || match.status === 'cancelled') {
      throw new Error('Match entered unexpected state: ' + match.status);
    }
    await pause(2500);
  }
  assert(match && match.status === 'live', 'both funded wallets reached the live match state');
  console.log('MATCH_CODE=' + code);
  console.log('SEED_SOURCE=' + match.seedSource);
  console.log('VRF_REQUEST_SIGNATURE=' + (match.vrfRequestSig || 'missing'));
  if (match.vrfRequestSig) {
    console.log('VRF_REQUEST_EXPLORER=https://explorer.solana.com/tx/' + match.vrfRequestSig + '?cluster=devnet');
  }

  // Finish the real match even if the oracle falls back, so test stakes are not left locked.
  const { G } = require('../public/games.js');
  const game = G.drift;
  const state = game.init(match.seed);
  const inputs = [];
  let hold = 0, last = -9;
  for (let frame = 0; frame < game.maxFrames && !state.dead; frame++) {
    let action = -1;
    const want = state.x > state.CX[state.t] + 2 ? 1 :
      state.x < state.CX[state.t] - 2 ? 0 : hold;
    if (want !== hold && frame - last >= 3) {
      hold = want; action = hold; inputs.push([frame, action]); last = frame;
    }
    game.step(state, action);
  }
  await submit(walletA, code, inputs);
  await submit(walletB, code, []);
  match = await post({ action: 'get', code });
  assert(match.status === 'done', 'two-wallet match settled and paid out');
  console.log('WINNER=' + (match.winner || 'draw'));
  console.log('PAYOUT_SIGNATURES=' + JSON.stringify(match.payouts || []));
  for (const sig of match.payouts || []) {
    console.log('PAYOUT_EXPLORER=https://explorer.solana.com/tx/' + sig + '?cluster=devnet');
  }
  assert(match.vrfRequestSig, 'backend recorded the MagicBlock VRF request transaction');
  assert(match.seedSource === 'vrf', 'match seed came from the MagicBlock VRF callback');
  assert(Number.isInteger(match.seed), 'VRF callback seed is present in the live match');
  console.log('DEVNET_TWO_WALLET_VRF_SMOKE=PASS');
}

main().catch(error => {
  console.error('DEVNET_TWO_WALLET_VRF_SMOKE=FAIL', error && error.stack || error);
  process.exit(1);
});
