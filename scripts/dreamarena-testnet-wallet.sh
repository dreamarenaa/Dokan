#!/usr/bin/env bash
# Dream Arena Testnet-only wallet utility.
# Never use a production seed phrase or mainnet endpoint with this tool.
set -Eeuo pipefail
umask 077

[[ "${TON_NETWORK:-testnet}" == "testnet" ]] || {
  echo "Refusing: TON_NETWORK must be testnet." >&2; exit 2;
}
command -v node >/dev/null || { echo "Node.js is required." >&2; exit 2; }
ROOT="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
export DA_WALLET_DIR="${DA_WALLET_DIR:-$HOME/.config/dreamarena-testnet}"
export TESTNET_TONCENTER_API_KEY="${TESTNET_TONCENTER_API_KEY:-}"

node --input-type=module - "$ROOT" <<'NODE'
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { mkdir, open, readFile, stat, chmod } from 'node:fs/promises';
import { randomBytes, scryptSync, createCipheriv, createDecipheriv } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mnemonicNew, mnemonicToPrivateKey } from '@ton/crypto';
import { WalletContractV4, TonClient } from '@ton/ton';
import { Address, toNano, fromNano } from '@ton/core';

const rl = createInterface({ input: stdin, output: stdout });
const ask = (q) => rl.question(q);
const dir = process.env.DA_WALLET_DIR;
const file = dir + '/wallet.enc';
const endpoint = 'https://testnet.toncenter.com/api/v2/';
const client = new TonClient({ endpoint, apiKey: process.env.TESTNET_TONCENTER_API_KEY || undefined });

function readSecret(label) {
  return execFileSync('bash', ['-c',
    'IFS= read -r -s -p "$1" value </dev/tty; printf "\\n" >&2; printf "%s" "$value"',
    'read-secret', label
  ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
}
function deriveKey(passphrase, salt) {
  if (passphrase.length < 12) throw new Error('Use an encryption passphrase of at least 12 characters.');
  return scryptSync(passphrase, salt, 32);
}
async function loadMnemonic() {
  const saved = JSON.parse(await readFile(file, 'utf8'));
  if (saved.version !== 1 || saved.kdf !== 'scrypt' || saved.cipher !== 'aes-256-gcm') {
    throw new Error('Unsupported wallet file format.');
  }
  const passphrase = readSecret('Wallet encryption passphrase: ');
  const decipher = createDecipheriv('aes-256-gcm',
    deriveKey(passphrase, Buffer.from(saved.salt, 'base64')),
    Buffer.from(saved.iv, 'base64'));
  decipher.setAuthTag(Buffer.from(saved.tag, 'base64'));
  return Buffer.concat([
    decipher.update(Buffer.from(saved.ciphertext, 'base64')),
    decipher.final()
  ]).toString('utf8');
}
async function getWallet() {
  const phrase = await loadMnemonic();
  const keyPair = await mnemonicToPrivateKey(phrase.trim().split(/\\s+/));
  const wallet = WalletContractV4.create({ workchain: 0, publicKey: keyPair.publicKey });
  return { phrase, keyPair, wallet };
}
async function assertTestnet() {
  // Endpoint is hard-coded to TON Center Testnet; no user-supplied endpoint is accepted.
  const info = await client.getMasterchainInfo();
  if (!info || !Number.isInteger(info.last?.seqno) || info.last.seqno < 1) {
    throw new Error('Could not verify a live TON Testnet masterchain response.');
  }
  return info;
}
async function exists() {
  try { await stat(file); return true; }
  catch (e) { if (e.code === 'ENOENT') return false; throw e; }
}
async function createWallet() {
  if (await exists()) throw new Error(`Wallet already exists at ${file}; refusing to overwrite.`);
  const phrase = (await mnemonicNew(24)).join(' ');
  const p1 = readSecret('Create wallet encryption passphrase (12+ characters): ');
  const p2 = readSecret('Confirm encryption passphrase: ');
  if (p1 !== p2) throw new Error('Passphrases do not match.');
  const salt = randomBytes(16), iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', deriveKey(p1, salt), iv);
  const ciphertext = Buffer.concat([cipher.update(phrase, 'utf8'), cipher.final()]);
  await mkdir(dir, { recursive: true, mode: 0o700 });
  await chmod(dir, 0o700);
  const handle = await open(file, 'wx', 0o600);
  try {
    await handle.writeFile(JSON.stringify({
      version: 1, kdf: 'scrypt', cipher: 'aes-256-gcm',
      salt: salt.toString('base64'), iv: iv.toString('base64'),
      tag: cipher.getAuthTag().toString('base64'),
      ciphertext: ciphertext.toString('base64')
    }) + '\\n');
    await handle.sync();
  } finally { await handle.close(); }
  const keyPair = await mnemonicToPrivateKey(phrase.split(' '));
  const wallet = WalletContractV4.create({ workchain: 0, publicKey: keyPair.publicKey });
  keyPair.secretKey.fill(0);
  console.log('Wallet encrypted and saved:', file);
  console.log('TESTNET address:', wallet.address.toString({ testOnly: true, bounceable: true }));
  console.log('IMPORTANT: recovery phrase is not printed automatically.');
  console.log('Use menu option 7 to reveal it once and store it offline, never in chat or GitHub.');
}
async function showRecoveryPhrase() {
  if (await ask('This reveals the recovery phrase on screen. Type SHOW OFFLINE to continue: ') !== 'SHOW OFFLINE') {
    console.log('Cancelled.'); return;
  }
  const phrase = await loadMnemonic();
  console.log('RECOVERY PHRASE — write it down offline; do not screenshot or share it:\\n' + phrase);
}
async function transfer() {
  const raw = (await ask('Destination friendly TESTNET address (kQ... or 0Q...): ')).trim();
  if (!/^(kQ|0Q)[A-Za-z0-9_-]{46,}$/.test(raw)) {
    throw new Error('Destination must be a friendly Testnet-form address. Raw/mainnet-form addresses are refused.');
  }
  const destination = Address.parse(raw);
  const amountText = (await ask('Amount in test TON: ')).trim();
  if (!/^(0|[1-9]\\d*)(\\.\\d{1,9})?$/.test(amountText) || Number(amountText) <= 0) {
    throw new Error('Invalid amount; use a positive decimal with up to 9 places.');
  }
  const amount = toNano(amountText);
  await assertTestnet();
  const { keyPair, wallet } = await getWallet();
  try {
    const opened = client.open(wallet);
    const seqno = await opened.getSeqno();
    console.log('Network: TON Testnet | seqno:', seqno);
    console.log('From:', wallet.address.toString({ testOnly: true }));
    console.log('To:', destination.toString({ testOnly: true }));
    console.log('Amount:', amountText, 'test TON (network fee is additional).');
    if (await ask('Type SEND TESTNET to sign and broadcast: ') !== 'SEND TESTNET') {
      console.log('Cancelled.'); return;
    }
    await opened.sendTransfer({
      seqno, secretKey: keyPair.secretKey, sendMode: 3,
      messages: [{ to: destination, value: amount }]
    });
    console.log('Message submitted. This is NOT confirmation of delivery.');
    console.log('Check the transaction and destination balance independently before treating it as complete.');
  } finally { keyPair.secretKey.fill(0); }
}

try {
  while (true) {
    console.log('\\nDream Arena — Testnet Wallet (TON Testnet only)');
    console.log('1 Create wallet | 2 Show address | 3 Balance/status');
    console.log('4 Faucet guidance | 5 Transfer test TON | 6 Check Testnet RPC');
    console.log('7 Reveal recovery phrase | 0 Exit');
    const choice = (await ask('Select: ')).trim();
    if (choice === '0') break;
    try {
      if (choice === '1') await createWallet();
      else if (choice === '2' || choice === '3') {
        await assertTestnet();
        const { keyPair, wallet } = await getWallet();
        try {
          console.log('Address:', wallet.address.toString({ testOnly: true, bounceable: true }));
          if (choice === '3') {
            const state = await client.getContractState(wallet.address);
            console.log('Contract state:', state.state);
            console.log('Balance:', fromNano(state.balance), 'test TON');
          }
        } finally { keyPair.secretKey.fill(0); }
      } else if (choice === '4') {
        console.log('Use the official TON documentation Testnet faucet instructions: https://docs.ton.org/');
        console.log('Faucet availability/limits can change. Verify the Testnet network before requesting coins.');
      } else if (choice === '5') await transfer();
      else if (choice === '6') {
        const info = await assertTestnet();
        console.log('TON Center Testnet reachable. Latest masterchain seqno:', info.last.seqno);
      } else if (choice === '7') await showRecoveryPhrase();
      else console.log('Unknown option.');
    } catch (error) { console.error('Operation failed:', error.message); }
  }
} finally { rl.close(); }
NODE
