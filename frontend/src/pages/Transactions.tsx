import React, { useState } from 'react';
import {
  Send,
  PenTool,
  ShieldCheck,
  Pickaxe,
  Eye,
  X,
  ArrowRight,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import type { Transaction, TransactionVerification, Wallet } from '../types';
import { api } from '../services/api';
import { StatusPill } from '../components/layout/StatusPill';
import { HashViewer } from '../components/layout/HashViewer';
import { formatTimestamp } from '../utils/format';
import { useLanguage } from '../i18n/LanguageContext';

interface TransactionsProps {
  wallets: Wallet[];
  transactions: Transaction[];
  onRefresh: () => Promise<void>;
}

export const Transactions: React.FC<TransactionsProps> = ({
  wallets,
  transactions,
  onRefresh,
}) => {
  const { t, translateStatus } = useLanguage();
  const txT = t.transactions;

  const [senderId, setSenderId] = useState(wallets[0]?.id ?? '');
  const [receiverId, setReceiverId] = useState(wallets[1]?.id ?? '');
  const [amount, setAmount] = useState('10');
  const [autoSign, setAutoSign] = useState(false);
  const [passphrase, setPassphrase] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [mining, setMining] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const [inspectedTx, setInspectedTx] = useState<Transaction | null>(null);
  const [verifyResult, setVerifyResult] = useState<TransactionVerification | null>(null);
  const [signPassphrasePrompt, setSignPassphrasePrompt] = useState<Transaction | null>(null);
  const [signPassphraseInput, setSignPassphraseInput] = useState('');

  const effectiveSenderId = senderId || wallets[0]?.id || '';
  const effectiveReceiverId =
    receiverId || wallets.find((w) => w.id !== effectiveSenderId)?.id || '';
  const selectedSender = wallets.find((w) => w.id === effectiveSenderId);

  const readyToMineCount = transactions.filter(
    (item) => item.status === 'VALID' || item.status === 'SIGNED'
  ).length;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBanner(null);

    const parsed = Number(amount);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setError(txT.amountError);
      return;
    }

    setSubmitting(true);
    try {
      const created = await api.createTransaction({
        sender_wallet_id: effectiveSenderId,
        receiver_wallet_id: effectiveReceiverId,
        amount: parsed,
        auto_sign: autoSign,
        passphrase: passphrase.trim() || undefined,
      });
      setPassphrase('');
      setBanner(
        autoSign
          ? txT.createdAutoMsg(created.id, created.nonce)
          : txT.createdPendingMsg(created.id, created.nonce)
      );
      await onRefresh();
      setInspectedTx(created);
      setVerifyResult(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create transaction.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSign = async (tx: Transaction, providedPassphrase?: string) => {
    const senderWallet = wallets.find((w) => w.id === tx.sender_wallet_id);
    if (senderWallet?.uses_custom_passphrase && !providedPassphrase) {
      setSignPassphrasePrompt(tx);
      setSignPassphraseInput('');
      return;
    }

    setError(null);
    setBanner(null);
    setBusyId(tx.id);
    try {
      const signed = await api.signTransaction(tx.id, providedPassphrase);
      setSignPassphrasePrompt(null);
      setBanner(txT.signedMsg(signed.id, signed.sender_name));
      await onRefresh();
      if (inspectedTx?.id === tx.id) {
        setInspectedTx(signed);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Signing failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleVerify = async (tx: Transaction) => {
    setError(null);
    setBanner(null);
    setBusyId(tx.id);
    try {
      const res = await api.verifyTransaction(tx.id);
      setVerifyResult(res);
      setInspectedTx(tx);
      setBanner(res.reason);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setBusyId(null);
    }
  };

  const handleMineReady = async () => {
    setError(null);
    setBanner(null);
    setMining(true);
    try {
      const block = await api.mineBlock();
      setBanner(txT.minedMsg(block.index, block.transaction_count, block.block_hash.slice(0, 16)));
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Block creation failed.');
    } finally {
      setMining(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-mono uppercase tracking-widest text-[#868f97] mb-2">
            {txT.eyebrow}
          </p>
          <h1 className="fey-display text-3xl sm:text-4xl font-bold text-white">
            {txT.titlePrefix}
            <span className="text-[#4ebe96]">{txT.titleAccent}</span>
            {txT.titleSuffix}
          </h1>
          <p className="mt-2 text-sm text-[#868f97] max-w-2xl">{txT.subtitle}</p>
        </div>

        <button
          type="button"
          onClick={handleMineReady}
          disabled={mining || readyToMineCount === 0}
          className="fey-btn-primary px-5 py-2.5 text-xs inline-flex items-center gap-2 cursor-pointer disabled:opacity-40"
        >
          <Pickaxe className="h-4 w-4 text-[#4ebe96]" />
          {mining ? txT.creatingBlockBtn : txT.createBlockBtn(readyToMineCount)}
        </button>
      </div>

      {/* Create Transaction Form */}
      <div className="fey-card p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <Send className="h-4 w-4 text-[#479ffa]" />
            <h2 className="text-base font-semibold text-white">{txT.formTitle}</h2>
          </div>
          {selectedSender && (
            <span className="text-xs font-mono text-[#868f97]">
              {txT.nextNonce} #{selectedSender.nonce_counter + 1}
            </span>
          )}
        </div>

        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs text-[#868f97] mb-1.5">{txT.senderLabel}</label>
              <select
                value={effectiveSenderId}
                onChange={(e) => setSenderId(e.target.value)}
                className="fey-input w-full px-3.5 py-2.5 text-sm"
              >
                {wallets.map((w) => (
                  <option key={w.id} value={w.id} className="bg-[#131313]">
                    {w.name} ({w.address.slice(0, 10)}…)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs text-[#868f97] mb-1.5">{txT.receiverLabel}</label>
              <select
                value={effectiveReceiverId}
                onChange={(e) => setReceiverId(e.target.value)}
                className="fey-input w-full px-3.5 py-2.5 text-sm"
              >
                {wallets.map((w) => (
                  <option key={w.id} value={w.id} className="bg-[#131313]">
                    {w.name} ({w.address.slice(0, 10)}…)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs text-[#868f97] mb-1.5">{txT.amountLabel}</label>
              <input
                type="number"
                step="any"
                min="0.00000001"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="fey-input w-full px-3.5 py-2.5 text-sm font-mono"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
            <div className="flex flex-wrap items-center gap-4">
              <label className="inline-flex items-center gap-2 text-xs text-[#cccccc] cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoSign}
                  onChange={(e) => setAutoSign(e.target.checked)}
                  className="rounded border-white/20 bg-[#131313]"
                />
                {txT.autoSignLabel}
              </label>

              {autoSign && selectedSender?.uses_custom_passphrase && (
                <input
                  type="password"
                  value={passphrase}
                  onChange={(e) => setPassphrase(e.target.value)}
                  placeholder={txT.senderPassPlaceholder}
                  className="fey-input px-3 py-1.5 text-xs"
                />
              )}
            </div>

            <button
              type="submit"
              disabled={submitting || wallets.length < 2}
              className="fey-btn-primary px-6 py-2.5 text-xs inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40"
            >
              {submitting ? txT.submittingBtn : txT.submitBtn}
            </button>
          </div>
        </form>

        {error && (
          <div className="mt-4 rounded-xl bg-[#ef4444]/10 border border-[#ef4444]/30 px-4 py-2.5 text-xs text-[#f87171]">
            {error}
          </div>
        )}
        {banner && (
          <div className="mt-4 rounded-xl bg-[#4ebe96]/10 border border-[#4ebe96]/30 px-4 py-2.5 text-xs text-[#4ebe96]">
            {banner}
          </div>
        )}
      </div>

      {/* Transaction History Table */}
      <div className="fey-card p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-base font-semibold text-white">{txT.historyTitle}</h2>
            <p className="text-xs text-[#868f97]">{txT.historyDesc}</p>
          </div>
          <span className="text-xs font-mono text-[#868f97]">
            {transactions.length} {t.common.total}
          </span>
        </div>

        {transactions.length === 0 ? (
          <div className="fey-well p-8 text-center text-xs text-[#868f97]">{txT.emptyHistory}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/[0.07] text-[#868f97] uppercase text-[10px] tracking-wider">
                  <th className="pb-3 pr-4">{txT.colId}</th>
                  <th className="pb-3 pr-4">{txT.colRoute}</th>
                  <th className="pb-3 pr-4">{txT.colAmount}</th>
                  <th className="pb-3 pr-4">{txT.colNonce}</th>
                  <th className="pb-3 pr-4">{txT.colStatus}</th>
                  <th className="pb-3 pr-4">{txT.colBlock}</th>
                  <th className="pb-3 text-right">{txT.colActions}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {transactions.map((tx) => (
                  <tr key={tx.id} className="hover:bg-white/[0.02]">
                    <td className="py-3.5 pr-4">
                      <HashViewer value={tx.id} compact />
                    </td>
                    <td className="py-3.5 pr-4">
                      <div className="flex items-center gap-1.5 text-white font-medium">
                        <span>{tx.sender_name}</span>
                        <ArrowRight className="h-3 w-3 text-[#868f97]" />
                        <span>{tx.receiver_name}</span>
                      </div>
                    </td>
                    <td className="py-3.5 pr-4 font-mono text-[#4ebe96]">{tx.amount} TKN</td>
                    <td className="py-3.5 pr-4 font-mono text-[#cccccc]">#{tx.nonce}</td>
                    <td className="py-3.5 pr-4">
                      <StatusPill status={tx.status} />
                    </td>
                    <td className="py-3.5 pr-4 font-mono text-[#868f97]">
                      {tx.block_index !== null ? `#${tx.block_index}` : t.common.mempool}
                    </td>
                    <td className="py-3.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        {tx.status === 'PENDING' && (
                          <button
                            type="button"
                            disabled={busyId === tx.id}
                            onClick={() => handleSign(tx)}
                            className="fey-btn-ghost px-3 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <PenTool className="h-3 w-3 text-[#ffa16c]" /> {txT.signBtn}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyId === tx.id}
                          onClick={() => handleVerify(tx)}
                          className="fey-btn-ghost px-3 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <ShieldCheck className="h-3 w-3 text-[#4ebe96]" /> {txT.verifyBtn}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setInspectedTx(tx);
                            setVerifyResult(null);
                          }}
                          className="fey-btn-ghost px-3 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Eye className="h-3 w-3" /> {t.common.detail}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Custom Passphrase Modal for Signing */}
      {signPassphrasePrompt && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="fey-card w-full max-w-md p-6 space-y-4">
            <h3 className="text-base font-semibold text-white">
              {txT.unlockTitle(signPassphrasePrompt.sender_name)}
            </h3>
            <p className="text-xs text-[#868f97]">
              {txT.unlockDesc}{' '}
              <span className="font-mono text-white">{signPassphrasePrompt.id}</span>
            </p>
            <input
              type="password"
              value={signPassphraseInput}
              onChange={(e) => setSignPassphraseInput(e.target.value)}
              placeholder={txT.unlockPlaceholder}
              className="fey-input w-full px-3.5 py-2.5 text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setSignPassphrasePrompt(null)}
                className="fey-btn-ghost px-4 py-2 text-xs cursor-pointer"
              >
                {t.common.cancel}
              </button>
              <button
                type="button"
                onClick={() => handleSign(signPassphrasePrompt, signPassphraseInput)}
                className="fey-btn-primary px-5 py-2 text-xs cursor-pointer"
              >
                {txT.unlockConfirm}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 6-Stage Cryptographic Transaction Inspector Modal */}
      {inspectedTx && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="fey-card w-full max-w-3xl max-h-[90vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-start justify-between gap-4 border-b border-white/[0.07] pb-4">
              <div>
                <div className="flex items-center gap-2.5">
                  <h3 className="text-lg font-semibold text-white">{txT.inspectorTitle}</h3>
                  <StatusPill status={inspectedTx.status} />
                </div>
                <p className="text-xs text-[#868f97] mt-1">
                  {inspectedTx.sender_name} → {inspectedTx.receiver_name} · {inspectedTx.amount} TKN
                  · {formatTimestamp(inspectedTx.timestamp)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectedTx(null)}
                className="p-2 rounded-full text-[#868f97] hover:text-white hover:bg-white/5 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {verifyResult && (
              <div
                className={`rounded-xl p-4 border flex items-start gap-3 ${
                  verifyResult.valid
                    ? 'bg-[#4ebe96]/10 border-[#4ebe96]/40 text-[#4ebe96]'
                    : 'bg-[#ef4444]/10 border-[#ef4444]/40 text-[#f87171]'
                }`}
              >
                {verifyResult.valid ? (
                  <CheckCircle2 className="h-5 w-5 shrink-0 mt-0.5" />
                ) : (
                  <XCircle className="h-5 w-5 shrink-0 mt-0.5" />
                )}
                <div className="text-xs space-y-1">
                  <div className="font-semibold uppercase tracking-wider">
                    {txT.verifyResultPrefix} {translateStatus(verifyResult.status)}
                  </div>
                  <p className="text-[#e6e6e6]">{verifyResult.reason}</p>
                </div>
              </div>
            )}

            <div className="space-y-3">
              <HashViewer
                label={txT.stage1}
                value={JSON.stringify(inspectedTx.original_data, null, 2)}
              />
              <HashViewer label={txT.stage2} value={inspectedTx.canonical_data} />
              <HashViewer
                label={txT.stage3}
                value={inspectedTx.transaction_hash}
                highlight="valid"
              />
              <HashViewer
                label={txT.stage4(inspectedTx.sender_name)}
                value={inspectedTx.sender_public_key_pem}
              />
              <HashViewer
                label={txT.stage5}
                value={inspectedTx.signature ?? txT.unsignedNotice}
                highlight={inspectedTx.signature ? 'default' : 'ember'}
              />
              {inspectedTx.signature_r && inspectedTx.signature_s && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <HashViewer label={txT.scalarR} value={inspectedTx.signature_r} />
                  <HashViewer label={txT.scalarS} value={inspectedTx.signature_s} />
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2 border-t border-white/[0.07]">
              {inspectedTx.status === 'PENDING' && (
                <button
                  type="button"
                  onClick={() => handleSign(inspectedTx)}
                  className="fey-btn-ghost px-4 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <PenTool className="h-3.5 w-3.5 text-[#ffa16c]" /> {txT.signWithPkBtn}
                </button>
              )}
              <button
                type="button"
                onClick={() => handleVerify(inspectedTx)}
                className="fey-btn-primary px-5 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-[#4ebe96]" /> {txT.runVerifyBtn}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
