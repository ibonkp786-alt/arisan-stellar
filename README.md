# ArisanStellar 🪙

**Arisan (rotating savings) escrow on Stellar — every contribution and payout is a public, verifiable transaction.**

Arisan is how millions of Indonesians save together: a group contributes a fixed amount every round, and one member takes the whole pot, rotating until everyone has won. Today the treasurer holds the cash and the records live in a notebook or a WhatsApp chat — disputes and "treasurer disappeared" stories are common.

ArisanStellar puts the pool on Stellar. Contributions go to a pool account with a memo naming the member and round; the payout to the round winner is a single verifiable transaction. Anyone in the group can audit the full history from a phone, no trust in the treasurer's notebook needed.

## Who it's for

- Arisan groups (RT/RW neighborhoods, offices, families, online communities) in Indonesia and ROSCA groups worldwide.
- Community treasurers who want transparent records.
- Eventually: stablecoin (USDC) pools so the pot value doesn't swing with XLM.

## How to run

```bash
npm install
npm start
# open http://localhost:4173
```

One command after install. No environment variables, no secrets, no wallet needed.
(Behind a proxy? Run with `STELLAR_USE_PROXY=1` and `HTTPS_PROXY` set.)

## Demo

Click **"Run one arisan round"**. The demo, on **Stellar testnet only**:

1. Creates a pool account (funded by Friendbot) and 3 member accounts on-chain.
2. Each member (Sari, Budi, Rina) contributes **10 XLM** to the pool, memo `arisan:<name>:round1`.
3. The pool pays **30 XLM** to the round winner, memo `arisan:payout:<name>:round1`.
4. Shows every transaction hash linked to Stellar Expert (testnet) and final balances.

All keys are throwaway testnet keypairs generated per run and never stored. No mainnet, no real funds, users are never asked for a seed phrase or private key.

A recorded demo round with real testnet hashes is in [`demo-round.json`](./demo-round.json).

## What's real / what's next

Real today: full contribution → pool → payout flow on testnet, memo-tagged, explorer-verifiable, mobile-friendly UI.

Next steps (honest roadmap):
- Persistent groups with member invites and round scheduling.
- USDC pools (trustlines) so pots are stable in rupiah terms.
- Wallet connect (Freighter/Varial) so members sign their own contributions.
- Soroban contract escrow with automatic payout when all members have contributed, plus late-member rules.

## Tech

Node.js, `@stellar/stellar-sdk`, Horizon testnet REST, Friendbot. MIT license.
