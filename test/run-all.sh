#!/bin/bash
# Boots mongod + solana-test-validator + dev server, runs e2e, tears everything down.
T=/home/claude/tools; cd /home/claude/arcade-duels
rm -rf /tmp/mdb /tmp/ledger; mkdir -p /tmp/mdb
$T/mm/envs/m/bin/mongod --dbpath /tmp/mdb --bind_ip 127.0.0.1 --port 27017 --quiet > /tmp/mongod.log 2>&1 &
$T/solana-release/bin/solana-test-validator --reset --ledger /tmp/ledger --quiet > /tmp/validator.log 2>&1 &
export SOLANA_RPC=http://127.0.0.1:8899 MONGODB_URI=mongodb://127.0.0.1:27017
node -e "const W=require('@solana/web3.js');console.log(JSON.stringify([...W.Keypair.generate().secretKey]))" > /tmp/escrow.json
export ESCROW_SECRET="$(cat /tmp/escrow.json)"
for i in $(seq 1 60); do curl -s -X POST -H 'Content-Type: application/json' -d '{"jsonrpc":"2.0","id":1,"method":"getHealth"}' $SOLANA_RPC | grep -q ok && break; sleep 2; done
echo "validator ready after ~$((i*2))s"
node -e "
const W=require('@solana/web3.js');const k=W.Keypair.fromSecretKey(Uint8Array.from(JSON.parse(process.env.ESCROW_SECRET)));
const c=new W.Connection(process.env.SOLANA_RPC,'confirmed');c.requestAirdrop(k.publicKey,10e9).then(s=>c.confirmTransaction(s,'confirmed')).then(()=>console.log('escrow funded'))"
PORT=3000 node test/dev-server.js > /tmp/server.log 2>&1 &
PORT=3001 LIVE_MS=3000 VRF_MS=1500 DUEL_PROGRAM_ID=11111111111111111111111111111111 node test/dev-server.js > /tmp/serverB.log 2>&1 &
sleep 2
node test/e2e.js; RC=$?
echo '######## server B (timeouts/VRF fallback)'; API=http://127.0.0.1:3001/api/match node test/e2e2.js || RC=1
echo "######## UI (jsdom)"; node test/ui.js || RC=1
echo "--- server log"; tail -n 3 /tmp/server.log
kill %1 %2 %3 %4 2>/dev/null; pkill -f solana-test-validator; pkill mongod; exit $RC
