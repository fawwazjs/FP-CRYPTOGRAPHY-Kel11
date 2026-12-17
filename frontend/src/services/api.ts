import { getActiveLanguage } from '../i18n/LanguageContext';
import { localEngine } from './localEngine';
import type {
  AttackLog,
  AttackSimulationResult,
  Block,
  BlockchainOverview,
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

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? '';

/**
 * Use the real browser-native Web Crypto engine when built for static hosting
 * (e.g., GitHub Pages) or when `VITE_STANDALONE_MODE=true` is explicitly enabled.
 * During local `npm run dev` (or when `VITE_API_BASE_URL` is set), calls go to FastAPI.
 */
export const IS_STANDALONE_MODE: boolean =
  import.meta.env.VITE_STANDALONE_MODE === 'true' ||
  (import.meta.env.PROD && !API_BASE);

function withLang(path: string): string {
  const lang = getActiveLanguage();
  const sep = path.includes('?') ? '&' : '?';
  return `${API_BASE}${path}${sep}lang=${lang}`;
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(withLang(path), {
    headers: {
      'Content-Type': 'application/json',
      ...(options?.headers ?? {}),
    },
    ...options,
  });

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const err = await res.json();
      if (typeof err.detail === 'string') {
        message = err.detail;
      } else if (Array.isArray(err.detail) && err.detail[0]?.msg) {
        message = err.detail[0].msg;
      }
    } catch {
      // ignore non-JSON error body
    }
    throw new Error(message);
  }

  return res.json() as Promise<T>;
}

const remoteApi = {
  // Dashboard & System
  getDashboard: () => request<DashboardData>('/api/dashboard'),
  getSystemInfo: () => request<SystemInfo>('/api/system/info'),
  resetDemo: () =>
    request<{ reset: boolean; message: string }>('/api/system/reset-demo', {
      method: 'POST',
    }),

  // Wallets
  listWallets: () => request<Wallet[]>('/api/wallets'),
  createWallet: (payload: { name: string; passphrase?: string }) =>
    request<Wallet>('/api/wallets', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getWalletPublicKey: (walletId: string) =>
    request<PublicKeyDetail>(`/api/wallets/${walletId}/public-key`),

  // Transactions
  listTransactions: () => request<Transaction[]>('/api/transactions'),
  getTransaction: (txId: string) => request<Transaction>(`/api/transactions/${txId}`),
  createTransaction: (payload: {
    sender_wallet_id: string;
    receiver_wallet_id: string;
    amount: number;
    auto_sign: boolean;
    passphrase?: string;
  }) =>
    request<Transaction>('/api/transactions', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  signTransaction: (txId: string, passphrase?: string) =>
    request<Transaction>(`/api/transactions/${txId}/sign`, {
      method: 'POST',
      body: JSON.stringify({ passphrase: passphrase || null }),
    }),
  verifyTransaction: (txId: string) =>
    request<TransactionVerification>(`/api/transactions/${txId}/verify`, {
      method: 'POST',
    }),

  // Blockchain
  getBlockchain: () => request<BlockchainOverview>('/api/blockchain'),
  listBlocks: () => request<Block[]>('/api/blockchain/blocks'),
  validateBlock: (blockId: string) =>
    request<BlockValidation>(`/api/blockchain/blocks/${blockId}/validate`, {
      method: 'POST',
    }),
  mineBlock: (transactionIds?: string[]) =>
    request<Block>('/api/blockchain/mine', {
      method: 'POST',
      body: JSON.stringify({ transaction_ids: transactionIds ?? null }),
    }),
  validateBlockchain: () =>
    request<ChainValidation>('/api/blockchain/validate', {
      method: 'POST',
    }),

  // Attack Simulation Playground
  getSimulationState: () =>
    request<{
      active: boolean;
      attack_type: string | null;
      attack_name: string | null;
      target_block_index: number | null;
      last_result: AttackSimulationResult | null;
    }>('/api/attacks/simulation-state'),

  runFakeTransactionAttack: (payload: {
    sender_wallet_id?: string;
    receiver_wallet_id?: string;
    amount?: number;
    forged_signature?: string;
  }) =>
    request<AttackSimulationResult>('/api/attacks/fake-transaction', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  runTransactionTamperingAttack: (payload: {
    transaction_id?: string;
    tampered_amount?: number;
  }) =>
    request<AttackSimulationResult>('/api/attacks/transaction-tampering', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  runSenderImpersonationAttack: (payload: {
    victim_wallet_id?: string;
    attacker_wallet_id?: string;
    receiver_wallet_id?: string;
    amount?: number;
  }) =>
    request<AttackSimulationResult>('/api/attacks/sender-impersonation', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  runBlockTamperingAttack: (payload: {
    block_index?: number;
    tampered_amount?: number;
  }) =>
    request<AttackSimulationResult>('/api/attacks/block-tampering', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  runChainManipulationAttack: (payload: {
    block_index?: number;
    fake_previous_hash?: string;
  }) =>
    request<AttackSimulationResult>('/api/attacks/chain-manipulation', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  verifySandboxTransaction: () =>
    request<Record<string, unknown>>('/api/attacks/verify-transaction', {
      method: 'POST',
    }),
  verifySandboxBlock: () =>
    request<Record<string, unknown>>('/api/attacks/verify-block', {
      method: 'POST',
    }),
  verifySandboxBlockchain: () =>
    request<Record<string, unknown>>('/api/attacks/verify-blockchain', {
      method: 'POST',
    }),
  resetAttackSimulation: (clearLogs = false) =>
    request<{
      reset: boolean;
      logs_cleared: boolean;
      live_blockchain_status: string;
      live_blockchain_valid: boolean;
      message: string;
    }>('/api/attacks/reset', {
      method: 'POST',
      body: JSON.stringify({ clear_logs: clearLogs }),
    }),

  // Security Analysis
  getSecurityStatistics: () => request<SecurityStatistics>('/api/security/statistics'),
  getAttackHistory: () => request<AttackLog[]>('/api/security/attack-history'),
};

export const api: typeof remoteApi = IS_STANDALONE_MODE ? localEngine : remoteApi;
