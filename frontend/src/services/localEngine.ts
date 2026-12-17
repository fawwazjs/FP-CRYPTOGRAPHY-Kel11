/**
 * 100% Client-Side Blockchain, Wallet, Transaction, Attack Sandbox, and Security Analysis Engine.
 *
 * Uses the real Web Crypto API (`localCrypto.ts`) and browser `localStorage` so the entire
 * application runs natively on static hosts such as GitHub Pages with zero backend dependency.
 */

import { getActiveLanguage } from '../i18n/LanguageContext';
import type {
  AttackLog,
  AttackSimulationResult,
  Block,
  BlockchainOverview,
  BlockTransactionSummary,
  BlockValidation,
  ChainValidation,
  DashboardData,
  PublicKeyDetail,
  SecurityStatistics,
  SystemInfo,
  Transaction,
  TransactionVerification,
  Wallet,
} from '../types';
import {
  buildTransactionPayload,
  bytesToHex,
  computeBlockHash,
  computeTransactionHash,
  CURVE_NAME,
  decodeDerSignatureHex,
  decryptPrivateKey,
  deriveTransactionId,
  encryptPrivateKey,
  generateEccKeypair,
  GENESIS_PREVIOUS_HASH,
  normalizeAmount,
  PBKDF2_ITERATIONS,
  randomUuid,
  SECP256R1_PARAMS,
  signCanonicalData,
  utcNowIso,
  validateChain,
  validateSingleBlock,
  validateTransactionRecord,
  type CanonicalBlockTx,
  type CoreBlockDict,
} from './localCrypto';

const STORAGE_KEY = 'ecc_blockchain_state_v1';
const VAULT_KEY = 'ecc_blockchain_vault_v1';
const PRIVATE_KEY_STORAGE_LABEL = 'Encrypted at rest (PBKDF2-HMAC-SHA256 + AES-256-GCM)';

type LangCode = 'id' | 'en';

interface StoredWallet {
  id: string;
  name: string;
  address: string;
  curve: string;
  public_key_pem: string;
  public_key_hex: string;
  public_key_compressed_hex: string;
  public_key_x: string;
  public_key_y: string;
  encrypted_private_key: string;
  uses_custom_passphrase: boolean;
  nonce_counter: number;
  created_at: string;
}

interface StoredTransaction {
  id: string;
  sender_wallet_id: string;
  receiver_wallet_id: string;
  amount: string;
  timestamp: string;
  nonce: number;
  canonical_data: string;
  transaction_hash: string;
  signature: string | null;
  status: string;
  block_id: string | null;
  block_index: number | null;
  created_at: string;
}

interface StoredBlock {
  id: string;
  index: number;
  timestamp: string;
  previous_hash: string;
  block_hash: string;
  transaction_ids: string[];
  created_at: string;
}

interface PersistedState {
  version: number;
  wallets: StoredWallet[];
  transactions: StoredTransaction[];
  blocks: StoredBlock[];
  attack_logs: AttackLog[];
}

interface SandboxState {
  active: boolean;
  attack_type: string | null;
  attack_name: string | null;
  target_tx: CanonicalBlockTx | null;
  target_tx_public_key_pem: string | null;
  target_block_index: number | null;
  simulated_chain: CoreBlockDict[] | null;
  public_keys_by_address: Record<string, string>;
  last_result: AttackSimulationResult | null;
}

// ---------------------------------------------------------------------------
// Storage Abstraction (localStorage with safe in-memory fallback)
// ---------------------------------------------------------------------------

const memoryStorage = new Map<string, string>();

function storageGet(key: string): string | null {
  try {
    if (typeof globalThis.localStorage !== 'undefined') {
      return globalThis.localStorage.getItem(key);
    }
  } catch {
    // Fallback to in-memory storage if blocked
  }
  return memoryStorage.get(key) ?? null;
}

function storageSet(key: string, value: string): void {
  try {
    if (typeof globalThis.localStorage !== 'undefined') {
      globalThis.localStorage.setItem(key, value);
      return;
    }
  } catch {
    // Fallback to in-memory storage if quota exceeded or blocked
  }
  memoryStorage.set(key, value);
}

function getVaultSecret(): string {
  const existing = storageGet(VAULT_KEY);
  if (existing && existing.length >= 32) {
    return existing;
  }
  const bytes = new Uint8Array(32);
  globalThis.crypto.getRandomValues(bytes);
  const generated = bytesToHex(bytes);
  storageSet(VAULT_KEY, generated);
  return generated;
}

function deepClone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

// ---------------------------------------------------------------------------
// Bilingual Helpers
// ---------------------------------------------------------------------------

function currentLang(): LangCode {
  try {
    return getActiveLanguage() === 'en' ? 'en' : 'id';
  } catch {
    return 'id';
  }
}

const SYSTEM_LIMITATIONS: Record<LangCode, string[]> = {
  id: [
    'Simulasi blockchain lokal satu node berbasis browser Web Crypto API (bukan jaringan peer-to-peer terdistribusi).',
    'Belum mengimplementasikan konsensus seperti Proof of Work (PoW), Proof of Stake (PoS), atau BFT.',
    'Belum menyelesaikan permasalahan double spending terdistribusi maupun serangan mayoritas (51%).',
    'Hash chaining SHA-256 mendeteksi manipulasi lokal tetapi bukan pengganti mekanisme konsensus.',
    'ECDSA memberikan autentikasi, nir-sangkal, dan integritas data — bukan enkripsi kerahasiaan isi transaksi.',
    'Dirancang khusus untuk demonstrasi akademik Kriptografi, bukan sistem blockchain produksi.',
  ],
  en: [
    'Browser-native single-node blockchain simulation powered by Web Crypto API (not a distributed P2P network).',
    'Does not implement Proof of Work (PoW), Proof of Stake (PoS), or BFT consensus.',
    'Does not prevent distributed double-spending or majority (51%) attacks.',
    'SHA-256 hash chaining detects tampering locally but is not a replacement for consensus.',
    'ECDSA provides transaction authentication, non-repudiation, and integrity—not payload confidentiality/encryption.',
    'Designed strictly for academic cryptography demonstration, not production cryptocurrency deployment.',
  ],
};

const ATTACK_TITLES: Record<LangCode, Record<string, string>> = {
  id: {
    fake_transaction: 'Serangan 1 — Transaksi Palsu',
    transaction_tampering: 'Serangan 2 — Manipulasi Transaksi',
    sender_impersonation: 'Serangan 3 — Impersonasi Pengirim',
    block_tampering: 'Serangan 4 — Manipulasi Block',
    chain_manipulation: 'Serangan 5 — Manipulasi Rantai',
  },
  en: {
    fake_transaction: 'Attack 1 — Fake Transaction',
    transaction_tampering: 'Attack 2 — Transaction Tampering',
    sender_impersonation: 'Attack 3 — Sender Impersonation',
    block_tampering: 'Attack 4 — Block Tampering',
    chain_manipulation: 'Attack 5 — Chain Manipulation',
  },
};

function localizeVerificationReason(
  valid: boolean,
  hashValid: boolean,
  sigValid: boolean,
  lang: LangCode
): string {
  if (valid) {
    return lang === 'id'
      ? 'VALID: Hash SHA-256 transaksi dan tanda tangan digital ECDSA-SHA256 terverifikasi cocok dengan public key pengirim.'
      : 'VALID: Transaction hash and ECDSA-SHA256 signature verified.';
  }
  const parts: string[] = [];
  if (!hashValid) {
    parts.push(
      lang === 'id'
        ? 'Ketidaksesuaian hash SHA-256 transaksi'
        : 'SHA-256 transaction hash mismatch'
    );
  }
  if (!sigValid) {
    parts.push(
      lang === 'id'
        ? 'Verifikasi tanda tangan ECDSA gagal (data dimanipulasi, kunci salah, atau belum ditandatangani)'
        : 'ECDSA signature verification failed (data tampered, wrong signer, or unsigned)'
    );
  }
  const prefix = lang === 'id' ? 'TIDAK VALID' : 'INVALID';
  return `${prefix}: ${parts.join(' | ')}.`;
}

// ---------------------------------------------------------------------------
// State & Sandbox Singletons
// ---------------------------------------------------------------------------

let stateCache: PersistedState | null = null;
let initPromise: Promise<PersistedState> | null = null;

const sandbox: SandboxState = {
  active: false,
  attack_type: null,
  attack_name: null,
  target_tx: null,
  target_tx_public_key_pem: null,
  target_block_index: null,
  simulated_chain: null,
  public_keys_by_address: {},
  last_result: null,
};

function resetSandboxMemory(): void {
  sandbox.active = false;
  sandbox.attack_type = null;
  sandbox.attack_name = null;
  sandbox.target_tx = null;
  sandbox.target_tx_public_key_pem = null;
  sandbox.target_block_index = null;
  sandbox.simulated_chain = null;
  sandbox.public_keys_by_address = {};
  sandbox.last_result = null;
}

function saveState(state: PersistedState): void {
  stateCache = state;
  storageSet(STORAGE_KEY, JSON.stringify(state));
}

function loadRawState(): PersistedState | null {
  if (stateCache) return stateCache;
  const raw = storageGet(STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as PersistedState;
    if (
      parsed &&
      Array.isArray(parsed.wallets) &&
      Array.isArray(parsed.transactions) &&
      Array.isArray(parsed.blocks) &&
      Array.isArray(parsed.attack_logs)
    ) {
      stateCache = parsed;
      return parsed;
    }
  } catch {
    // Corrupted storage; will re-seed cleanly
  }
  return null;
}

// ---------------------------------------------------------------------------
// Internal Helpers
// ---------------------------------------------------------------------------

function findWallet(state: PersistedState, walletId: string): StoredWallet | undefined {
  return state.wallets.find((w) => w.id === walletId);
}

function findWalletByName(state: PersistedState, name: string): StoredWallet | undefined {
  return state.wallets.find((w) => w.name === name);
}

function getPublicKeysByAddress(state: PersistedState): Record<string, string> {
  const map: Record<string, string> = {};
  for (const w of state.wallets) {
    map[w.address] = w.public_key_pem;
  }
  return map;
}

function walletToResponse(w: StoredWallet): Wallet {
  return {
    id: w.id,
    name: w.name,
    address: w.address,
    curve: w.curve,
    public_key_pem: w.public_key_pem,
    public_key_hex: w.public_key_hex,
    public_key_compressed_hex: w.public_key_compressed_hex,
    public_key_x: w.public_key_x,
    public_key_y: w.public_key_y,
    uses_custom_passphrase: w.uses_custom_passphrase,
    private_key_storage: PRIVATE_KEY_STORAGE_LABEL,
    nonce_counter: w.nonce_counter,
    created_at: w.created_at,
  };
}

function txToCanonicalDict(state: PersistedState, tx: StoredTransaction): CanonicalBlockTx {
  const sender = findWallet(state, tx.sender_wallet_id);
  const receiver = findWallet(state, tx.receiver_wallet_id);
  return {
    transaction_id: tx.id,
    sender: sender?.address ?? '',
    receiver: receiver?.address ?? '',
    amount: tx.amount,
    timestamp: tx.timestamp,
    nonce: tx.nonce,
    transaction_hash: tx.transaction_hash,
    signature: tx.signature,
  };
}

function txToResponse(state: PersistedState, tx: StoredTransaction): Transaction {
  const sender = findWallet(state, tx.sender_wallet_id)!;
  const receiver = findWallet(state, tx.receiver_wallet_id)!;

  let sigR: string | null = null;
  let sigS: string | null = null;
  if (tx.signature) {
    try {
      const decoded = decodeDerSignatureHex(tx.signature);
      sigR = decoded.r;
      sigS = decoded.s;
    } catch {
      // ignore malformed signature
    }
  }

  const originalData = buildTransactionPayload({
    sender: sender.address,
    receiver: receiver.address,
    amount: tx.amount,
    timestamp: tx.timestamp,
    nonce: tx.nonce,
  });

  return {
    id: tx.id,
    sender_wallet_id: tx.sender_wallet_id,
    sender_name: sender.name,
    sender_address: sender.address,
    sender_public_key_pem: sender.public_key_pem,
    sender_public_key_hex: sender.public_key_hex,
    receiver_wallet_id: tx.receiver_wallet_id,
    receiver_name: receiver.name,
    receiver_address: receiver.address,
    amount: tx.amount,
    timestamp: tx.timestamp,
    nonce: tx.nonce,
    original_data: originalData as unknown as Record<string, unknown>,
    canonical_data: tx.canonical_data,
    transaction_hash: tx.transaction_hash,
    signature: tx.signature,
    signature_r: sigR,
    signature_s: sigS,
    status: tx.status,
    block_index: tx.block_index,
    created_at: tx.created_at,
  };
}

function blockToCanonicalDict(state: PersistedState, block: StoredBlock): CoreBlockDict {
  const txs: CanonicalBlockTx[] = [];
  for (const txId of block.transaction_ids) {
    const tx = state.transactions.find((t) => t.id === txId);
    if (tx) {
      txs.push(txToCanonicalDict(state, tx));
    }
  }
  return {
    id: block.id,
    index: block.index,
    timestamp: block.timestamp,
    previous_hash: block.previous_hash,
    block_hash: block.block_hash,
    transactions: txs,
  };
}

function loadChainDicts(state: PersistedState): CoreBlockDict[] {
  return [...state.blocks]
    .sort((a, b) => a.index - b.index)
    .map((b) => blockToCanonicalDict(state, b));
}

function blockToResponse(state: PersistedState, block: StoredBlock, isValid: boolean): Block {
  const txSummaries: BlockTransactionSummary[] = [];
  for (const txId of block.transaction_ids) {
    const tx = state.transactions.find((t) => t.id === txId);
    if (!tx) continue;
    const sender = findWallet(state, tx.sender_wallet_id)!;
    const receiver = findWallet(state, tx.receiver_wallet_id)!;
    txSummaries.push({
      transaction_id: tx.id,
      sender_wallet_id: tx.sender_wallet_id,
      sender_name: sender.name,
      sender: sender.address,
      receiver_wallet_id: tx.receiver_wallet_id,
      receiver_name: receiver.name,
      receiver: receiver.address,
      amount: tx.amount,
      timestamp: tx.timestamp,
      nonce: tx.nonce,
      transaction_hash: tx.transaction_hash,
      signature: tx.signature,
      status: tx.status,
    });
  }

  return {
    id: block.id,
    index: block.index,
    timestamp: block.timestamp,
    previous_hash: block.previous_hash,
    block_hash: block.block_hash,
    transaction_count: txSummaries.length,
    transactions: txSummaries,
    valid: isValid,
    validation_status: isValid ? 'VALID' : 'INVALID',
    created_at: block.created_at,
  };
}

async function unlockPrivateKey(wallet: StoredWallet, passphrase?: string): Promise<CryptoKey> {
  let secret: string;
  if (wallet.uses_custom_passphrase) {
    if (!passphrase) {
      throw new Error(`Wallet '${wallet.name}' requires its passphrase to sign transactions.`);
    }
    secret = passphrase;
  } else {
    secret = getVaultSecret();
  }
  try {
    return await decryptPrivateKey(wallet.encrypted_private_key, secret);
  } catch {
    throw new Error('Failed to unlock wallet private key: invalid passphrase.');
  }
}

async function createWalletInState(
  state: PersistedState,
  name: string,
  passphrase?: string
): Promise<StoredWallet> {
  const cleanName = name.trim();
  if (!cleanName) {
    throw new Error('Wallet name must not be empty.');
  }
  if (state.wallets.some((w) => w.name === cleanName)) {
    throw new Error(`Wallet with name '${cleanName}' already exists.`);
  }

  const keypair = await generateEccKeypair();
  const secret = passphrase ? passphrase : getVaultSecret();
  const encryptedPk = await encryptPrivateKey(keypair.privateKey, secret, PBKDF2_ITERATIONS);

  const wallet: StoredWallet = {
    id: randomUuid(),
    name: cleanName,
    address: keypair.wallet_address,
    curve: CURVE_NAME,
    public_key_pem: keypair.public_key_pem,
    public_key_hex: keypair.public_key_hex,
    public_key_compressed_hex: keypair.public_key_compressed_hex,
    public_key_x: keypair.public_key_x,
    public_key_y: keypair.public_key_y,
    encrypted_private_key: encryptedPk,
    uses_custom_passphrase: Boolean(passphrase),
    nonce_counter: 0,
    created_at: new Date().toISOString(),
  };

  state.wallets.push(wallet);
  saveState(state);
  return wallet;
}

async function createTransactionInState(
  state: PersistedState,
  payload: {
    sender_wallet_id: string;
    receiver_wallet_id: string;
    amount: number | string;
    auto_sign: boolean;
    passphrase?: string;
  }
): Promise<StoredTransaction> {
  const sender = findWallet(state, payload.sender_wallet_id);
  if (!sender) throw new Error('Sender wallet not found.');
  const receiver = findWallet(state, payload.receiver_wallet_id);
  if (!receiver) throw new Error('Receiver wallet not found.');
  if (sender.id === receiver.id) {
    throw new Error('Sender and receiver wallets must be different.');
  }

  const normalizedAmount = normalizeAmount(payload.amount);
  const timestamp = utcNowIso();
  const nextNonce = sender.nonce_counter + 1;

  const { canonical, hash } = await computeTransactionHash({
    sender: sender.address,
    receiver: receiver.address,
    amount: normalizedAmount,
    timestamp,
    nonce: nextNonce,
  });
  const txId = deriveTransactionId(hash);
  if (state.transactions.some((t) => t.id === txId)) {
    throw new Error('Duplicate transaction detected (nonce/timestamp collision).');
  }

  let signatureHex: string | null = null;
  let status = 'PENDING';
  if (payload.auto_sign) {
    const privateKey = await unlockPrivateKey(sender, payload.passphrase);
    signatureHex = await signCanonicalData(privateKey, canonical);
    const verification = await validateTransactionRecord(
      {
        transaction_id: txId,
        sender: sender.address,
        receiver: receiver.address,
        amount: normalizedAmount,
        timestamp,
        nonce: nextNonce,
        transaction_hash: hash,
        signature: signatureHex,
      },
      sender.public_key_pem
    );
    status = verification.valid ? 'VALID' : 'INVALID';
  }

  sender.nonce_counter = nextNonce;
  const tx: StoredTransaction = {
    id: txId,
    sender_wallet_id: sender.id,
    receiver_wallet_id: receiver.id,
    amount: normalizedAmount,
    timestamp,
    nonce: nextNonce,
    canonical_data: canonical,
    transaction_hash: hash,
    signature: signatureHex,
    status,
    block_id: null,
    block_index: null,
    created_at: new Date().toISOString(),
  };

  state.transactions.push(tx);
  saveState(state);
  return tx;
}

async function mineBlockInState(
  state: PersistedState,
  transactionIds?: string[]
): Promise<StoredBlock> {
  let candidates: StoredTransaction[];
  if (transactionIds && transactionIds.length > 0) {
    candidates = [];
    for (const txId of transactionIds) {
      const tx = state.transactions.find((t) => t.id === txId);
      if (!tx) throw new Error(`Transaction '${txId}' not found.`);
      if (tx.block_id !== null || tx.status === 'MINED') {
        throw new Error(`Transaction '${txId}' is already included in a block.`);
      }
      candidates.push(tx);
    }
  } else {
    candidates = state.transactions
      .filter((t) => (t.status === 'VALID' || t.status === 'SIGNED') && t.block_id === null)
      .sort((a, b) => a.created_at.localeCompare(b.created_at));
  }

  if (candidates.length === 0) {
    throw new Error(
      'No valid signed transactions available to mine. Sign and verify a transaction first.'
    );
  }

  const canonicalTxs: CanonicalBlockTx[] = [];
  for (const tx of candidates) {
    if (!tx.signature) {
      throw new Error(`Transaction '${tx.id}' is unsigned and cannot be added to a block.`);
    }
    const sender = findWallet(state, tx.sender_wallet_id);
    const txDict = txToCanonicalDict(state, tx);
    const check = await validateTransactionRecord(txDict, sender?.public_key_pem);
    if (!check.valid) {
      tx.status = 'INVALID';
      saveState(state);
      throw new Error(
        `Transaction '${tx.id}' failed cryptographic verification and was rejected: ${check.reason}`
      );
    }
    canonicalTxs.push(txDict);
  }

  const orderedBlocks = [...state.blocks].sort((a, b) => a.index - b.index);
  const latestBlock = orderedBlocks[orderedBlocks.length - 1];
  const nextIndex = latestBlock.index + 1;
  const timestamp = utcNowIso();

  const { hash: blockHash } = await computeBlockHash({
    index: nextIndex,
    timestamp,
    transactions: canonicalTxs,
    previous_hash: latestBlock.block_hash,
  });

  const newBlock: StoredBlock = {
    id: randomUuid(),
    index: nextIndex,
    timestamp,
    previous_hash: latestBlock.block_hash,
    block_hash: blockHash,
    transaction_ids: candidates.map((t) => t.id),
    created_at: new Date().toISOString(),
  };

  for (const tx of candidates) {
    tx.status = 'MINED';
    tx.block_id = newBlock.id;
    tx.block_index = newBlock.index;
  }

  state.blocks.push(newBlock);
  saveState(state);
  return newBlock;
}

async function seedCleanDemoState(): Promise<PersistedState> {
  resetSandboxMemory();
  const genesisTs = utcNowIso();
  const { hash: genesisHash } = await computeBlockHash({
    index: 0,
    timestamp: genesisTs,
    transactions: [],
    previous_hash: GENESIS_PREVIOUS_HASH,
  });

  const state: PersistedState = {
    version: 1,
    wallets: [],
    transactions: [],
    blocks: [
      {
        id: randomUuid(),
        index: 0,
        timestamp: genesisTs,
        previous_hash: GENESIS_PREVIOUS_HASH,
        block_hash: genesisHash,
        transaction_ids: [],
        created_at: new Date().toISOString(),
      },
    ],
    attack_logs: [],
  };

  const alice = await createWalletInState(state, 'Alice');
  const bob = await createWalletInState(state, 'Bob');
  const charlie = await createWalletInState(state, 'Charlie');

  const tx1 = await createTransactionInState(state, {
    sender_wallet_id: alice.id,
    receiver_wallet_id: bob.id,
    amount: '10',
    auto_sign: true,
  });
  await mineBlockInState(state, [tx1.id]);

  const tx2 = await createTransactionInState(state, {
    sender_wallet_id: bob.id,
    receiver_wallet_id: charlie.id,
    amount: '4.5',
    auto_sign: true,
  });
  await mineBlockInState(state, [tx2.id]);

  saveState(state);
  return state;
}

async function ensureState(): Promise<PersistedState> {
  const existing = loadRawState();
  if (existing && existing.blocks.length > 0 && existing.wallets.length > 0) {
    return existing;
  }
  if (!initPromise) {
    initPromise = seedCleanDemoState().finally(() => {
      initPromise = null;
    });
  }
  return initPromise;
}

async function validateFullLiveChain(state: PersistedState): Promise<ChainValidation> {
  return validateChain(loadChainDicts(state), getPublicKeysByAddress(state));
}

function persistAttackLog(
  state: PersistedState,
  entry: Omit<AttackLog, 'id' | 'timestamp'>
): AttackLog {
  const log: AttackLog = {
    id: randomUuid(),
    ...entry,
    timestamp: new Date().toISOString(),
  };
  state.attack_logs.push(log);
  saveState(state);
  return log;
}

function resolveWalletPair(
  state: PersistedState,
  senderId?: string,
  receiverId?: string
): [StoredWallet, StoredWallet] {
  if (state.wallets.length < 2) {
    throw new Error('At least two wallets are required to run this simulation.');
  }
  const sender = senderId
    ? findWallet(state, senderId)
    : findWalletByName(state, 'Alice') ?? state.wallets[0];
  if (!sender) throw new Error('Selected sender wallet not found.');

  let receiver: StoredWallet | undefined;
  if (receiverId) {
    receiver = findWallet(state, receiverId);
    if (!receiver) throw new Error('Selected receiver wallet not found.');
  } else {
    const bob = findWalletByName(state, 'Bob');
    receiver =
      bob && bob.id !== sender.id ? bob : state.wallets.find((w) => w.id !== sender.id);
    if (!receiver) throw new Error('Could not resolve a distinct receiver wallet.');
  }

  if (sender.id === receiver.id) {
    throw new Error('Sender and receiver must be distinct wallets.');
  }
  return [sender, receiver];
}

// ---------------------------------------------------------------------------
// Public API Surface (1:1 match with `frontend/src/services/api.ts`)
// ---------------------------------------------------------------------------

export const localEngine = {
  // Dashboard & System
  async getDashboard(): Promise<DashboardData> {
    const state = await ensureState();
    const txs = [...state.transactions].sort((a, b) => b.created_at.localeCompare(a.created_at));
    const blocks = await localEngine.listBlocks();
    const stats = await localEngine.getSecurityStatistics();
    const attacks = (await localEngine.getAttackHistory()).slice(0, 8);

    const recentTransactions = txs.slice(0, 8).map((t) => txToResponse(state, t));
    const recentBlocks = blocks.slice(-6).reverse();

    const blockGrowth = blocks.map((b, i) => ({
      block: `#${b.index}`,
      index: b.index,
      transactions: b.transaction_count,
      cumulative_txs: blocks.slice(0, i + 1).reduce((acc, item) => acc + item.transaction_count, 0),
    }));

    const statusCounts = [
      {
        name: 'Mined',
        value: txs.filter((t) => t.status === 'MINED').length,
        color: '#4ebe96',
      },
      {
        name: 'Valid / Signed',
        value: txs.filter((t) => t.status === 'VALID' || t.status === 'SIGNED').length,
        color: '#479ffa',
      },
      {
        name: 'Pending',
        value: txs.filter((t) => t.status === 'PENDING').length,
        color: '#ffa16c',
      },
      {
        name: 'Invalid',
        value: txs.filter((t) => t.status === 'INVALID').length,
        color: '#ef4444',
      },
    ];

    return {
      metrics: {
        total_wallets: state.wallets.length,
        total_transactions: txs.length,
        total_blocks: blocks.length,
        valid_transactions: stats.valid_transactions,
        invalid_transactions: stats.invalid_transactions,
        pending_transactions: stats.pending_transactions,
        blockchain_status: stats.blockchain_status,
        blockchain_valid: stats.blockchain_valid,
        total_attacks: stats.total_attack_simulations,
        detected_attacks: stats.detected_attacks,
        attack_detection_rate: stats.attack_detection_rate,
      },
      charts: {
        block_growth: blockGrowth,
        transaction_status: statusCounts,
        attacks_by_type: stats.attacks_by_type,
      },
      recent_transactions: recentTransactions,
      recent_blocks: recentBlocks,
      recent_attacks: attacks,
    };
  },

  async getSystemInfo(): Promise<SystemInfo> {
    const code = currentLang();
    return {
      app_name: 'ECC-Based Lightweight Blockchain',
      version: '1.0.0-webcrypto',
      cryptography: {
        curve: { ...SECP256R1_PARAMS },
        signature_algorithm:
          code === 'id'
            ? 'ECDSA dengan SHA-256 (Web Crypto API · encoding ASN.1 DER)'
            : 'ECDSA with SHA-256 (Web Crypto API · ASN.1 DER encoding)',
        hashing_algorithm: 'SHA-256 (FIPS 180-4 · Web Crypto SubtleCrypto)',
        private_key_encryption:
          code === 'id'
            ? `PBKDF2-HMAC-SHA256 (${PBKDF2_ITERATIONS} iterasi) + AES-256-GCM`
            : `PBKDF2-HMAC-SHA256 (${PBKDF2_ITERATIONS} iterations) + AES-256-GCM`,
        canonical_serialization:
          code === 'id'
            ? 'JSON UTF-8 ringkas deterministik dengan urutan kunci terurut'
            : 'Deterministic sorted-key compact UTF-8 JSON',
      },
      limitations: SYSTEM_LIMITATIONS[code],
    };
  },

  async resetDemo(): Promise<{ reset: boolean; message: string }> {
    const code = currentLang();
    stateCache = null;
    await seedCleanDemoState();
    return {
      reset: true,
      message:
        code === 'id'
          ? 'Lingkungan demo berhasil direset ke Genesis Block + dompet Alice, Bob, Charlie + 2 block valid.'
          : 'Demo environment reset to Genesis Block + Alice, Bob, Charlie wallets + 2 valid blocks.',
    };
  },

  // Wallets
  async listWallets(): Promise<Wallet[]> {
    const state = await ensureState();
    return [...state.wallets]
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .map(walletToResponse);
  },

  async createWallet(payload: { name: string; passphrase?: string }): Promise<Wallet> {
    const state = await ensureState();
    const wallet = await createWalletInState(state, payload.name, payload.passphrase);
    return walletToResponse(wallet);
  },

  async getWalletPublicKey(walletId: string): Promise<PublicKeyDetail> {
    const state = await ensureState();
    const wallet = findWallet(state, walletId);
    if (!wallet) throw new Error('Wallet not found.');
    return {
      wallet_id: wallet.id,
      name: wallet.name,
      address: wallet.address,
      curve: wallet.curve,
      public_key_pem: wallet.public_key_pem,
      public_key_hex: wallet.public_key_hex,
      public_key_compressed_hex: wallet.public_key_compressed_hex,
      public_key_x: wallet.public_key_x,
      public_key_y: wallet.public_key_y,
      curve_parameters: { ...SECP256R1_PARAMS },
    };
  },

  // Transactions
  async listTransactions(): Promise<Transaction[]> {
    const state = await ensureState();
    return [...state.transactions]
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((tx) => txToResponse(state, tx));
  },

  async getTransaction(txId: string): Promise<Transaction> {
    const state = await ensureState();
    const tx = state.transactions.find((t) => t.id === txId);
    if (!tx) throw new Error('Transaction not found.');
    return txToResponse(state, tx);
  },

  async createTransaction(payload: {
    sender_wallet_id: string;
    receiver_wallet_id: string;
    amount: number;
    auto_sign: boolean;
    passphrase?: string;
  }): Promise<Transaction> {
    const state = await ensureState();
    const tx = await createTransactionInState(state, payload);
    return txToResponse(state, tx);
  },

  async signTransaction(txId: string, passphrase?: string): Promise<Transaction> {
    const state = await ensureState();
    const tx = state.transactions.find((t) => t.id === txId);
    if (!tx) throw new Error('Transaction not found.');
    if (tx.status === 'MINED' || tx.block_id !== null) {
      throw new Error('Cannot re-sign a transaction that has already been included in a block.');
    }

    const sender = findWallet(state, tx.sender_wallet_id)!;
    const receiver = findWallet(state, tx.receiver_wallet_id)!;
    const privateKey = await unlockPrivateKey(sender, passphrase);

    const { canonical, hash } = await computeTransactionHash({
      sender: sender.address,
      receiver: receiver.address,
      amount: tx.amount,
      timestamp: tx.timestamp,
      nonce: tx.nonce,
    });
    tx.canonical_data = canonical;
    tx.transaction_hash = hash;
    tx.signature = await signCanonicalData(privateKey, canonical);
    tx.status = 'SIGNED';
    saveState(state);

    return txToResponse(state, tx);
  },

  async verifyTransaction(txId: string): Promise<TransactionVerification> {
    const state = await ensureState();
    const code = currentLang();
    const tx = state.transactions.find((t) => t.id === txId);
    if (!tx) throw new Error('Transaction not found.');
    const sender = findWallet(state, tx.sender_wallet_id)!;

    const result = await validateTransactionRecord(
      txToCanonicalDict(state, tx),
      sender.public_key_pem
    );

    if (result.valid) {
      if (tx.status !== 'MINED') {
        tx.status = 'VALID';
      }
    } else if (tx.status !== 'PENDING' || tx.signature !== null) {
      tx.status = 'INVALID';
    }
    saveState(state);

    return {
      transaction_id: tx.id,
      valid: result.valid,
      status: result.valid ? 'VALID' : 'INVALID',
      hash_valid: result.hash_valid,
      signature_valid: result.signature_valid,
      stored_hash: result.stored_hash,
      recalculated_hash: result.recalculated_hash,
      canonical_data: result.canonical_data,
      sender_public_key_pem: sender.public_key_pem,
      signature: tx.signature,
      signature_r: result.signature_r,
      signature_s: result.signature_s,
      reason: localizeVerificationReason(
        result.valid,
        result.hash_valid,
        result.signature_valid,
        code
      ),
    };
  },

  // Blockchain
  async getBlockchain(): Promise<BlockchainOverview> {
    const state = await ensureState();
    const validation = await validateFullLiveChain(state);
    const validByIndex = new Map(validation.block_results.map((r) => [r.index, r.valid]));
    const blocks = [...state.blocks]
      .sort((a, b) => a.index - b.index)
      .map((b) => blockToResponse(state, b, validByIndex.get(b.index) ?? false));

    return {
      chain_length: blocks.length,
      valid: validation.valid,
      status: validation.status,
      blocks,
      validation,
    };
  },

  async listBlocks(): Promise<Block[]> {
    const overview = await localEngine.getBlockchain();
    return overview.blocks;
  },

  async validateBlock(blockId: string): Promise<BlockValidation> {
    const state = await ensureState();
    const block = /^\d+$/.test(blockId)
      ? state.blocks.find((b) => b.index === Number(blockId))
      : state.blocks.find((b) => b.id === blockId);
    if (!block) throw new Error(`Block '${blockId}' not found.`);

    let expectedPrev = GENESIS_PREVIOUS_HASH;
    if (block.index > 0) {
      const prev = state.blocks.find((b) => b.index === block.index - 1);
      expectedPrev = prev ? prev.block_hash : '';
    }

    return validateSingleBlock(blockToCanonicalDict(state, block), {
      expectedIndex: block.index,
      expectedPreviousHash: expectedPrev,
      publicKeysByAddress: getPublicKeysByAddress(state),
    });
  },

  async mineBlock(transactionIds?: string[]): Promise<Block> {
    const state = await ensureState();
    const newBlock = await mineBlockInState(state, transactionIds);
    return blockToResponse(state, newBlock, true);
  },

  async validateBlockchain(): Promise<ChainValidation> {
    const state = await ensureState();
    return validateFullLiveChain(state);
  },

  // Attack Simulation Playground
  async getSimulationState(): Promise<{
    active: boolean;
    attack_type: string | null;
    attack_name: string | null;
    target_block_index: number | null;
    last_result: AttackSimulationResult | null;
  }> {
    return {
      active: sandbox.active,
      attack_type: sandbox.attack_type,
      attack_name: sandbox.attack_name,
      target_block_index: sandbox.target_block_index,
      last_result: sandbox.last_result ? deepClone(sandbox.last_result) : null,
    };
  },

  async runFakeTransactionAttack(payload: {
    sender_wallet_id?: string;
    receiver_wallet_id?: string;
    amount?: number;
    forged_signature?: string;
  }): Promise<AttackSimulationResult> {
    const state = await ensureState();
    const code = currentLang();
    const [sender, receiver] = resolveWalletPair(
      state,
      payload.sender_wallet_id,
      payload.receiver_wallet_id
    );
    const normalizedAmount = normalizeAmount(payload.amount ?? 50);
    const timestamp = utcNowIso();
    const nonce = sender.nonce_counter + 1;

    const { hash: txHash } = await computeTransactionHash({
      sender: sender.address,
      receiver: receiver.address,
      amount: normalizedAmount,
      timestamp,
      nonce,
    });
    const txId = deriveTransactionId(txHash);

    const fakeSig = payload.forged_signature?.trim()
      ? payload.forged_signature.trim()
      : `30440220${'11'.repeat(32)}0220${'22'.repeat(32)}`;

    const fakeTx: CanonicalBlockTx = {
      transaction_id: txId,
      sender: sender.address,
      receiver: receiver.address,
      amount: normalizedAmount,
      timestamp,
      nonce,
      transaction_hash: txHash,
      signature: fakeSig,
    };

    const verification = await validateTransactionRecord(fakeTx, sender.public_key_pem);
    const chainCopy = loadChainDicts(state);
    const pubMap = getPublicKeysByAddress(state);
    const chainVal = await validateChain(chainCopy, pubMap);

    const sigStatus = verification.signature_valid ? 'VALID' : 'INVALID';
    const detected = !verification.valid;

    const originalData = {
      claim: `Expected valid transaction signed by ${sender.name}'s SECP256R1 private key`,
      sender: sender.name,
      sender_address: sender.address,
      receiver: receiver.name,
      amount: normalizedAmount,
      nonce,
      signature_source: `Legitimate ${sender.name} Private Key (required)`,
    };
    const modifiedData = {
      sender: sender.name,
      sender_address: sender.address,
      receiver: receiver.name,
      amount: normalizedAmount,
      nonce,
      forged_signature: fakeSig,
      signature_source: 'Forged / Arbitrary DER Signature (no private key)',
    };

    const desc =
      code === 'id'
        ? 'Transaksi palsu dikirim dengan tanda tangan digital ECDSA yang tidak valid.'
        : 'Forged transaction submitted with an invalid ECDSA signature.';
    const attackResult =
      code === 'id'
        ? detected
          ? 'TERDETEKSI & DITOLAK: Tanda tangan ECDSA palsu gagal lolos verifikasi kriptografi terhadap public key pengirim.'
          : 'TIDAK TERDETEKSI: Verifikasi secara tak terduga berhasil.'
        : detected
          ? "DETECTED & REJECTED: Forged ECDSA signature failed cryptographic verification against sender's public key."
          : 'UNDETECTED: Verification unexpectedly succeeded.';
    const explanation =
      code === 'id'
        ? 'Penyerang membuat transaksi fiktif yang mengaku berasal dari pengirim lalu melampirkan tanda tangan DER palsu tanpa memiliki skalar private key d. Karena memecahkan Q = dG (ECDLP) tidak layak secara komputasi, penyerang mustahil menghasilkan pasangan (r, s) valid yang memenuhi persamaan verifikasi ECDSA u1·G + u2·Q = R. Transaksi ditolak sebelum dapat masuk ke dalam block mana pun.'
        : "An attacker fabricated a transaction claiming to originate from the sender and attached a forged DER signature without possessing the sender's private scalar d. Because solving Q = dG (ECDLP) is computationally infeasible, the attacker cannot produce a valid (r, s) pair satisfying the ECDSA verification equation u1*G + u2*Q = R. The transaction is rejected before it can enter any block.";

    const log = persistAttackLog(state, {
      attack_type: 'fake_transaction',
      attack_name: ATTACK_TITLES[code].fake_transaction,
      target_type: 'transaction',
      target_id: txId,
      description: desc,
      original_data: originalData,
      modified_data: modifiedData,
      original_hash: txHash,
      recalculated_hash: verification.recalculated_hash,
      signature_status: sigStatus,
      block_status: 'NOT_INCLUDED',
      blockchain_status: chainVal.status,
      expected_detection: true,
      detected,
      result: attackResult,
    });

    const response: AttackSimulationResult = {
      log_id: log.id,
      attack_type: log.attack_type,
      attack_name: log.attack_name,
      description: log.description,
      target_type: log.target_type,
      target_id: log.target_id,
      original_data: originalData,
      modified_data: modifiedData,
      original_hash: txHash,
      recalculated_hash: verification.recalculated_hash,
      signature_status: sigStatus,
      block_status: 'NOT_INCLUDED',
      blockchain_status: chainVal.status,
      expected_detection: true,
      detected,
      attack_result: attackResult,
      security_explanation: explanation,
      validation_details: {
        transaction_verification: verification,
        chain_validation: chainVal,
      },
      timestamp: log.timestamp,
    };

    sandbox.active = true;
    sandbox.attack_type = log.attack_type;
    sandbox.attack_name = log.attack_name;
    sandbox.target_tx = deepClone(fakeTx);
    sandbox.target_tx_public_key_pem = sender.public_key_pem;
    sandbox.target_block_index = null;
    sandbox.simulated_chain = deepClone(chainCopy);
    sandbox.public_keys_by_address = { ...pubMap };
    sandbox.last_result = deepClone(response);

    return response;
  },

  async runTransactionTamperingAttack(payload: {
    transaction_id?: string;
    tampered_amount?: number;
  }): Promise<AttackSimulationResult> {
    const state = await ensureState();
    const code = currentLang();

    let tx: StoredTransaction | undefined;
    if (payload.transaction_id) {
      tx = state.transactions.find((t) => t.id === payload.transaction_id);
      if (!tx) throw new Error(`Transaction '${payload.transaction_id}' not found.`);
    } else {
      tx = [...state.transactions]
        .filter((t) => t.signature !== null)
        .sort((a, b) => a.created_at.localeCompare(b.created_at))[0];
      if (!tx) {
        throw new Error(
          'No signed transaction available to tamper with. Create and sign one first.'
        );
      }
    }

    if (!tx.signature) {
      throw new Error('Target transaction must be signed before tampering simulation.');
    }

    const sender = findWallet(state, tx.sender_wallet_id)!;
    const receiver = findWallet(state, tx.receiver_wallet_id)!;

    let newAmount = normalizeAmount(payload.tampered_amount ?? 100);
    if (newAmount === tx.amount) {
      newAmount = normalizeAmount(Number(tx.amount) + 90);
    }

    const origDict = txToCanonicalDict(state, tx);
    const tamperedDict: CanonicalBlockTx = { ...origDict, amount: newAmount };
    const verification = await validateTransactionRecord(tamperedDict, sender.public_key_pem);

    const chainCopy = loadChainDicts(state);
    const pubMap = getPublicKeysByAddress(state);
    let targetBlockIdx: number | null = null;
    let blockStatus = 'NOT_MINED';

    for (const blk of chainCopy) {
      for (const btx of blk.transactions) {
        if (btx.transaction_id === tx.id) {
          btx.amount = newAmount;
          targetBlockIdx = blk.index;
        }
      }
    }

    const chainVal = await validateChain(chainCopy, pubMap);
    if (targetBlockIdx !== null) {
      const blkRes = chainVal.block_results.find((r) => r.index === targetBlockIdx);
      if (blkRes) blockStatus = blkRes.status;
    }

    const sigStatus = verification.signature_valid ? 'VALID' : 'INVALID';
    const detected = !verification.signature_valid && !verification.hash_valid;

    const originalData = {
      transaction_id: tx.id,
      sender: sender.name,
      receiver: receiver.name,
      amount: tx.amount,
      nonce: tx.nonce,
      timestamp: tx.timestamp,
      canonical_data: tx.canonical_data,
    };
    const modifiedData = {
      transaction_id: tx.id,
      sender: sender.name,
      receiver: receiver.name,
      amount: newAmount,
      nonce: tx.nonce,
      timestamp: tx.timestamp,
      canonical_data: verification.canonical_data,
    };

    const desc =
      code === 'id'
        ? `Mengubah jumlah transaksi dari ${tx.amount} menjadi ${newAmount} setelah penandatanganan ECDSA.`
        : `Modified transaction amount from ${tx.amount} to ${newAmount} after ECDSA signing.`;
    const attackResult =
      code === 'id'
        ? detected
          ? `TERDETEKSI & DITOLAK: Perubahan jumlah (${tx.amount} → ${newAmount}) mengubah digest SHA-256 dan menggagalkan verifikasi tanda tangan ECDSA.`
          : 'TIDAK TERDETEKSI: Transaksi yang dimanipulasi lolos verifikasi.'
        : detected
          ? `DETECTED & REJECTED: Modifying amount (${tx.amount} → ${newAmount}) changed the SHA-256 digest and invalidated the ECDSA signature.`
          : 'UNDETECTED: Tampered transaction passed verification.';
    const explanation =
      code === 'id'
        ? 'Meskipun penyerang berhasil mengubah angka jumlah transaksi pada payload simulasi, fungsi hash SHA-256 memiliki efek avalanche sehingga menghasilkan digest 256-bit yang sama sekali berbeda. Saat ECDSA memverifikasi tanda tangan asli terhadap payload kanonis yang sudah diubah memakai public key pengirim, verifikasi gagal secara deterministik. Manipulasi byte tidak menembus keamanan kriptografi.'
        : "Although the attacker successfully altered the transaction amount in the simulated payload, SHA-256 exhibits the avalanche effect—producing a completely different 256-bit digest. When ECDSA verifies the original signature against the modified canonical payload using the sender's public key, verification deterministically fails. Manipulation of bytes does NOT bypass cryptographic security.";

    const log = persistAttackLog(state, {
      attack_type: 'transaction_tampering',
      attack_name: ATTACK_TITLES[code].transaction_tampering,
      target_type: 'transaction',
      target_id: tx.id,
      description: desc,
      original_data: originalData,
      modified_data: modifiedData,
      original_hash: tx.transaction_hash,
      recalculated_hash: verification.recalculated_hash,
      signature_status: sigStatus,
      block_status: blockStatus,
      blockchain_status: chainVal.status,
      expected_detection: true,
      detected,
      result: attackResult,
    });

    const response: AttackSimulationResult = {
      log_id: log.id,
      attack_type: log.attack_type,
      attack_name: log.attack_name,
      description: log.description,
      target_type: log.target_type,
      target_id: log.target_id,
      original_data: originalData,
      modified_data: modifiedData,
      original_hash: tx.transaction_hash,
      recalculated_hash: verification.recalculated_hash,
      signature_status: sigStatus,
      block_status: blockStatus,
      blockchain_status: chainVal.status,
      expected_detection: true,
      detected,
      attack_result: attackResult,
      security_explanation: explanation,
      validation_details: {
        transaction_verification: verification,
        chain_validation: chainVal,
      },
      timestamp: log.timestamp,
    };

    sandbox.active = true;
    sandbox.attack_type = log.attack_type;
    sandbox.attack_name = log.attack_name;
    sandbox.target_tx = deepClone(tamperedDict);
    sandbox.target_tx_public_key_pem = sender.public_key_pem;
    sandbox.target_block_index = targetBlockIdx;
    sandbox.simulated_chain = deepClone(chainCopy);
    sandbox.public_keys_by_address = { ...pubMap };
    sandbox.last_result = deepClone(response);

    return response;
  },

  async runSenderImpersonationAttack(payload: {
    victim_wallet_id?: string;
    attacker_wallet_id?: string;
    receiver_wallet_id?: string;
    amount?: number;
  }): Promise<AttackSimulationResult> {
    const state = await ensureState();
    const code = currentLang();
    if (state.wallets.length < 3) {
      throw new Error(
        'At least three wallets (e.g., Alice, Bob, Charlie) are needed for impersonation simulation.'
      );
    }

    const victim = payload.victim_wallet_id
      ? findWallet(state, payload.victim_wallet_id)
      : findWalletByName(state, 'Alice') ?? state.wallets[0];
    if (!victim) throw new Error('Victim wallet not found.');

    let attacker: StoredWallet | undefined;
    if (payload.attacker_wallet_id) {
      attacker = findWallet(state, payload.attacker_wallet_id);
      if (!attacker) throw new Error('Attacker wallet not found.');
    } else {
      const charlie = findWalletByName(state, 'Charlie');
      attacker =
        charlie && charlie.id !== victim.id
          ? charlie
          : state.wallets.find((w) => w.id !== victim.id && !w.uses_custom_passphrase);
    }
    if (!attacker) throw new Error('Attacker wallet not found.');

    let receiver: StoredWallet | undefined;
    if (payload.receiver_wallet_id) {
      receiver = findWallet(state, payload.receiver_wallet_id);
      if (!receiver) throw new Error('Receiver wallet not found.');
    } else {
      const bob = findWalletByName(state, 'Bob');
      receiver =
        bob && bob.id !== victim.id && bob.id !== attacker.id
          ? bob
          : state.wallets.find((w) => w.id !== victim.id && w.id !== attacker.id) ?? attacker;
    }

    if (victim.id === attacker.id) {
      throw new Error('Victim and attacker wallets must be different.');
    }
    if (attacker.uses_custom_passphrase) {
      throw new Error('Choose a demo wallet without custom passphrase as the simulated attacker.');
    }

    const normalizedAmount = normalizeAmount(payload.amount ?? 75);
    const timestamp = utcNowIso();
    const nonce = victim.nonce_counter + 1;

    const { canonical, hash: txHash } = await computeTransactionHash({
      sender: victim.address,
      receiver: receiver.address,
      amount: normalizedAmount,
      timestamp,
      nonce,
    });
    const txId = deriveTransactionId(txHash);

    const attackerPk = await unlockPrivateKey(attacker);
    const impersonatedSig = await signCanonicalData(attackerPk, canonical);

    const impersonatedTx: CanonicalBlockTx = {
      transaction_id: txId,
      sender: victim.address,
      receiver: receiver.address,
      amount: normalizedAmount,
      timestamp,
      nonce,
      transaction_hash: txHash,
      signature: impersonatedSig,
    };

    const verification = await validateTransactionRecord(impersonatedTx, victim.public_key_pem);
    const chainCopy = loadChainDicts(state);
    const pubMap = getPublicKeysByAddress(state);
    const chainVal = await validateChain(chainCopy, pubMap);

    const sigStatus = verification.signature_valid ? 'VALID' : 'INVALID';
    const detected = !verification.signature_valid;

    const originalData = {
      claimed_sender: victim.name,
      claimed_sender_address: victim.address,
      expected_signing_key: `${victim.name}'s ECC Private Key`,
      verification_public_key: `${victim.name}'s ECC Public Key (Q = d_victim * G)`,
      receiver: receiver.name,
      amount: normalizedAmount,
    };
    const modifiedData = {
      claimed_sender: victim.name,
      actual_signer: attacker.name,
      actual_signing_key: `${attacker.name}'s ECC Private Key (d_attacker ≠ d_victim)`,
      receiver: receiver.name,
      amount: normalizedAmount,
      signature_der_hex: impersonatedSig,
    };

    const desc =
      code === 'id'
        ? `${attacker.name} mencoba menyamar sebagai ${victim.name} menggunakan private key milik ${attacker.name}.`
        : `${attacker.name} attempted to impersonate ${victim.name} using ${attacker.name}'s private key.`;
    const attackResult =
      code === 'id'
        ? detected
          ? `TERDETEKSI & DITOLAK: Tanda tangan yang dibuat oleh private key ${attacker.name} gagal diverifikasi menggunakan public key ${victim.name}.`
          : 'TIDAK TERDETEKSI: Tanda tangan impersonasi secara tak terduga lolos.'
        : detected
          ? `DETECTED & REJECTED: Signature produced by ${attacker.name}'s private key failed verification under ${victim.name}'s public key.`
          : 'UNDETECTED: Impersonated signature unexpectedly passed.';
    const explanation =
      code === 'id'
        ? `Meskipun ${attacker.name} menghasilkan tanda tangan ECDSA yang sah secara format, tanda tangan tersebut dibuat memakai skalar private key d_${attacker.name}. Karena transaksi mengklaim ${victim.name} sebagai pengirim, verifikator wajib memeriksa memakai public key Q_${victim.name} = d_${victim.name}·G. Karena Q_${victim.name} ≠ Q_${attacker.name}, autentikasi ECDSA langsung membuktikan penyamaran identitas dan menolak transaksi.`
        : `Even though ${attacker.name} created a mathematically well-formed ECDSA signature, it was generated using ${attacker.name}'s private scalar d_attacker. Because the transaction claims ${victim.name} as sender, the verifier checks it strictly against ${victim.name}'s public key Q_victim = d_victim * G. Since Q_victim ≠ Q_attacker, ECDSA authentication proves impersonation and rejects the transaction.`;

    const log = persistAttackLog(state, {
      attack_type: 'sender_impersonation',
      attack_name: ATTACK_TITLES[code].sender_impersonation,
      target_type: 'transaction',
      target_id: txId,
      description: desc,
      original_data: originalData,
      modified_data: modifiedData,
      original_hash: txHash,
      recalculated_hash: verification.recalculated_hash,
      signature_status: sigStatus,
      block_status: 'NOT_INCLUDED',
      blockchain_status: chainVal.status,
      expected_detection: true,
      detected,
      result: attackResult,
    });

    const response: AttackSimulationResult = {
      log_id: log.id,
      attack_type: log.attack_type,
      attack_name: log.attack_name,
      description: log.description,
      target_type: log.target_type,
      target_id: log.target_id,
      original_data: originalData,
      modified_data: modifiedData,
      original_hash: txHash,
      recalculated_hash: verification.recalculated_hash,
      signature_status: sigStatus,
      block_status: 'NOT_INCLUDED',
      blockchain_status: chainVal.status,
      expected_detection: true,
      detected,
      attack_result: attackResult,
      security_explanation: explanation,
      validation_details: {
        transaction_verification: verification,
        chain_validation: chainVal,
      },
      timestamp: log.timestamp,
    };

    sandbox.active = true;
    sandbox.attack_type = log.attack_type;
    sandbox.attack_name = log.attack_name;
    sandbox.target_tx = deepClone(impersonatedTx);
    sandbox.target_tx_public_key_pem = victim.public_key_pem;
    sandbox.target_block_index = null;
    sandbox.simulated_chain = deepClone(chainCopy);
    sandbox.public_keys_by_address = { ...pubMap };
    sandbox.last_result = deepClone(response);

    return response;
  },

  async runBlockTamperingAttack(payload: {
    block_index?: number;
    tampered_amount?: number;
  }): Promise<AttackSimulationResult> {
    const state = await ensureState();
    const code = currentLang();
    const chainCopy = loadChainDicts(state);
    const pubMap = getPublicKeysByAddress(state);

    const nonGenesis = chainCopy.filter((b) => b.index >= 1 && b.transactions.length > 0);
    if (nonGenesis.length === 0) {
      throw new Error('No mined non-genesis blocks with transactions available to tamper with.');
    }

    const target =
      payload.block_index !== undefined
        ? nonGenesis.find((b) => b.index === payload.block_index)
        : nonGenesis[0];
    if (!target) {
      throw new Error(`Block #${payload.block_index} with transactions not found.`);
    }

    const originalSnapshot = deepClone(target);
    const originalTx = deepClone(target.transactions[0]);
    let newAmount = normalizeAmount(payload.tampered_amount ?? 999);
    if (newAmount === originalTx.amount) {
      newAmount = normalizeAmount(Number(originalTx.amount) + 500);
    }

    target.transactions[0].amount = newAmount;

    const chainVal = await validateChain(chainCopy, pubMap);
    const blkRes = chainVal.block_results.find((r) => r.index === target.index)!;
    const txRes = blkRes.transaction_validations[0];

    const sigStatus = txRes.signature_valid ? 'VALID' : 'INVALID';
    const blockStatus = blkRes.status;
    const blockchainStatus = chainVal.status;
    const detected = !blkRes.checks.block_hash_valid && !chainVal.valid;

    const originalData = {
      block_index: originalSnapshot.index,
      stored_block_hash: originalSnapshot.block_hash,
      previous_hash: originalSnapshot.previous_hash,
      transaction_id: originalTx.transaction_id,
      transaction_amount: originalTx.amount,
    };
    const modifiedData = {
      block_index: target.index,
      stored_block_hash: target.block_hash,
      recalculated_block_hash: blkRes.recalculated_hash,
      previous_hash: target.previous_hash,
      transaction_id: originalTx.transaction_id,
      transaction_amount: newAmount,
    };

    const desc =
      code === 'id'
        ? `Mengubah jumlah transaksi ${originalTx.transaction_id} di dalam Block #${target.index} dari ${originalTx.amount} menjadi ${newAmount}.`
        : `Altered transaction ${originalTx.transaction_id} amount inside Block #${target.index} from ${originalTx.amount} to ${newAmount}.`;
    const attackResult =
      code === 'id'
        ? detected
          ? `TERDETEKSI & DITANDAI: Ketidaksesuaian hash pada Block #${target.index}! Hash SHA-256 hasil hitung ulang berbeda dengan block_hash tersimpan, dan tanda tangan ECDSA transaksi gagal.`
          : 'TIDAK TERDETEKSI: Manipulasi block tidak tertangkap.'
        : detected
          ? `DETECTED & FLAGGED: Block #${target.index} hash mismatch! Recalculated SHA-256 differs from stored block_hash, and transaction ECDSA signature failed.`
          : 'UNDETECTED: Block tampering was not caught.';
    const explanation =
      code === 'id'
        ? `Mengubah jumlah transaksi di dalam Block #${target.index} (${originalTx.amount} → ${newAmount}) langsung memutus dua lapisan perlindungan kriptografi sekaligus: (1) penghitungan ulang SHA-256 atas BlockData tidak lagi cocok dengan block_hash tersimpan (serta memutus keterkaitan ke block berikutnya), dan (2) tanda tangan ECDSA transaksi di dalamnya gagal diverifikasi dengan public key pengirim.`
        : `Modifying a transaction amount inside Block #${target.index} (${originalTx.amount} → ${newAmount}) breaks two independent layers of cryptographic protection simultaneously: (1) SHA-256 recalculation of BlockData no longer matches the stored block_hash (and breaks linkage to any subsequent block), and (2) the embedded transaction's ECDSA signature fails verification against the sender's public key.`;

    const log = persistAttackLog(state, {
      attack_type: 'block_tampering',
      attack_name: ATTACK_TITLES[code].block_tampering,
      target_type: 'block',
      target_id: `block_${target.index}`,
      description: desc,
      original_data: originalData,
      modified_data: modifiedData,
      original_hash: originalSnapshot.block_hash,
      recalculated_hash: blkRes.recalculated_hash,
      signature_status: sigStatus,
      block_status: blockStatus,
      blockchain_status: blockchainStatus,
      expected_detection: true,
      detected,
      result: attackResult,
    });

    const response: AttackSimulationResult = {
      log_id: log.id,
      attack_type: log.attack_type,
      attack_name: log.attack_name,
      description: log.description,
      target_type: log.target_type,
      target_id: log.target_id,
      original_data: originalData,
      modified_data: modifiedData,
      original_hash: originalSnapshot.block_hash,
      recalculated_hash: blkRes.recalculated_hash,
      signature_status: sigStatus,
      block_status: blockStatus,
      blockchain_status: blockchainStatus,
      expected_detection: true,
      detected,
      attack_result: attackResult,
      security_explanation: explanation,
      validation_details: {
        block_validation: blkRes,
        chain_validation: chainVal,
      },
      timestamp: log.timestamp,
    };

    sandbox.active = true;
    sandbox.attack_type = log.attack_type;
    sandbox.attack_name = log.attack_name;
    sandbox.target_tx = deepClone(target.transactions[0]);
    sandbox.target_tx_public_key_pem = pubMap[target.transactions[0].sender] ?? null;
    sandbox.target_block_index = target.index;
    sandbox.simulated_chain = deepClone(chainCopy);
    sandbox.public_keys_by_address = { ...pubMap };
    sandbox.last_result = deepClone(response);

    return response;
  },

  async runChainManipulationAttack(payload: {
    block_index?: number;
    fake_previous_hash?: string;
  }): Promise<AttackSimulationResult> {
    const state = await ensureState();
    const code = currentLang();
    const chainCopy = loadChainDicts(state);
    const pubMap = getPublicKeysByAddress(state);

    const nonGenesis = chainCopy.filter((b) => b.index >= 1);
    if (nonGenesis.length === 0) {
      throw new Error(
        'At least one non-genesis block is required for chain manipulation simulation.'
      );
    }

    const target =
      payload.block_index !== undefined
        ? nonGenesis.find((b) => b.index === payload.block_index)
        : nonGenesis[nonGenesis.length - 1];
    if (!target) throw new Error(`Block #${payload.block_index} not found.`);

    const originalPrevHash = target.previous_hash;
    const originalBlockHash = target.block_hash;

    let tamperedPrev: string;
    if (payload.fake_previous_hash && payload.fake_previous_hash.trim().length === 64) {
      tamperedPrev = payload.fake_previous_hash.trim().toLowerCase();
      if (tamperedPrev === originalPrevHash) {
        tamperedPrev = originalPrevHash !== 'f'.repeat(64) ? 'f'.repeat(64) : 'a'.repeat(64);
      }
    } else {
      tamperedPrev = 'deadbeef'.repeat(8);
    }

    target.previous_hash = tamperedPrev;

    const chainVal = await validateChain(chainCopy, pubMap);
    const blkRes = chainVal.block_results.find((r) => r.index === target.index)!;

    const sigStatus = blkRes.checks.transactions_valid ? 'VALID' : 'INVALID';
    const blockStatus = blkRes.status;
    const blockchainStatus = chainVal.status;
    const detected = !blkRes.checks.previous_hash_valid && !chainVal.valid;

    const originalData = {
      block_index: target.index,
      previous_hash: originalPrevHash,
      stored_block_hash: originalBlockHash,
    };
    const modifiedData = {
      block_index: target.index,
      previous_hash: tamperedPrev,
      stored_block_hash: target.block_hash,
      recalculated_block_hash: blkRes.recalculated_hash,
    };

    const desc =
      code === 'id'
        ? `Mengubah previous_hash pada Block #${target.index} untuk memutus hubungan rantai hash.`
        : `Modified previous_hash of Block #${target.index} to break chain linkage.`;
    const attackResult =
      code === 'id'
        ? detected
          ? `TERDETEKSI & DITANDAI: previous_hash pada Block #${target.index} tidak lagi terhubung ke Block #${target.index - 1}, dan hitung ulang block_hash gagal.`
          : 'TIDAK TERDETEKSI: Manipulasi rantai tidak terdeteksi.'
        : detected
          ? `DETECTED & FLAGGED: Block #${target.index} previous_hash no longer links to Block #${target.index - 1}, and block_hash recalculation failed.`
          : 'UNDETECTED: Chain manipulation was not detected.';
    const explanation =
      code === 'id'
        ? `Setiap block terikat pada pendahulunya melalui SHA-256 hash chaining (previous_hash = block_hash Block #${target.index - 1}). Walaupun transaksi di dalam Block #${target.index} masih memiliki tanda tangan ECDSA yang valid, perubahan pada previous_hash memutus tautan kriptografi ke Block #${target.index - 1} sekaligus menggagalkan block_hash SHA-256 Block itu sendiri. Hal ini membuktikan peran saling melengkapi antara ECDSA (autentikasi transaksi) dan SHA-256 chaining (integritas rantai).`
        : `Each block commits to its predecessor via SHA-256 hash chaining (previous_hash = Block #${target.index - 1}'s block_hash). Even though the transactions inside Block #${target.index} still carry valid ECDSA signatures, altering previous_hash breaks both the cryptographic link to Block #${target.index - 1} and Block #${target.index}'s own SHA-256 block_hash. This demonstrates why ECDSA (transaction authenticity) and SHA-256 chaining (ledger integrity) are complementary.`;

    const log = persistAttackLog(state, {
      attack_type: 'chain_manipulation',
      attack_name: ATTACK_TITLES[code].chain_manipulation,
      target_type: 'block',
      target_id: `block_${target.index}`,
      description: desc,
      original_data: originalData,
      modified_data: modifiedData,
      original_hash: originalBlockHash,
      recalculated_hash: blkRes.recalculated_hash,
      signature_status: sigStatus,
      block_status: blockStatus,
      blockchain_status: blockchainStatus,
      expected_detection: true,
      detected,
      result: attackResult,
    });

    const response: AttackSimulationResult = {
      log_id: log.id,
      attack_type: log.attack_type,
      attack_name: log.attack_name,
      description: log.description,
      target_type: log.target_type,
      target_id: log.target_id,
      original_data: originalData,
      modified_data: modifiedData,
      original_hash: originalBlockHash,
      recalculated_hash: blkRes.recalculated_hash,
      signature_status: sigStatus,
      block_status: blockStatus,
      blockchain_status: blockchainStatus,
      expected_detection: true,
      detected,
      attack_result: attackResult,
      security_explanation: explanation,
      validation_details: {
        block_validation: blkRes,
        chain_validation: chainVal,
      },
      timestamp: log.timestamp,
    };

    sandbox.active = true;
    sandbox.attack_type = log.attack_type;
    sandbox.attack_name = log.attack_name;
    sandbox.target_tx = target.transactions[0] ? deepClone(target.transactions[0]) : null;
    sandbox.target_tx_public_key_pem = target.transactions[0]
      ? pubMap[target.transactions[0].sender] ?? null
      : null;
    sandbox.target_block_index = target.index;
    sandbox.simulated_chain = deepClone(chainCopy);
    sandbox.public_keys_by_address = { ...pubMap };
    sandbox.last_result = deepClone(response);

    return response;
  },

  async verifySandboxTransaction(): Promise<Record<string, unknown>> {
    await ensureState();
    if (!sandbox.active || !sandbox.target_tx) {
      return {
        active: false,
        status: 'NO_ACTIVE_SIMULATION',
        message: 'No tampered transaction in active simulation. Run an attack first.',
      };
    }
    const res = await validateTransactionRecord(
      sandbox.target_tx,
      sandbox.target_tx_public_key_pem ?? undefined
    );
    return {
      active: true,
      attack_name: sandbox.attack_name,
      verification: res,
    };
  },

  async verifySandboxBlock(): Promise<Record<string, unknown>> {
    const state = await ensureState();
    if (!sandbox.active || !sandbox.simulated_chain) {
      const chain = loadChainDicts(state);
      const pubMap = getPublicKeysByAddress(state);
      const latest = chain[chain.length - 1];
      const expectedPrev =
        chain.length > 1 ? chain[chain.length - 2].block_hash : GENESIS_PREVIOUS_HASH;
      const res = await validateSingleBlock(latest, {
        expectedIndex: latest.index,
        expectedPreviousHash: expectedPrev,
        publicKeysByAddress: pubMap,
      });
      return { active: false, source: 'live_chain', block_validation: res };
    }

    const chain = sandbox.simulated_chain;
    const idx =
      sandbox.target_block_index !== null
        ? sandbox.target_block_index
        : chain[chain.length - 1].index;
    const target = chain.find((b) => b.index === idx)!;
    const expectedPrev = idx > 0 ? chain[idx - 1].block_hash : GENESIS_PREVIOUS_HASH;
    const res = await validateSingleBlock(target, {
      expectedIndex: idx,
      expectedPreviousHash: expectedPrev,
      publicKeysByAddress: sandbox.public_keys_by_address,
    });
    return {
      active: true,
      source: 'simulation_sandbox',
      attack_name: sandbox.attack_name,
      block_validation: res,
    };
  },

  async verifySandboxBlockchain(): Promise<Record<string, unknown>> {
    const state = await ensureState();
    if (!sandbox.active || !sandbox.simulated_chain) {
      const val = await validateFullLiveChain(state);
      return { active: false, source: 'live_chain', chain_validation: val };
    }
    const val = await validateChain(sandbox.simulated_chain, sandbox.public_keys_by_address);
    return {
      active: true,
      source: 'simulation_sandbox',
      attack_name: sandbox.attack_name,
      chain_validation: val,
    };
  },

  async resetAttackSimulation(clearLogs = false): Promise<{
    reset: boolean;
    logs_cleared: boolean;
    live_blockchain_status: string;
    live_blockchain_valid: boolean;
    message: string;
  }> {
    const state = await ensureState();
    const code = currentLang();
    resetSandboxMemory();
    if (clearLogs) {
      state.attack_logs = [];
      saveState(state);
    }
    const liveVal = await validateFullLiveChain(state);
    return {
      reset: true,
      logs_cleared: clearLogs,
      live_blockchain_status: liveVal.status,
      live_blockchain_valid: liveVal.valid,
      message:
        code === 'id'
          ? 'Sandbox simulasi berhasil direset. Integritas blockchain utama terverifikasi utuh.'
          : 'Simulation sandbox reset cleanly. Primary blockchain state is verified and intact.',
    };
  },

  // Security Analysis
  async getSecurityStatistics(): Promise<SecurityStatistics> {
    const state = await ensureState();
    const comparable = state.attack_logs.filter((l) => l.expected_detection);
    const totalAttacks = comparable.length;
    const detectedAttacks = comparable.filter((l) => l.detected).length;
    const undetectedAttacks = totalAttacks - detectedAttacks;
    const detectionRate =
      totalAttacks > 0 ? Math.round((detectedAttacks / totalAttacks) * 10000) / 100 : 0;

    const txs = state.transactions;
    const validTxs = txs.filter(
      (t) => t.status === 'VALID' || t.status === 'MINED' || t.status === 'SIGNED'
    ).length;
    const invalidTxs = txs.filter((t) => t.status === 'INVALID').length;
    const pendingTxs = txs.filter((t) => t.status === 'PENDING').length;

    const chainVal = await validateFullLiveChain(state);
    const tamperedBlocksSimulated = comparable.filter(
      (l) => l.attack_type === 'block_tampering' || l.attack_type === 'chain_manipulation'
    ).length;

    const typeLabels: Array<[string, string]> = [
      ['fake_transaction', 'Fake Transaction'],
      ['transaction_tampering', 'Transaction Tampering'],
      ['sender_impersonation', 'Sender Impersonation'],
      ['block_tampering', 'Block Tampering'],
      ['chain_manipulation', 'Chain Manipulation'],
    ];

    const byType = typeLabels.map(([key, label]) => {
      const subset = comparable.filter((l) => l.attack_type === key);
      const det = subset.filter((l) => l.detected).length;
      return {
        attack_type: key,
        label,
        total: subset.length,
        detected: det,
        rate: subset.length > 0 ? Math.round((det / subset.length) * 10000) / 100 : 0,
      };
    });

    return {
      total_attack_simulations: totalAttacks,
      detected_attacks: detectedAttacks,
      undetected_attacks: undetectedAttacks,
      attack_detection_rate: detectionRate,
      total_transactions: txs.length,
      valid_transactions: validTxs,
      invalid_transactions: invalidTxs,
      pending_transactions: pendingTxs,
      total_blocks: chainVal.total_blocks,
      tampered_blocks_simulated: tamperedBlocksSimulated,
      blockchain_status: chainVal.status,
      blockchain_valid: chainVal.valid,
      attacks_by_type: byType,
    };
  },

  async getAttackHistory(): Promise<AttackLog[]> {
    const state = await ensureState();
    return [...state.attack_logs]
      .sort((a, b) => b.timestamp.localeCompare(a.timestamp))
      .slice(0, 100);
  },
};
