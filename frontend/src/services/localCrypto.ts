/**
 * Browser-native Web Crypto API cryptographic engine (NIST P-256 / SECP256R1,
 * ECDSA-SHA256 with ASN.1 DER encoding, SHA-256, PBKDF2-HMAC-SHA256 + AES-256-GCM).
 *
 * Mirrors the exact wire formats, canonical JSON serialization, and cryptographic
 * verification semantics of `backend/app/core/*` so the app runs 100% client-side
 * on static hosts such as GitHub Pages with real cryptography.
 */

import type { CurveParameters } from '../types';

export const CURVE_NAME = 'SECP256R1';
export const CURVE_STANDARD_LABEL = 'SECP256R1 (NIST P-256 / prime256v1)';
export const PBKDF2_ITERATIONS = 200_000;
export const GENESIS_PREVIOUS_HASH = '0'.repeat(64);

const HEX_64_RE = /^[0-9a-f]{64}$/;
const textEncoder = new TextEncoder();

export const SECP256R1_PARAMS: CurveParameters = {
  name: CURVE_STANDARD_LABEL,
  equation: 'y^2 ≡ x^3 + ax + b (mod p)',
  field_bits: 256,
  p: '0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff',
  a: '0xffffffff00000001000000000000000000000000fffffffffffffffffffffffc',
  b: '0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604b',
  Gx: '0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296',
  Gy: '0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5',
  n: '0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551',
  h: 1,
  security_level_bits: 128,
  equivalent_rsa_bits: 3072,
};

function getSubtle(): SubtleCrypto {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error(
      'Web Crypto API (crypto.subtle) is unavailable. Open the app over HTTPS or localhost.'
    );
  }
  return subtle;
}

export function utf8Encode(text: string): Uint8Array<ArrayBuffer> {
  const encoded = textEncoder.encode(text);
  const copy = new Uint8Array(new ArrayBuffer(encoded.byteLength));
  copy.set(encoded);
  return copy;
}

export function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

export function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
  const clean = hex.trim();
  if (clean.length === 0 || clean.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(clean)) {
    throw new Error('Invalid hexadecimal string.');
  }
  const bytes = new Uint8Array(new ArrayBuffer(clean.length / 2));
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function utcNowIso(): string {
  return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
}

export function randomUuid(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const h = bytesToHex(bytes);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

// ---------------------------------------------------------------------------
// SHA-256 Hashing
// ---------------------------------------------------------------------------

export async function sha256Hex(data: string | Uint8Array): Promise<string> {
  const raw =
    typeof data === 'string'
      ? utf8Encode(data)
      : (() => {
          const copy = new Uint8Array(new ArrayBuffer(data.byteLength));
          copy.set(data);
          return copy;
        })();
  const digest = await getSubtle().digest('SHA-256', raw);
  return bytesToHex(new Uint8Array(digest));
}

// ---------------------------------------------------------------------------
// Canonical Deterministic Serialization
// ---------------------------------------------------------------------------

export function normalizeAmount(amount: number | string): string {
  const num = typeof amount === 'number' ? amount : Number(String(amount).trim());
  if (!Number.isFinite(num)) {
    throw new Error(`Invalid amount value: ${String(amount)}`);
  }
  if (num <= 0) {
    throw new Error('Amount must be greater than zero.');
  }
  // Quantize to max 8 decimal places without scientific notation, strip trailing zeros
  const fixed = num.toFixed(8);
  return fixed.replace(/\.?0+$/, '');
}

function sortKeysDeep(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortKeysDeep);
  }
  if (value !== null && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(obj).sort()) {
      sorted[key] = sortKeysDeep(obj[key]);
    }
    return sorted;
  }
  return value;
}

export function canonicalizeJson(payload: unknown): string {
  return JSON.stringify(sortKeysDeep(payload));
}

export interface TransactionPayload {
  amount: string;
  nonce: number;
  receiver: string;
  sender: string;
  timestamp: string;
}

export function buildTransactionPayload(params: {
  sender: string;
  receiver: string;
  amount: number | string;
  timestamp: string;
  nonce: number;
}): TransactionPayload {
  if (!params.sender || !params.receiver) {
    throw new Error('Sender and receiver must be non-empty.');
  }
  if (!Number.isInteger(params.nonce) || params.nonce < 1) {
    throw new Error('Nonce must be a positive integer.');
  }
  if (!params.timestamp) {
    throw new Error('Timestamp must be non-empty.');
  }
  return {
    amount: normalizeAmount(params.amount),
    nonce: params.nonce,
    receiver: params.receiver,
    sender: params.sender,
    timestamp: params.timestamp,
  };
}

export function canonicalizeTransaction(params: {
  sender: string;
  receiver: string;
  amount: number | string;
  timestamp: string;
  nonce: number;
}): string {
  return canonicalizeJson(buildTransactionPayload(params));
}

export async function computeTransactionHash(params: {
  sender: string;
  receiver: string;
  amount: number | string;
  timestamp: string;
  nonce: number;
}): Promise<{ canonical: string; hash: string }> {
  const canonical = canonicalizeTransaction(params);
  const hash = await sha256Hex(canonical);
  return { canonical, hash };
}

export function deriveTransactionId(transactionHash: string): string {
  return `tx_${transactionHash.slice(0, 16)}`;
}

export interface CanonicalBlockTx {
  transaction_id: string;
  sender: string;
  receiver: string;
  amount: string;
  timestamp: string;
  nonce: number;
  transaction_hash: string;
  signature: string | null;
}

export function buildBlockTransactionEntry(tx: CanonicalBlockTx): Record<string, unknown> {
  return {
    amount: normalizeAmount(tx.amount),
    nonce: Number(tx.nonce),
    receiver: String(tx.receiver),
    sender: String(tx.sender),
    signature: String(tx.signature),
    timestamp: String(tx.timestamp),
    transaction_hash: String(tx.transaction_hash),
    transaction_id: String(tx.transaction_id),
  };
}

export function canonicalizeBlock(params: {
  index: number;
  timestamp: string;
  transactions: CanonicalBlockTx[];
  previous_hash: string;
}): string {
  const canonicalTxs = params.transactions.map(buildBlockTransactionEntry);
  return canonicalizeJson({
    index: Number(params.index),
    previous_hash: String(params.previous_hash),
    timestamp: String(params.timestamp),
    transactions: canonicalTxs,
  });
}

export async function computeBlockHash(params: {
  index: number;
  timestamp: string;
  transactions: CanonicalBlockTx[];
  previous_hash: string;
}): Promise<{ canonical: string; hash: string }> {
  const canonical = canonicalizeBlock(params);
  const hash = await sha256Hex(canonical);
  return { canonical, hash };
}

// ---------------------------------------------------------------------------
// ECC SECP256R1 Key Generation & Encrypted Private Key Vault
// ---------------------------------------------------------------------------

export interface GeneratedKeyPair {
  privateKey: CryptoKey;
  public_key_pem: string;
  public_key_hex: string;
  public_key_compressed_hex: string;
  public_key_x: string;
  public_key_y: string;
  wallet_address: string;
}

function spkiToPem(spkiBytes: Uint8Array): string {
  const b64 = bytesToBase64(spkiBytes);
  const lines = b64.match(/.{1,64}/g) ?? [b64];
  return `-----BEGIN PUBLIC KEY-----\n${lines.join('\n')}\n-----END PUBLIC KEY-----\n`;
}

function pemToSpki(pem: string): Uint8Array<ArrayBuffer> {
  const body = pem
    .replace(/-----BEGIN PUBLIC KEY-----/g, '')
    .replace(/-----END PUBLIC KEY-----/g, '')
    .replace(/\s+/g, '');
  if (!body) {
    throw new Error('Empty PEM public key.');
  }
  return base64ToBytes(body);
}

export async function generateEccKeypair(): Promise<GeneratedKeyPair> {
  const subtle = getSubtle();
  const keyPair = await subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify']
  );

  const [spkiBuf, rawBuf] = await Promise.all([
    subtle.exportKey('spki', keyPair.publicKey),
    subtle.exportKey('raw', keyPair.publicKey),
  ]);

  const spkiBytes = new Uint8Array(spkiBuf);
  const rawBytes = new Uint8Array(rawBuf);
  if (rawBytes.length !== 65 || rawBytes[0] !== 0x04) {
    throw new Error('Unexpected uncompressed P-256 public key format.');
  }

  const xBytes = rawBytes.slice(1, 33);
  const yBytes = rawBytes.slice(33, 65);
  const xHex = bytesToHex(xBytes);
  const yHex = bytesToHex(yBytes);
  const compressedPrefix = (yBytes[31] & 1) === 1 ? '03' : '02';
  const digest = await sha256Hex(rawBytes);

  return {
    privateKey: keyPair.privateKey,
    public_key_pem: spkiToPem(spkiBytes),
    public_key_hex: bytesToHex(rawBytes),
    public_key_compressed_hex: `${compressedPrefix}${xHex}`,
    public_key_x: `0x${xHex}`,
    public_key_y: `0x${yHex}`,
    wallet_address: `ecc1${digest.slice(0, 40)}`,
  };
}

async function deriveAesKey(
  passphrase: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number,
  usage: 'encrypt' | 'decrypt'
): Promise<CryptoKey> {
  const subtle = getSubtle();
  const baseKey = await subtle.importKey(
    'raw',
    utf8Encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    [usage]
  );
}

export async function encryptPrivateKey(
  privateKey: CryptoKey,
  passphrase: string,
  iterations = PBKDF2_ITERATIONS
): Promise<string> {
  if (!passphrase) {
    throw new Error('Passphrase for private key encryption must not be empty.');
  }
  const subtle = getSubtle();
  const pkcs8Buf = await subtle.exportKey('pkcs8', privateKey);
  const salt = new Uint8Array(new ArrayBuffer(16));
  const nonce = new Uint8Array(new ArrayBuffer(12));
  globalThis.crypto.getRandomValues(salt);
  globalThis.crypto.getRandomValues(nonce);

  const aesKey = await deriveAesKey(passphrase, salt, iterations, 'encrypt');
  const ciphertextBuf = await subtle.encrypt(
    {
      name: 'AES-GCM',
      iv: nonce,
      additionalData: utf8Encode(CURVE_NAME),
    },
    aesKey,
    pkcs8Buf
  );

  return canonicalizeJson({
    v: 1,
    curve: CURVE_NAME,
    kdf: 'PBKDF2-HMAC-SHA256',
    iterations,
    cipher: 'AES-256-GCM',
    salt: bytesToBase64(salt),
    nonce: bytesToBase64(nonce),
    ciphertext: bytesToBase64(new Uint8Array(ciphertextBuf)),
  });
}

export async function decryptPrivateKey(
  encryptedBlob: string,
  passphrase: string
): Promise<CryptoKey> {
  let envelope: Record<string, unknown>;
  let salt: Uint8Array<ArrayBuffer>;
  let nonce: Uint8Array<ArrayBuffer>;
  let ciphertext: Uint8Array<ArrayBuffer>;
  let iterations: number;
  let curve: string;

  try {
    envelope = JSON.parse(encryptedBlob) as Record<string, unknown>;
    salt = base64ToBytes(String(envelope.salt));
    nonce = base64ToBytes(String(envelope.nonce));
    ciphertext = base64ToBytes(String(envelope.ciphertext));
    iterations = Number(envelope.iterations);
    curve = String(envelope.curve ?? CURVE_NAME);
    if (!Number.isFinite(iterations) || iterations < 1) {
      throw new Error('Invalid iterations');
    }
  } catch {
    throw new Error('Corrupted encrypted private key envelope.');
  }

  const subtle = getSubtle();
  const aesKey = await deriveAesKey(passphrase, salt, iterations, 'decrypt');
  let pkcs8Buf: ArrayBuffer;
  try {
    pkcs8Buf = await subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: nonce,
        additionalData: utf8Encode(curve),
      },
      aesKey,
      ciphertext
    );
  } catch {
    throw new Error('Invalid passphrase or corrupted encrypted private key.');
  }

  try {
    return await subtle.importKey(
      'pkcs8',
      pkcs8Buf,
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['sign']
    );
  } catch {
    throw new Error('Loaded key is not a valid SECP256R1 ECC private key.');
  }
}

export async function importPublicKeyPem(pemStr: string): Promise<CryptoKey> {
  const spki = pemToSpki(pemStr);
  return getSubtle().importKey(
    'spki',
    spki,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['verify']
  );
}

// ---------------------------------------------------------------------------
// ECDSA-SHA256 Signing & Verification (IEEE P1363 <-> ASN.1 DER)
// ---------------------------------------------------------------------------

function encodeAsn1Integer(bytes32: Uint8Array): Uint8Array {
  let start = 0;
  while (start < bytes32.length - 1 && bytes32[start] === 0) {
    start++;
  }
  const trimmed = bytes32.slice(start);
  const needsLeadingZero = (trimmed[0] & 0x80) !== 0;
  const len = trimmed.length + (needsLeadingZero ? 1 : 0);
  const out = new Uint8Array(2 + len);
  out[0] = 0x02;
  out[1] = len;
  if (needsLeadingZero) {
    out[2] = 0x00;
    out.set(trimmed, 3);
  } else {
    out.set(trimmed, 2);
  }
  return out;
}

export function p1363ToDer(p1363: Uint8Array): Uint8Array {
  if (p1363.length !== 64) {
    throw new Error('Expected 64-byte P-256 IEEE P1363 ECDSA signature.');
  }
  const rDer = encodeAsn1Integer(p1363.slice(0, 32));
  const sDer = encodeAsn1Integer(p1363.slice(32, 64));
  const seqLen = rDer.length + sDer.length;
  const der = new Uint8Array(2 + seqLen);
  der[0] = 0x30;
  der[1] = seqLen;
  der.set(rDer, 2);
  der.set(sDer, 2 + rDer.length);
  return der;
}

function readAsn1Integer32(
  der: Uint8Array,
  offset: number
): { bytes32: Uint8Array; nextOffset: number } {
  if (offset + 2 > der.length || der[offset] !== 0x02) {
    throw new Error('Malformed ASN.1 DER integer tag.');
  }
  const len = der[offset + 1];
  const start = offset + 2;
  const end = start + len;
  if (len === 0 || end > der.length) {
    throw new Error('Malformed ASN.1 DER integer length.');
  }
  let raw = der.slice(start, end);
  // Negative integer check
  if ((raw[0] & 0x80) !== 0) {
    throw new Error('ASN.1 DER integer must be positive.');
  }
  // Strip canonical leading 0x00 padding byte if present
  if (raw.length > 1 && raw[0] === 0x00) {
    if ((raw[1] & 0x80) === 0) {
      throw new Error('Non-minimal ASN.1 DER integer padding.');
    }
    raw = raw.slice(1);
  }
  if (raw.length > 32) {
    throw new Error('ASN.1 DER scalar exceeds 256 bits.');
  }
  const bytes32 = new Uint8Array(32);
  bytes32.set(raw, 32 - raw.length);
  return { bytes32, nextOffset: end };
}

export function derToP1363AndScalars(der: Uint8Array): {
  p1363: Uint8Array<ArrayBuffer>;
  rHex: string;
  sHex: string;
} {
  if (der.length < 8 || der[0] !== 0x30) {
    throw new Error('Malformed ASN.1 DER sequence header.');
  }
  const seqLen = der[1];
  if ((seqLen & 0x80) !== 0 || 2 + seqLen !== der.length) {
    throw new Error('Malformed ASN.1 DER sequence length.');
  }
  const rPart = readAsn1Integer32(der, 2);
  const sPart = readAsn1Integer32(der, rPart.nextOffset);
  if (sPart.nextOffset !== der.length) {
    throw new Error('Trailing bytes after ASN.1 DER signature.');
  }
  const p1363 = new Uint8Array(new ArrayBuffer(64));
  p1363.set(rPart.bytes32, 0);
  p1363.set(sPart.bytes32, 32);
  return {
    p1363,
    rHex: `0x${bytesToHex(rPart.bytes32)}`,
    sHex: `0x${bytesToHex(sPart.bytes32)}`,
  };
}

export function decodeDerSignatureHex(signatureHex: string): { r: string; s: string } {
  const der = hexToBytes(signatureHex);
  const { rHex, sHex } = derToP1363AndScalars(der);
  return { r: rHex, s: sHex };
}

export async function signCanonicalData(
  privateKey: CryptoKey,
  canonicalData: string
): Promise<string> {
  const sigBuf = await getSubtle().sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    privateKey,
    utf8Encode(canonicalData)
  );
  return bytesToHex(p1363ToDer(new Uint8Array(sigBuf)));
}

export interface SignatureVerificationResult {
  valid: boolean;
  reason: string;
  signature_r: string | null;
  signature_s: string | null;
}

export async function verifyCanonicalSignature(
  publicKeyPem: string,
  canonicalData: string,
  signatureHex: string | null
): Promise<SignatureVerificationResult> {
  if (!signatureHex) {
    return {
      valid: false,
      reason: 'Transaction has no digital signature.',
      signature_r: null,
      signature_s: null,
    };
  }

  let p1363: Uint8Array<ArrayBuffer>;
  let rHex: string;
  let sHex: string;
  try {
    const decoded = derToP1363AndScalars(hexToBytes(signatureHex));
    p1363 = decoded.p1363;
    rHex = decoded.rHex;
    sHex = decoded.sHex;
  } catch {
    return {
      valid: false,
      reason: 'Malformed signature: invalid hexadecimal or ASN.1 DER encoding.',
      signature_r: null,
      signature_s: null,
    };
  }

  let pubKey: CryptoKey;
  try {
    pubKey = await importPublicKeyPem(publicKeyPem);
  } catch (err) {
    return {
      valid: false,
      reason: `INVALID: Corrupted sender public key (${err instanceof Error ? err.message : 'invalid'}).`,
      signature_r: rHex,
      signature_s: sHex,
    };
  }

  const ok = await getSubtle().verify(
    { name: 'ECDSA', hash: 'SHA-256' },
    pubKey,
    p1363,
    utf8Encode(canonicalData)
  );

  if (ok) {
    return {
      valid: true,
      reason: 'VALID: ECDSA-SHA256 signature matches transaction data and sender public key.',
      signature_r: rHex,
      signature_s: sHex,
    };
  }
  return {
    valid: false,
    reason:
      'INVALID: ECDSA signature verification failed (data tampered, wrong signer, or forged signature).',
    signature_r: rHex,
    signature_s: sHex,
  };
}

// ---------------------------------------------------------------------------
// Core Transaction, Block, and Full-Chain Cryptographic Validation
// ---------------------------------------------------------------------------

export interface CoreTxValidation {
  transaction_id: string;
  valid: boolean;
  hash_valid: boolean;
  signature_valid: boolean;
  stored_hash: string;
  recalculated_hash: string | null;
  canonical_data: string | null;
  signature_r: string | null;
  signature_s: string | null;
  reason: string;
}

export async function validateTransactionRecord(
  tx: CanonicalBlockTx,
  senderPublicKeyPem: string | undefined
): Promise<CoreTxValidation> {
  const txId = String(tx.transaction_id ?? '');
  const storedHash = String(tx.transaction_hash ?? '');
  const signature = tx.signature ?? null;

  let canonicalData: string;
  let recalculatedHash: string;
  try {
    const computed = await computeTransactionHash({
      sender: String(tx.sender),
      receiver: String(tx.receiver),
      amount: tx.amount,
      timestamp: String(tx.timestamp),
      nonce: Number(tx.nonce),
    });
    canonicalData = computed.canonical;
    recalculatedHash = computed.hash;
  } catch (err) {
    return {
      transaction_id: txId,
      valid: false,
      hash_valid: false,
      signature_valid: false,
      stored_hash: storedHash,
      recalculated_hash: null,
      canonical_data: null,
      signature_r: null,
      signature_s: null,
      reason: `INVALID: Malformed transaction structure (${err instanceof Error ? err.message : 'invalid'}).`,
    };
  }

  const hashValid = recalculatedHash === storedHash;
  if (!senderPublicKeyPem) {
    return {
      transaction_id: txId,
      valid: false,
      hash_valid: hashValid,
      signature_valid: false,
      stored_hash: storedHash,
      recalculated_hash: recalculatedHash,
      canonical_data: canonicalData,
      signature_r: null,
      signature_s: null,
      reason: 'INVALID: Sender public key not found for signature verification.',
    };
  }

  const sigResult = await verifyCanonicalSignature(senderPublicKeyPem, canonicalData, signature);

  const reasons: string[] = [];
  if (!hashValid) {
    reasons.push(
      `SHA-256 hash mismatch (stored=${storedHash.slice(0, 16)}..., recalculated=${recalculatedHash.slice(0, 16)}...)`
    );
  }
  if (!sigResult.valid) {
    reasons.push(sigResult.reason);
  }

  const isValid = hashValid && sigResult.valid;
  return {
    transaction_id: txId,
    valid: isValid,
    hash_valid: hashValid,
    signature_valid: sigResult.valid,
    stored_hash: storedHash,
    recalculated_hash: recalculatedHash,
    canonical_data: canonicalData,
    signature_r: sigResult.signature_r,
    signature_s: sigResult.signature_s,
    reason: isValid
      ? 'VALID: Transaction hash and ECDSA-SHA256 signature verified.'
      : reasons.join(' | '),
  };
}

export interface CoreBlockDict {
  id?: string;
  index: number;
  timestamp: string;
  previous_hash: string;
  block_hash: string;
  transactions: CanonicalBlockTx[];
}

export interface CoreBlockValidation {
  index: number | null;
  valid: boolean;
  status: string;
  checks: {
    block_hash_valid: boolean;
    previous_hash_valid: boolean;
    transactions_valid: boolean;
    structure_valid: boolean;
  };
  stored_hash: string;
  recalculated_hash: string | null;
  previous_hash: string;
  expected_previous_hash: string | null;
  transaction_validations: Array<{
    transaction_id: string;
    valid: boolean;
    hash_valid: boolean;
    signature_valid: boolean;
    reason: string;
  }>;
  errors: string[];
}

export async function validateSingleBlock(
  block: CoreBlockDict,
  options: {
    expectedIndex: number | null;
    expectedPreviousHash: string | null;
    publicKeysByAddress: Record<string, string>;
  }
): Promise<CoreBlockValidation> {
  const errors: string[] = [];
  let structureValid = true;

  const blockIndex = block.index;
  const timestamp = block.timestamp;
  const transactions = Array.isArray(block.transactions) ? block.transactions : [];
  const previousHash = String(block.previous_hash ?? '');
  const storedHash = String(block.block_hash ?? '');

  if (!Number.isInteger(blockIndex) || blockIndex < 0) {
    structureValid = false;
    errors.push('Block index must be a non-negative integer.');
  }
  if (options.expectedIndex !== null && blockIndex !== options.expectedIndex) {
    structureValid = false;
    errors.push(`Expected block index ${options.expectedIndex}, got ${blockIndex}.`);
  }
  if (typeof timestamp !== 'string' || !timestamp) {
    structureValid = false;
    errors.push('Block timestamp must be a non-empty ISO-8601 string.');
  }
  if (!Array.isArray(block.transactions)) {
    structureValid = false;
    errors.push('Block transactions must be a list.');
  }
  if (!HEX_64_RE.test(storedHash)) {
    structureValid = false;
    errors.push('Stored block_hash is not a valid 64-character hex SHA-256 digest.');
  }
  if (!HEX_64_RE.test(previousHash)) {
    structureValid = false;
    errors.push('Block previous_hash is not a valid 64-character hex SHA-256 digest.');
  }

  // A. Block Hash Validation
  let recalculatedHash: string | null = null;
  let blockHashValid = false;
  try {
    const computed = await computeBlockHash({
      index: Number(blockIndex),
      timestamp: String(timestamp),
      transactions,
      previous_hash: previousHash,
    });
    recalculatedHash = computed.hash;
    blockHashValid = recalculatedHash === storedHash;
    if (!blockHashValid) {
      errors.push(
        `Block #${blockIndex} hash mismatch: stored=${storedHash.slice(0, 16)}..., recalculated=${recalculatedHash.slice(0, 16)}...`
      );
    }
  } catch (err) {
    errors.push(
      `Failed to recalculate block hash: ${err instanceof Error ? err.message : 'unknown error'}`
    );
  }

  // B. Previous Hash Validation
  let previousHashValid = true;
  if (options.expectedPreviousHash !== null) {
    if (previousHash !== options.expectedPreviousHash) {
      previousHashValid = false;
      errors.push(
        `Block #${blockIndex} previous_hash mismatch: expected=${options.expectedPreviousHash.slice(0, 16)}..., found=${previousHash.slice(0, 16)}...`
      );
    }
  } else if (blockIndex === 0 && previousHash !== GENESIS_PREVIOUS_HASH) {
    previousHashValid = false;
    errors.push('Genesis block previous_hash must be 64 zeros.');
  }

  // C. Transaction Signature Validation
  const txResults: CoreBlockValidation['transaction_validations'] = [];
  let transactionsValid = true;
  for (const tx of transactions) {
    const pubPem = options.publicKeysByAddress[String(tx.sender ?? '')];
    const res = await validateTransactionRecord(tx, pubPem);
    txResults.push({
      transaction_id: res.transaction_id,
      valid: res.valid,
      hash_valid: res.hash_valid,
      signature_valid: res.signature_valid,
      reason: res.reason,
    });
    if (!res.valid) {
      transactionsValid = false;
      errors.push(`Block #${blockIndex} transaction ${res.transaction_id}: ${res.reason}`);
    }
  }

  const blockValid = structureValid && blockHashValid && previousHashValid && transactionsValid;

  return {
    index: blockIndex,
    valid: blockValid,
    status: blockValid ? 'VALID' : 'INVALID',
    checks: {
      block_hash_valid: blockHashValid,
      previous_hash_valid: previousHashValid,
      transactions_valid: transactionsValid,
      structure_valid: structureValid,
    },
    stored_hash: storedHash,
    recalculated_hash: recalculatedHash,
    previous_hash: previousHash,
    expected_previous_hash: options.expectedPreviousHash,
    transaction_validations: txResults,
    errors,
  };
}

export interface CoreChainValidation {
  valid: boolean;
  status: string;
  total_blocks: number;
  valid_blocks: number;
  invalid_blocks: number;
  block_results: CoreBlockValidation[];
  errors: string[];
}

export async function validateChain(
  blocks: CoreBlockDict[],
  publicKeysByAddress: Record<string, string>
): Promise<CoreChainValidation> {
  if (!blocks.length) {
    return {
      valid: false,
      status: 'INVALID',
      total_blocks: 0,
      valid_blocks: 0,
      invalid_blocks: 0,
      block_results: [],
      errors: ['Blockchain is empty (missing Genesis Block).'],
    };
  }

  const ordered = [...blocks].sort((a, b) => a.index - b.index);
  const blockResults: CoreBlockValidation[] = [];
  const allErrors: string[] = [];

  for (let pos = 0; pos < ordered.length; pos++) {
    const block = ordered[pos];
    const expectedPrev = pos === 0 ? GENESIS_PREVIOUS_HASH : ordered[pos - 1].block_hash;
    const result = await validateSingleBlock(block, {
      expectedIndex: pos,
      expectedPreviousHash: expectedPrev,
      publicKeysByAddress,
    });

    if (pos > 0 && blockResults[pos - 1].recalculated_hash) {
      const prevRecalc = blockResults[pos - 1].recalculated_hash;
      if (block.previous_hash !== prevRecalc && result.checks.previous_hash_valid) {
        result.checks.previous_hash_valid = false;
        result.valid = false;
        result.status = 'INVALID';
        result.errors.push(
          `Block #${block.index} broken link: previous_hash does not match recalculated hash of Block #${pos - 1}.`
        );
      }
    }

    blockResults.push(result);
    allErrors.push(...result.errors);
  }

  const validCount = blockResults.filter((r) => r.valid).length;
  const invalidCount = blockResults.length - validCount;
  const chainValid = invalidCount === 0;

  return {
    valid: chainValid,
    status: chainValid ? 'VALID' : 'INVALID',
    total_blocks: blockResults.length,
    valid_blocks: validCount,
    invalid_blocks: invalidCount,
    block_results: blockResults,
    errors: allErrors,
  };
}
