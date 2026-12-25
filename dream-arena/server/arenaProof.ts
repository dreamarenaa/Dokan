import { createHash } from 'node:crypto';
import { Address, Cell, contractAddress, loadStateInit } from '@ton/core';
import { signVerify } from '@ton/crypto';

export interface ArenaProof {
  timestamp: number;
  domain: { lengthBytes: number; value: string };
  payload: string;
  signature: string;
}

const sha256 = (b: Buffer) => createHash('sha256').update(b).digest();
export function proofDigest(address: Address, proof: ArenaProof): Buffer {
  const domain = Buffer.from(proof.domain.value, 'utf8');
  const wc = Buffer.alloc(4);
  wc.writeInt32BE(address.workChain);
  const length = Buffer.alloc(4);
  length.writeUInt32LE(domain.length);
  const timestamp = Buffer.alloc(8);
  timestamp.writeBigUInt64LE(BigInt(proof.timestamp));
  const message = Buffer.concat([
    Buffer.from('ton-proof-item-v2/'), wc, address.hash, length, domain,
    timestamp, Buffer.from(proof.payload, 'utf8')
  ]);
  return sha256(Buffer.concat([Buffer.from([0xff, 0xff]), Buffer.from('ton-connect'), sha256(message)]));
}

// Only known wallet code is accepted. A client-supplied public key is never trusted.
export function verifyArenaProof(input: {
  address: string; stateInit: string; proof: ArenaProof;
  domain: string; expectedPayload: string; nowSeconds?: number;
}): string | null {
  try {
    const { proof } = input;
    const now = input.nowSeconds ?? Math.floor(Date.now() / 1000);
    if (!proof || !proof.domain || proof.domain.value !== input.domain ||
      proof.domain.lengthBytes !== Buffer.byteLength(input.domain, 'utf8') ||
      proof.payload !== input.expectedPayload || !Number.isSafeInteger(proof.timestamp) ||
      proof.timestamp < now - 300 || proof.timestamp > now + 30 ||
      typeof input.stateInit !== 'string' || input.stateInit.length > 20000 ||
      typeof proof.signature !== 'string' || proof.signature.length > 100) return null;
    const address = Address.parse(input.address);
    if (address.workChain !== 0) return null;
    const cell = Cell.fromBase64(input.stateInit);
    const init = loadStateInit(cell.beginParse());
    if (!init.code || !init.data || !contractAddress(address.workChain, init).equals(address)) return null;
    const codeHash = init.code.hash().toString('hex');
    // Standard V3R2, V4R2 and V5R1 wallet code hashes.
    if (![
      '84dafa449f98a6987789ba232358072bc0f76dc4524002a5d0918b9a75d2d599',
      'feb5ff6820e2ff0d9483e7e0d62c817d846789fb4ae580c878866d959dabd5c0',
      '20834b7b72b112147e1b2fb457b84e74d1a30f04f737d4f62a668e9552d2b72f'
    ].includes(codeHash)) return null;
    const data = init.data.beginParse();
    if (codeHash === '20834b7b72b112147e1b2fb457b84e74d1a30f04f737d4f62a668e9552d2b72f') {
      if (!data.loadBit()) return null;
      data.skip(32 + 32);
    } else data.skip(32 + 32);
    const publicKey = data.loadBuffer(32);
    const signature = Buffer.from(proof.signature, 'base64');
    if (signature.length !== 64 || !signVerify(proofDigest(address, proof), signature, publicKey)) return null;
    return address.toRawString();
  } catch { return null; }
}
