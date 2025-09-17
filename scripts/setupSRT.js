/**
 * scripts/setupSRT.js
 *
 * Creates two testnet accounts (issuer + receiving) and funds them via Friendbot.
 * Prints the public/secret pairs so you can copy them into your .env file.
 *
 * Run: `npm run setup-srt`
 */

const fs = require('fs');
const path = require('path');
const StellarSdk = require('stellar-sdk');
const { fetch } = require('undici');

const server = new StellarSdk.Horizon.Server('https://horizon-testnet.stellar.org');

async function fundWithFriendbot(pubKey) {
  const url = `https://friendbot.stellar.org?addr=${encodeURIComponent(pubKey)}`;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`Friendbot failed: ${r.status}`);
  return r.text();
}

async function main() {
  console.log('Creating issuer + receiving accounts for SRT on Testnet...');

  const issuer = StellarSdk.Keypair.random();
  const receiver = StellarSdk.Keypair.random();

  console.log('\nIssuer Public:', issuer.publicKey());
  console.log('Issuer Secret:', issuer.secret());
  console.log('\nReceiver Public:', receiver.publicKey());
  console.log('Receiver Secret:', receiver.secret());

  console.log('\nFunding both accounts with Friendbot (Testnet)...');
  await fundWithFriendbot(issuer.publicKey());
  await fundWithFriendbot(receiver.publicKey());
  console.log('Funded successfully!\n');

  console.log('COPY these values into your .env file:');
  console.log('\nSRT_ISSUER_SECRET=' + issuer.secret());
  console.log('SRT_ISSUER_PUBLIC=' + issuer.publicKey());
  console.log('SRT_ANCHOR_RECEIVING=' + receiver.publicKey());
  console.log('\n(Optional) Keep the receiver secret safe if you plan to use it:');
  console.log('SRT_ANCHOR_RECEIVING_SECRET=' + receiver.secret());

  console.log('\nNow: copy values into .env, then `npm start` to run the server.');
}

main().catch(err => {
  console.error('Error in setupSRT:', err);
  process.exit(1);
});
