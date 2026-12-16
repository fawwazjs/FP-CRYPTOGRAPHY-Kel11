export interface CurveParameters {
  name: string;
  equation: string;
  field_bits: number;
  p: string;
  a: string;
  b: string;
  Gx: string;
  Gy: string;
  n: string;
  h: number;
  security_level_bits: number;
  equivalent_rsa_bits: number;
}

export interface Wallet {
  id: string;
  name: string;
  address: string;
  curve: string;
  public_key_pem: string;
  public_key_hex: string;
  public_key_compressed_hex: string;
  public_key_x: string;
  public_key_y: string;
  uses_custom_passphrase: boolean;
  private_key_storage: string;
  nonce_counter: number;
  created_at: string;
}

export interface PublicKeyDetail {
  wallet_id: string;
  name: string;
  address: string;
  curve: string;
  public_key_pem: string;
  public_key_hex: string;
  public_key_compressed_hex: string;
  public_key_x: string;
  public_key_y: string;
  curve_parameters: CurveParameters;
}

export interface Transaction {
  id: string;
  sender_wallet_id: string;
  sender_name: string;
  sender_address: string;
  sender_public_key_pem: string;
  sender_public_key_hex: string;
  receiver_wallet_id: string;
  receiver_name: string;
  receiver_address: string;
  amount: string;
  timestamp: string;
  nonce: number;
  original_data: Record<string, unknown>;
  canonical_data: string;
  transaction_hash: string;
  signature: string | null;
  signature_r: string | null;
  signature_s: string | null;
  status: 'PENDING' | 'SIGNED' | 'VALID' | 'INVALID' | 'MINED' | string;
  block_index: number | null;
  created_at: string;
}

export interface TransactionVerification {
  transaction_id: string;
  valid: boolean;
  status: string;
  hash_valid: boolean;
  signature_valid: boolean;
  stored_hash: string;
  recalculated_hash: string | null;
  canonical_data: string | null;
  sender_public_key_pem: string;
  signature: string | null;
  signature_r: string | null;
  signature_s: string | null;
  reason: string;
}

export interface BlockTransactionSummary {
  transaction_id: string;
  sender_wallet_id: string;
  sender_name: string;
  sender: string;
  receiver_wallet_id: string;
  receiver_name: string;
  receiver: string;
  amount: string;
  timestamp: string;
  nonce: number;
  transaction_hash: string;
  signature: string | null;
  status: string;
}

export interface Block {
  id: string;
  index: number;
  timestamp: string;
  previous_hash: string;
  block_hash: string;
  transaction_count: number;
  transactions: BlockTransactionSummary[];
  valid: boolean;
  validation_status: string;
  created_at: string;
}

export interface BlockValidation {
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

export interface ChainValidation {
  valid: boolean;
  status: string;
  total_blocks: number;
  valid_blocks: number;
  invalid_blocks: number;
  block_results: BlockValidation[];
  errors: string[];
}

export interface BlockchainOverview {
  chain_length: number;
  valid: boolean;
  status: string;
  blocks: Block[];
  validation: ChainValidation;
}

export interface AttackSimulationResult {
  log_id: string;
  attack_type: string;
  attack_name: string;
  description: string;
  target_type: string;
  target_id: string;
  original_data: Record<string, unknown>;
  modified_data: Record<string, unknown>;
  original_hash: string | null;
  recalculated_hash: string | null;
  signature_status: string;
  block_status: string;
  blockchain_status: string;
  expected_detection: boolean;
  detected: boolean;
  attack_result: string;
  security_explanation: string;
  validation_details: Record<string, unknown>;
  timestamp: string;
}

export interface AttackLog {
  id: string;
  attack_type: string;
  attack_name: string;
  target_type: string;
  target_id: string;
  description: string;
  original_data: Record<string, unknown>;
  modified_data: Record<string, unknown>;
  original_hash: string | null;
  recalculated_hash: string | null;
  signature_status: string;
  block_status: string;
  blockchain_status: string;
  expected_detection: boolean;
  detected: boolean;
  result: string;
  timestamp: string;
}

export interface SecurityStatistics {
  total_attack_simulations: number;
  detected_attacks: number;
  undetected_attacks: number;
  attack_detection_rate: number;
  total_transactions: number;
  valid_transactions: number;
  invalid_transactions: number;
  pending_transactions: number;
  total_blocks: number;
  tampered_blocks_simulated: number;
  blockchain_status: string;
  blockchain_valid: boolean;
  attacks_by_type: Array<{
    attack_type: string;
    label: string;
    total: number;
    detected: number;
    rate: number;
  }>;
}

export interface DashboardData {
  metrics: {
    total_wallets: number;
    total_transactions: number;
    total_blocks: number;
    valid_transactions: number;
    invalid_transactions: number;
    pending_transactions: number;
    blockchain_status: string;
    blockchain_valid: boolean;
    total_attacks: number;
    detected_attacks: number;
    attack_detection_rate: number;
  };
  charts: {
    block_growth: Array<{
      block: string;
      index: number;
      transactions: number;
      cumulative_txs: number;
    }>;
    transaction_status: Array<{
      name: string;
      value: number;
      color: string;
    }>;
    attacks_by_type: Array<{
      attack_type: string;
      label: string;
      total: number;
      detected: number;
      rate: number;
    }>;
  };
  recent_transactions: Transaction[];
  recent_blocks: Block[];
  recent_attacks: AttackLog[];
}

export interface SystemInfo {
  app_name: string;
  version: string;
  cryptography: {
    curve: CurveParameters;
    signature_algorithm: string;
    hashing_algorithm: string;
    private_key_encryption: string;
    canonical_serialization: string;
  };
  limitations: string[];
}

export type PageId =
  | 'dashboard'
  | 'wallets'
  | 'transactions'
  | 'explorer'
  | 'playground'
  | 'security'
  | 'settings';
