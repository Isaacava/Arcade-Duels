#!/usr/bin/env bash
# Portable local integration suite: MongoDB + Solana test validator + API + browser UI.
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

MONGOD_BIN="${MONGOD_BIN:-$(command -v mongod || true)}"
VALIDATOR_BIN="${SOLANA_TEST_VALIDATOR_BIN:-$(command -v solana-test-validator || true)}"
if [[ -z "${MONGODB_URI:-}" && ( -z "$MONGOD_BIN" || ! -x "$MONGOD_BIN" ) ]]; then
  echo "Missing mongod. Install it, or provide MONGODB_URI for an existing MongoDB server." >&2
  exit 1
fi
if [[ -z "${SOLANA_RPC:-}" && ( -z "$VALIDATOR_BIN" || ! -x "$VALIDATOR_BIN" ) ]]; then
  echo "Missing solana-test-validator. Install it, or provide SOLANA_RPC for an existing test validator." >&2
  exit 1
fi

TMP="$(mktemp -d)"
MONGO_PID=""; VALIDATOR_PID=""; SERVER_A_PID=""; SERVER_B_PID=""
cleanup() {
  for pid in "$SERVER_A_PID" "$SERVER_B_PID" "$VALIDATOR_PID" "$MONGO_PID"; do
    [[ -n "$pid" ]] && kill "$pid" 2>/dev/null || true
  done
  for pid in "$SERVER_A_PID" "$SERVER_B_PID" "$VALIDATOR_PID" "$MONGO_PID"; do
    [[ -n "$pid" ]] && wait "$pid" 2>/dev/null || true
  done
  if [[ "${KEEP_TEST_LOGS:-0}" == "1" ]]; then
    echo "Test logs retained at $TMP"
  else
    rm -rf "$TMP"
  fi
}
trap cleanup EXIT INT TERM

mkdir -p "$TMP/mongo" "$TMP/ledger"
if [[ -z "${MONGODB_URI:-}" ]]; then
  "$MONGOD_BIN" --dbpath "$TMP/mongo" --bind_ip 127.0.0.1 --port 27017 --quiet >"$TMP/mongod.log" 2>&1 &
  MONGO_PID=$!
  export MONGODB_URI=mongodb://127.0.0.1:27017
fi
if [[ -z "${SOLANA_RPC:-}" ]]; then
  "$VALIDATOR_BIN" --reset --ledger "$TMP/ledger" --quiet >"$TMP/validator.log" 2>&1 &
  VALIDATOR_PID=$!
  export SOLANA_RPC=http://127.0.0.1:8899
fi
node -e "const W=require('@solana/web3.js');console.log(JSON.stringify([...W.Keypair.generate().secretKey]))" > "$TMP/escrow.json"
export ESCROW_SECRET="$(cat "$TMP/escrow.json")"

ready=0
for i in $(seq 1 90); do
  if curl -fsS -X POST -H 'Content-Type: application/json' \
    -d '{"jsonrpc":"2.0","id":1,"method":"getHealth"}' "$SOLANA_RPC" 2>/dev/null | grep -q ok; then
    ready=1; break
  fi
  if [[ -n "$VALIDATOR_PID" ]] && ! kill -0 "$VALIDATOR_PID" 2>/dev/null; then
    echo "solana-test-validator exited before becoming healthy." >&2
    tail -n 80 "$TMP/validator.log" >&2
    exit 1
  fi
  sleep 2
done
if [[ "$ready" != "1" ]]; then
  echo "Solana test validator did not become healthy." >&2
  tail -n 80 "$TMP/validator.log" >&2
  exit 1
fi

node -e "
const W=require('@solana/web3.js');
const k=W.Keypair.fromSecretKey(Uint8Array.from(JSON.parse(process.env.ESCROW_SECRET)));
const c=new W.Connection(process.env.SOLANA_RPC,'confirmed');
c.requestAirdrop(k.publicKey,10e9)
 .then(s=>c.confirmTransaction(s,'confirmed'))
 .then(()=>console.log('escrow funded'))
 .catch(e=>{console.error(e);process.exit(1)});
"

PORT=3000 node test/dev-server.js >"$TMP/server-a.log" 2>&1 &
SERVER_A_PID=$!
PORT=3001 LIVE_MS=3000 VRF_MS=1500 DUEL_PROGRAM_ID=11111111111111111111111111111111 node test/dev-server.js >"$TMP/server-b.log" 2>&1 &
SERVER_B_PID=$!

for i in $(seq 1 30); do
  if curl -fsS http://127.0.0.1:3000/ >/dev/null 2>&1 && curl -fsS http://127.0.0.1:3001/ >/dev/null 2>&1; then break; fi
  sleep 1
done

RC=0
echo "######## E2E game, staking and payout tests"
node test/e2e.js || RC=1
echo "######## E2E timeouts, VRF fallback and payout retry"
API=http://127.0.0.1:3001/api/match node test/e2e2.js || RC=1
echo "######## Browser UI tests (jsdom + mock Phantom)"
node test/ui.js || RC=1

if [[ "$RC" != "0" ]]; then
  echo "######## Server logs"
  tail -n 100 "$TMP/server-a.log" "$TMP/server-b.log" 2>/dev/null || true
  echo "######## Validator log"
  tail -n 80 "$TMP/validator.log" 2>/dev/null || true
fi
exit "$RC"
