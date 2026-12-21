const W = require('@solana/web3.js');
const conn = new W.Connection(process.env.SOLANA_RPC || W.clusterApiUrl('devnet'), 'confirmed');
const kp = () => W.Keypair.fromSecretKey(require('./key').parseSecret(process.env.ESCROW_SECRET));
exports.escrow = () => kp().publicKey.toBase58();
exports.verify = async (sig, from, lamports) => {
  const tx = await conn.getParsedTransaction(sig, { commitment: 'confirmed', maxSupportedTransactionVersion: 0 });
  if (!tx || tx.meta.err) return false;
  const e = exports.escrow();
  return tx.transaction.message.instructions.some(i =>
    i.program === 'system' && i.parsed?.type === 'transfer' &&
    i.parsed.info.source === from && i.parsed.info.destination === e &&
    i.parsed.info.lamports >= lamports);
};
exports.pay = async (to, lamports) => {
  const k = kp();
  const tx = new W.Transaction().add(W.SystemProgram.transfer({ fromPubkey: k.publicKey, toPubkey: new W.PublicKey(to), lamports }));
  return W.sendAndConfirmTransaction(conn, tx, [k]);
};
