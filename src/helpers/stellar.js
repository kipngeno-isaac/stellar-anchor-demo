/**
 * src/helpers/stellar.js
 *
 * Central Stellar helpers and configuration used by the Express app.
 */

const StellarSdk = require('stellar-sdk');
const { fetch } = require('undici');

const STELLAR_NETWORK = process.env.STELLAR_NETWORK || 'TESTNET';
const HORIZON_URL = STELLAR_NETWORK === 'TESTNET'
  ? 'https://horizon-testnet.stellar.org'
  : 'https://horizon.stellar.org';

const SERVER = new StellarSdk.Horizon.Server(HORIZON_URL);
const NETWORK_PASSPHRASE = STELLAR_NETWORK === 'TESTNET' ? StellarSdk.Networks.TESTNET : StellarSdk.Networks.PUBLIC;

module.exports = {
  StellarSdk,
  server: SERVER,
  networkPassphrase: NETWORK_PASSPHRASE,
  fetch,
};
