// ArisanStellar — rotating savings (arisan) escrow on Stellar testnet.
// Demo only: creates throwaway testnet accounts funded by Friendbot.
// No mainnet, no real funds, no user keys are ever requested.
import http from 'node:http';
import { Keypair, Account, TransactionBuilder, Networks, Operation, Asset, Memo } from '@stellar/stellar-sdk';

// Respect HTTPS_PROXY when present (some sandboxes/CI need it); no-op otherwise.
if (process.env.STELLAR_USE_PROXY === '1' && (process.env.HTTPS_PROXY || process.env.https_proxy)) {
  const { setGlobalDispatcher, ProxyAgent } = await import('undici');
  setGlobalDispatcher(new ProxyAgent(process.env.HTTPS_PROXY || process.env.https_proxy));
}

const HORIZON = 'https://horizon-testnet.stellar.org';
const FRIENDBOT = 'https://friendbot.stellar.org';

async function fetchRetry(url, opts = {}, tries = 4) {
  let last;
  for (let i = 1; i <= tries; i++) {
    try { return await fetch(url, { ...opts, signal: AbortSignal.timeout(25000) }); }
    catch (e) { last = e; await new Promise((r) => setTimeout(r, 1500 * i)); }
  }
  throw last;
}
const PORT = process.env.PORT || 4173;

async function fund(publicKey) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const r = await fetchRetry(`${FRIENDBOT}/?addr=${encodeURIComponent(publicKey)}`);
      if (r.ok) return r.json();
      if (attempt === 3) throw new Error(`Friendbot failed for ${publicKey}: ${r.status}`);
    } catch (e) {
      if (attempt === 3) throw new Error(`Friendbot ${publicKey}: ${e.cause?.message || e.message}`);
    }
    await new Promise((res) => setTimeout(res, 2000 * attempt));
  }
}

async function loadAccount(publicKey) {
  const r = await fetchRetry(`${HORIZON}/accounts/${publicKey}`);
  if (!r.ok) throw new Error(`Horizon account ${publicKey}: ${r.status}`);
  return r.json();
}

async function pay(fromKp, toPublic, amount, memoText) {
  const acc = await loadAccount(fromKp.publicKey());
  const account = new Account(fromKp.publicKey(), acc.sequence);
  const tx = new TransactionBuilder(account, {
    fee: '1000',
    networkPassphrase: Networks.TESTNET,
  })
    .addOperation(Operation.payment({ destination: toPublic, asset: Asset.native(), amount: String(amount) }))
    .addMemo(Memo.text(memoText.slice(0, 28)))
    .setTimeout(300)
    .build();
  tx.sign(fromKp);
  const body = new URLSearchParams({ tx: tx.toXDR() });
  const r = await fetchRetry(`${HORIZON}/transactions`, { method: 'POST', body });
  const res = await r.json();
  if (!r.ok) throw new Error(`Horizon submit ${r.status}: ${JSON.stringify(res.extras?.result_codes || res)}`);
  return res.hash;
}

async function balance(publicKey) {
  const acc = await loadAccount(publicKey);
  const native = acc.balances.find((b) => b.asset_type === 'native');
  return native ? native.balance : '0';
}

// One full arisan round: 3 members contribute to the pool, pool pays the round winner.
async function runRound() {
  const names = ['Sari', 'Budi', 'Rina'];
  const members = names.map((name) => ({ name, kp: Keypair.random() }));
  const pool = Keypair.random();

  // Fund one account via Friendbot, then create the rest on-chain in one tx.
  await fund(pool.publicKey());
  const poolAcc = await loadAccount(pool.publicKey());
  const createTx = new TransactionBuilder(new Account(pool.publicKey(), poolAcc.sequence), {
    fee: '1000', networkPassphrase: Networks.TESTNET,
  });
  for (const m of members) {
    createTx.addOperation(Operation.createAccount({ destination: m.kp.publicKey(), startingBalance: '100' }));
  }
  const built = createTx.addMemo(Memo.text('arisan:create-members')).setTimeout(300).build();
  built.sign(pool);
  const cr = await fetchRetry(`${HORIZON}/transactions`, {
    method: 'POST', body: new URLSearchParams({ tx: built.toXDR() }),
  });
  if (!cr.ok) throw new Error(`Create members failed: ${cr.status} ${JSON.stringify((await cr.json()).extras?.result_codes || {})}`);

  const contribution = '10';
  const contributions = [];
  for (const m of members) {
    const hash = await pay(m.kp, pool.publicKey(), contribution, `arisan:${m.name}:round1`);
    contributions.push({ member: m.name, amount: contribution, hash });
  }

  const winner = members[0];
  const payoutHash = await pay(pool, winner.kp.publicKey(), '30', `arisan:payout:${winner.name}:round1`);

  return {
    network: 'Stellar testnet',
    pool: pool.publicKey(),
    members: await (async () => { const out = [];
      for (const m of members) out.push({ name: m.name, publicKey: m.kp.publicKey(), balanceXLM: await balance(m.kp.publicKey()) });
      return out; })(),
    contributions,
    payout: { winner: winner.name, amount: '30', hash: payoutHash },
    explorer: (h) => `https://stellar.expert/explorer/testnet/tx/${h}`,
  };
}

const page = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>ArisanStellar — rotating savings on Stellar</title>
<style>body{font-family:system-ui;margin:0;background:#0b1020;color:#eef}main{max-width:720px;margin:auto;padding:24px}
button{background:#7c5cff;color:#fff;border:0;padding:14px 22px;border-radius:12px;font-size:17px}
.card{background:#151b33;border-radius:16px;padding:18px;margin:14px 0;word-break:break-all}
a{color:#9fd8ff}</style></head><body><main>
<h1>🪙 ArisanStellar</h1>
<p>Arisan (rotating savings) is how millions of Indonesians save together — but the treasurer
holds the cash and records live in a notebook. ArisanStellar puts the pool on Stellar:
every contribution and payout is a public, verifiable transaction.</p>
<p><b>Demo (testnet):</b> 3 members each contribute 10 XLM to the pool, then the pool pays
30 XLM to this round's winner. Throwaway Friendbot accounts, no real funds.</p>
<button id="run">Run one arisan round</button>
<div id="out"></div>
<script>
document.getElementById('run').onclick = async (e) => {
  e.target.disabled = true; e.target.textContent = 'Running on testnet…';
  const out = document.getElementById('out');
  try {
    const r = await fetch('/api/round', {method:'POST'}); const d = await r.json();
    if (!r.ok) throw new Error(d.error || r.status);
    const link = h => '<a target="_blank" href="https://stellar.expert/explorer/testnet/tx/'+h+'">'+h.slice(0,16)+'…</a>';
    out.innerHTML = '<div class="card"><b>Pool:</b> '+d.pool+'</div>' +
      d.contributions.map(c=>'<div class="card">💸 '+c.member+' contributed '+c.amount+' XLM<br>'+link(c.hash)+'</div>').join('') +
      '<div class="card">🏆 Payout: '+d.payout.amount+' XLM to '+d.payout.winner+'<br>'+link(d.payout.hash)+'</div>' +
      d.members.map(m=>'<div class="card">'+m.name+': '+m.balanceXLM+' XLM<br>'+m.publicKey+'</div>').join('');
  } catch (err) { out.innerHTML = '<div class="card">Error: '+err.message+'</div>'; }
  e.target.disabled = false; e.target.textContent = 'Run one arisan round';
};
</script></main></body></html>`;

http.createServer(async (req, res) => {
  if (req.method === 'POST' && req.url === '/api/round') {
    try {
      const result = await runRound();
      const { explorer, ...json } = result;
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(json));
    } catch (e) {
      res.writeHead(500, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: String(e.cause?.message || e.message || e) }));
    }
    return;
  }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  res.end(page);
}).listen(PORT, () => console.log(`ArisanStellar demo: http://localhost:${PORT}`));
