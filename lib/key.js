// Accepts the escrow secret key as either Phantom's base58 string or a JSON byte array "[12,34,...]".
const A = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
function b58(str) {
  let n = 0n; for (const ch of str) { const i = A.indexOf(ch); if (i < 0) throw new Error('ESCROW_SECRET has an invalid character: ' + ch); n = n * 58n + BigInt(i); }
  const hex = n.toString(16); const bytes = Buffer.from(hex.length % 2 ? '0' + hex : hex, 'hex');
  const zeros = str.length - str.replace(/^1+/, '').length;
  return Uint8Array.from([...Buffer.alloc(zeros), ...bytes]);
}
exports.parseSecret = raw => {
  const s = String(raw || '').trim().replace(/^["']|["']$/g, '');
  if (!s) throw new Error('ESCROW_SECRET is not set');
  const bytes = s.startsWith('[') ? Uint8Array.from(JSON.parse(s)) : b58(s);
  if (bytes.length !== 64) throw new Error('ESCROW_SECRET must be a 64-byte secret key (got ' + bytes.length + ' bytes). Export the PRIVATE KEY from Phantom, not the address.');
  return bytes;
};
