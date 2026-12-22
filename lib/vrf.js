// MagicBlock VRF bridge. Enabled only when DUEL_PROGRAM_ID is set and lib/duel_vrf.json (IDL from `anchor build`) exists.
const { PublicKey, Keypair, Connection, clusterApiUrl } = require('@solana/web3.js');
const QUEUE = new PublicKey('Cuj97ggrhhidhbu39TijNVqE74xvKJ69gDervRUXAxGh'); // DEFAULT_QUEUE (devnet/mainnet base layer)
const id = code => parseInt(code, 16);
exports.enabled = () => !!(process.env.DUEL_PROGRAM_ID && process.env.ESCROW_SECRET);
function prog() {
  const anchor = require('@coral-xyz/anchor'); // loaded only when VRF is actually used
  const kp = Keypair.fromSecretKey(require('./key').parseSecret(process.env.ESCROW_SECRET));
  const conn = new Connection(process.env.SOLANA_RPC || clusterApiUrl('devnet'), 'confirmed');
  const provider = new anchor.AnchorProvider(conn, new anchor.Wallet(kp), { commitment: 'confirmed' });
  return new anchor.Program({ ...require('./duel_vrf.json'), address: process.env.DUEL_PROGRAM_ID }, provider);
}
exports.request = async code => {
  const p = prog(), n = id(code);
  await p.methods.initDuel(n).rpc();
  const signature = await p.methods
    .requestSeed(n)
    .accounts({ oracleQueue: QUEUE })
    .rpc({ skipPreflight: true });

  // Preserve a linkable on-chain receipt for the hackathon submission.
  console.info(`[MAGICBLOCK_VRF] code=${code} signature=${signature}`);
  return signature;
};
exports.read = async code => {
  const anchor = require('@coral-xyz/anchor');
  const p = prog(), n = id(code);
  const pda = PublicKey.findProgramAddressSync([Buffer.from('duel'), new anchor.BN(n).toArrayLike(Buffer, 'le', 4)], p.programId)[0];
  const d = await p.account.duel.fetchNullable(pda);
  return d && d.fulfilled ? d.seed : null;
};
