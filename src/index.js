/**
 * src/index.js
 *
 * Minimal Express API showing wallet creation, balance, trustline, payment,
 * and a simple anchor deposit/withdraw implementation for SRT.
 *
 * Use Postman to call endpoints. See README.md for examples.
 */

require('dotenv').config();
const express = require('express');
const bodyParser = require('body-parser');
const { StellarSdk, server, networkPassphrase, fetch } = require('./helpers/stellar');
const { pool, checkDbConnectionAndMigrate } = require('../scripts/db');

const app = express();
app.use(bodyParser.json());

const PORT = process.env.PORT || 3000;

// Environment variables for SRT anchor (set after running npm run setup-srt)
const SRT_ISSUER_SECRET = process.env.SRT_ISSUER_SECRET || '';
const SRT_ISSUER_PUBLIC = process.env.SRT_ISSUER_PUBLIC || '';
const SRT_ANCHOR_RECEIVING = process.env.SRT_ANCHOR_RECEIVING || '';
const AUTO_ADD_SRT_TRUSTLINE = (process.env.AUTO_ADD_SRT_TRUSTLINE || 'false') === 'true';

// A tiny in-memory cache (for quick debugging). DB is source-of-truth.
const userWallets = {};

/* ---------------------------------------------
   Helper to build Asset for SRT (if configured)
   --------------------------------------------- */
function getSRTAsset() {
  if (!SRT_ISSUER_PUBLIC) return null;
  return new StellarSdk.Asset('SRT', SRT_ISSUER_PUBLIC);
}

/* ---------------------------------------------
   Endpoint: Create wallet
   - Generates keypair
   - Funds using Friendbot (Testnet)
   - Persists to DB
   - Optionally adds a trustline to SRT if AUTO_ADD_SRT_TRUSTLINE=true and SRT issuer is present
   --------------------------------------------- */
app.post('/api/wallet/create', async (req, res) => {
  try {
    const pair = StellarSdk.Keypair.random();
    const publicKey = pair.publicKey();
    const secretKey = pair.secret();

    // Fund with Friendbot on Testnet
    if ((process.env.STELLAR_NETWORK || 'TESTNET') === 'TESTNET') {
      const fbUrl = `https://friendbot.stellar.org?addr=${encodeURIComponent(publicKey)}`;
      const r = await fetch(fbUrl);
      if (!r.ok) throw new Error('Friendbot funding failed');
    }

    // Save to DB
    const [result] = await pool.query('INSERT INTO wallets (publicKey, secretKey) VALUES (?, ?)', [publicKey, secretKey]);

    // Optionally auto-add SRT trustline to allow immediate SRT deposits
    if (AUTO_ADD_SRT_TRUSTLINE && SRT_ISSUER_PUBLIC) {
      try {
        const userKeypair = StellarSdk.Keypair.fromSecret(secretKey);
        const account = await server.loadAccount(userKeypair.publicKey());
        const srt = getSRTAsset();
        const trustTx = new StellarSdk.TransactionBuilder(account, {
          fee: StellarSdk.BASE_FEE,
          networkPassphrase,
        })
          .addOperation(StellarSdk.Operation.changeTrust({ asset: srt }))
          .setTimeout(30)
          .build();
        trustTx.sign(userKeypair);
        await server.submitTransaction(trustTx);
      } catch (e) {
        console.warn('Auto trustline failed:', e.toString());
      }
    }

    // In-memory cache
    userWallets[publicKey] = { secretKey };

    res.status(201).json({ message: 'Wallet created', publicKey });
  } catch (err) {
    console.error('Create wallet error:', err);
    res.status(500).json({ error: 'Failed to create wallet' });
  }
});

/* ---------------------------------------------
   Endpoint: Check balances (lists native + non-native assets)
   --------------------------------------------- */
app.get('/api/wallet/:publicKey/balance', async (req, res) => {
  const { publicKey } = req.params;
  try {
    const account = await server.loadAccount(publicKey);
    const balances = account.balances.map(b => ({
      asset: b.asset_type === 'native' ? 'XLM' : `${b.asset_code}:${b.asset_issuer}`,
      balance: b.balance,
    }));
    res.json({ publicKey: account.accountId(), balances });
  } catch (err) {
    console.error('Balance error:', err);
    res.status(500).json({ error: 'Failed to load balance' });
  }
});

/* ---------------------------------------------
   Endpoint: Add trustline (generic)
   - POST { publicKey, assetCode, issuerPublicKey, limit }
   --------------------------------------------- */
app.post('/api/wallet/trustline', async (req, res) => {
  const { publicKey, assetCode, issuerPublicKey, limit } = req.body;
  if (!publicKey || !assetCode || !issuerPublicKey) return res.status(400).json({ error: 'Missing params' });

  try {
    // fetch secret from db
    const [rows] = await pool.query('SELECT secretKey FROM wallets WHERE publicKey = ?', [publicKey]);
    if (rows.length === 0) return res.status(404).json({ error: 'Wallet not found' });
    const secret = rows[0].secretKey;
    const kp = StellarSdk.Keypair.fromSecret(secret);
    const account = await server.loadAccount(kp.publicKey());

    const asset = new StellarSdk.Asset(assetCode, issuerPublicKey);
    const tx = new StellarSdk.TransactionBuilder(account, {
      fee: StellarSdk.BASE_FEE,
      networkPassphrase,
    })
      .addOperation(StellarSdk.Operation.changeTrust({ asset, limit: limit ? limit.toString() : undefined }))
      .setTimeout(30)
      .build();

    tx.sign(kp);
    const result = await server.submitTransaction(tx);
    res.json({ message: 'Trustline added', txHash: result.hash });
  } catch (err) {
    console.error('Trustline error:', err);
    res.status(500).json({ error: 'Failed to add trustline' });
  }
});

/* ---------------------------------------------
   Endpoint: Send payment (XLM or asset)
   - POST { sourcePublicKey, destinationPublicKey, amount, assetCode?, assetIssuer? }
   --------------------------------------------- */
app.post('/api/transaction/send-payment', async (req, res) => {
  const { sourcePublicKey, destinationPublicKey, amount, assetCode, assetIssuer } = req.body;
  if (!sourcePublicKey || !destinationPublicKey || !amount) return res.status(400).json({ error: 'Missing params' });

  try {
    const [rows] = await pool.query('SELECT secretKey FROM wallets WHERE publicKey = ?', [sourcePublicKey]);
    if (rows.length === 0) return res.status(404).json({ error: 'Source wallet not found' });
    const secret = rows[0].secretKey;
    const kp = StellarSdk.Keypair.fromSecret(secret);
    const account = await server.loadAccount(kp.publicKey());

    const asset = assetCode && assetIssuer ? new StellarSdk.Asset(assetCode, assetIssuer) : StellarSdk.Asset.native();

    const tx = new StellarSdk.TransactionBuilder(account, { fee: StellarSdk.BASE_FEE, networkPassphrase })
      .addOperation(StellarSdk.Operation.payment({ destination: destinationPublicKey, asset, amount: amount.toString() }))
      .setTimeout(30)
      .build();

    tx.sign(kp);
    const result = await server.submitTransaction(tx);

    res.json({ message: 'Payment sent', txHash: result.hash });
  } catch (err) {
    console.error('Send payment error:', err);
    res.status(500).json({ error: 'Failed to send payment' });
  }
});

/* ---------------------------------------------
   Anchor: Deposit (issuer issues SRT to a user)
   - POST { destinationPublicKey, amount }
   - Requires SRT_ISSUER_SECRET in env (issuer account)
   --------------------------------------------- */
app.post('/api/anchor/deposit', async (req, res) => {
  const { destinationPublicKey, amount } = req.body;
  if (!destinationPublicKey || !amount) return res.status(400).json({ error: 'Missing params' });
  if (!SRT_ISSUER_SECRET || !SRT_ISSUER_PUBLIC) return res.status(500).json({ error: 'SRT issuer not configured in .env' });

  try {
    // Build payment from issuer -> user in SRT
    const issuerKP = StellarSdk.Keypair.fromSecret(SRT_ISSUER_SECRET);
    const issuerAccount = await server.loadAccount(issuerKP.publicKey());
    const srt = getSRTAsset();
    const tx = new StellarSdk.TransactionBuilder(issuerAccount, { fee: StellarSdk.BASE_FEE, networkPassphrase })
      .addOperation(StellarSdk.Operation.payment({ destination: destinationPublicKey, asset: srt, amount: amount.toString() }))
      .setTimeout(30)
      .build();

    tx.sign(issuerKP);
    const result = await server.submitTransaction(tx);
    res.json({ message: 'Deposit (issue) successful', txHash: result.hash });
  } catch (err) {
    console.error('Deposit error:', err);
    res.status(500).json({ error: 'Deposit failed' });
  }
});

/* ---------------------------------------------
   Anchor: Withdraw (user sends SRT to anchor receiving address)
   - POST { sourcePublicKey, amount }
   - Uses the user's secret stored in DB to sign the transfer to SRT_ANCHOR_RECEIVING
   --------------------------------------------- */
app.post('/api/anchor/withdraw', async (req, res) => {
  const { sourcePublicKey, amount } = req.body;
  if (!sourcePublicKey || !amount) return res.status(400).json({ error: 'Missing params' });
  if (!SRT_ANCHOR_RECEIVING) return res.status(500).json({ error: 'SRT_ANCHOR_RECEIVING not configured in .env' });

  try {
    const [rows] = await pool.query('SELECT secretKey FROM wallets WHERE publicKey = ?', [sourcePublicKey]);
    if (rows.length === 0) return res.status(404).json({ error: 'Wallet not found' });
    const secret = rows[0].secretKey;
    const kp = StellarSdk.Keypair.fromSecret(secret);
    const account = await server.loadAccount(kp.publicKey());
    const srt = getSRTAsset();

    const tx = new StellarSdk.TransactionBuilder(account, { fee: StellarSdk.BASE_FEE, networkPassphrase })
      .addOperation(StellarSdk.Operation.payment({ destination: SRT_ANCHOR_RECEIVING, asset: srt, amount: amount.toString() }))
      .setTimeout(30)
      .build();

    tx.sign(kp);
    const result = await server.submitTransaction(tx);

    // In a real anchor you'd now trigger an off-chain payout. For MVP we just confirm the token transfer.
    res.json({ message: 'Withdraw (send to anchor) successful', txHash: result.hash });
  } catch (err) {
    console.error('Withdraw error:', err);
    res.status(500).json({ error: 'Withdraw failed' });
  }
});

/* ---------------------------------------------
   Start server after DB ready
   --------------------------------------------- */
checkDbConnectionAndMigrate().then(() => {
  app.listen(PORT, () => console.log(`Server listening on http://localhost:${PORT}`));
});
