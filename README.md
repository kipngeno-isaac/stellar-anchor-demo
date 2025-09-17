# Stellar MVP Anchor Demo — Ready-to-run repository

This document contains a complete minimal repo layout for a simple Express-based Stellar MVP that demonstrates:

- Wallet creation (Testnet, funded via Friendbot)
- Adding a trustline (SRT)
- Checking balances (XLM + non-native assets)
- Sending payments (XLM and assets)
- A minimal anchor simulation with simple `deposit` (issuer issues SRT) and `withdraw` (user sends SRT back to anchor)

Everything is set up to be tested with Postman. Each file includes comments explaining what it does and why.

---

## Project file layout (what you'll find below)

```
stellar-mvp-anchor-demo/
├─ package.json
├─ .env.example
├─ README.md
├─ scripts/
│  └─ setupSRT.js        # generates issuer + receiving accounts and funds them via Friendbot (testnet)
├─ src/
│  ├─ index.js           # main Express app — all endpoints + wiring
│  ├─ db.js              # tiny sqlite-backed "pool.query" compatible wrapper for persistence
│  └─ helpers/
│     └─ stellar.js      # stellar server, helper constants, small helpers
└─ data/
   └─ (created automatically) db.sqlite
```

---

> Why `better-sqlite3` and not MySQL?

For this demo we prefer an embedded DB so you can run everything locally without installing a DB server. The `db.js` file exposes a tiny `pool.query(sql, params)`-like API (similar to `mysql2`) so swapping to MySQL later is straightforward.

---

## .env.example

```
# Copy to .env and fill in values after running `npm run setup-srt` (this script prints values)
PORT=3000
STELLAR_NETWORK=TESTNET
# Will be printed by `scripts/setupSRT.js` — set these to the printed values
SRT_ISSUER_SECRET=
SRT_ISSUER_PUBLIC=
SRT_ANCHOR_RECEIVING=

# Optional: if you want the server to auto-add SRT trustlines when creating wallets
AUTO_ADD_SRT_TRUSTLINE=true
```

---

> Explanation: This script uses Friendbot (Testnet) to create and fund two accounts: the *issuer* (which will issue SRT payments) and the *receiver* (anchor's receiving/cashout address). It prints the keys for you to paste into your `.env`.

---

> Note: This keeps the `pool.query(...)` convenience used in the earlier snippets. Switching to MySQL later is straightforward — replace `db.js` and preserve the `pool.query` interface.

---

## README.md (how to run & test quickly)

```markdown
# Stellar MVP Anchor Demo

This repo is a minimal Express app that demonstrates an anchor-like flow on Stellar Testnet using the SRT asset.

## Requirements
- Node.js 16+ (18+ recommended)
- npm

## Setup
1. Install dependencies

```bash
npm install
```

2. Copy .env.example -> .env and (option A or B below)

```bash
cp .env.example .env
```

### Option A: Quick - run the helper that creates & funds issuer/receiver

```bash
npm run setup-srt
```

This prints the issuer + receiver keys. Copy these values into your `.env`:
```
SRT_ISSUER_SECRET=... (paste issuer secret)
SRT_ISSUER_PUBLIC=... (paste issuer public)
SRT_ANCHOR_RECEIVING=... (paste receiver public)
```

Set `AUTO_ADD_SRT_TRUSTLINE=true` in .env if you want each newly created wallet to automatically have a trustline created for SRT.

### Option B: Use existing SRT issuer (manual)
If you already have an issuer/anchor you want to use, set the env vars accordingly.

3. Start the server

```bash
npm start
```

## Endpoints (use Postman)

### Create wallet (funded via Friendbot)
POST /api/wallet/create

Response: `{ publicKey: 'G...' }`

### Get balances
GET /api/wallet/:publicKey/balance

### Add trustline (generic)
POST /api/wallet/trustline
Body: `{ publicKey, assetCode, issuerPublicKey, limit? }`

Example for SRT:

```json
{
  "publicKey": "GUSER...",
  "assetCode": "SRT",
  "issuerPublicKey": "<SRT_ISSUER_PUBLIC>"
}
```

### Send payment (XLM or asset)
POST /api/transaction/send-payment
Body: `{ sourcePublicKey, destinationPublicKey, amount, assetCode?, assetIssuer? }`

- If `assetCode`/`assetIssuer` omitted, XLM is used.

### Anchor deposit (issuer issues SRT to user)
POST /api/anchor/deposit
Body: `{ destinationPublicKey, amount }`

Requires `SRT_ISSUER_SECRET` in your .env.

### Anchor withdraw (user sends SRT to anchor receiving address)
POST /api/anchor/withdraw
Body: `{ sourcePublicKey, amount }`

Requires `SRT_ANCHOR_RECEIVING` in your .env.

## Quick test flow (Postman)
1. POST `/api/wallet/create` → get `publicKey`
2. If not AUTO_ADD_SRT_TRUSTLINE, call `/api/wallet/trustline` to add SRT trustline
3. POST `/api/anchor/deposit` with destinationPublicKey (issue SRT to user)
4. GET `/api/wallet/:publicKey/balance` to confirm SRT balance
5. POST `/api/anchor/withdraw` (user sends SRT back to anchor)

---

## Notes & next steps
- This demo intentionally stores secrets in sqlite for simplicity. **Do not** do this in production — use an HSM / KMS and never send secret keys to client.
- Later improvements: SEP-24 interactive flows, SEP-6 integration, proper authentication, rate-limiting, DB migration tooling.

```

---

# Done

The complete repo content with comments is now in this canvas document. You can copy the files into a folder named `stellar-mvp-anchor-demo`, run `npm install`, then follow the README.

If you'd like, I can:
- Export this as a zip file for you to download, or
- Paste individual file contents into the chat (if you prefer a specific file now), or
- Walk you through a Postman session step-by-step (one request at a time).

Which would you like next?
