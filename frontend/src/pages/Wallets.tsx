import React, { useState } from 'react';
import { KeyRound, Plus, ShieldCheck, Lock, X, Eye } from 'lucide-react';
import type { PublicKeyDetail, Wallet } from '../types';
import { api } from '../services/api';
import { HashViewer } from '../components/layout/HashViewer';
import { StatusPill } from '../components/layout/StatusPill';
import { formatTimestamp } from '../utils/format';
import { useLanguage } from '../i18n/LanguageContext';

interface WalletsProps {
  wallets: Wallet[];
  onRefresh: () => Promise<void>;
}

export const Wallets: React.FC<WalletsProps> = ({ wallets, onRefresh }) => {
  const { t } = useLanguage();
  const wt = t.wallets;

  const [name, setName] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [selectedWallet, setSelectedWallet] = useState<Wallet | null>(null);
  const [pubDetail, setPubDetail] = useState<PublicKeyDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    if (!name.trim()) {
      setError(wt.nameRequired);
      return;
    }
    setCreating(true);
    try {
      const created = await api.createWallet({
        name: name.trim(),
        passphrase: passphrase.trim() ? passphrase.trim() : undefined,
      });
      setName('');
      setPassphrase('');
      setSuccess(wt.createdMsg(created.name));
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create wallet.');
    } finally {
      setCreating(false);
    }
  };

  const openWalletDetail = async (wallet: Wallet) => {
    setSelectedWallet(wallet);
    setPubDetail(null);
    setLoadingDetail(true);
    try {
      const detail = await api.getWalletPublicKey(wallet.id);
      setPubDetail(detail);
    } catch {
      // Fallback to wallet summary fields
    } finally {
      setLoadingDetail(false);
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <p className="text-xs font-mono uppercase tracking-widest text-[#868f97] mb-2">
          {wt.eyebrow}
        </p>
        <h1 className="fey-display text-3xl sm:text-4xl font-bold text-white">
          {wt.titlePrefix}
          <span className="text-[#479ffa]">{wt.titleAccent}</span>
          {wt.titleSuffix}
        </h1>
        <p className="mt-2 text-sm text-[#868f97] max-w-2xl">{wt.subtitle}</p>
      </div>

      {/* Create Wallet Card */}
      <div className="fey-card p-6">
        <div className="flex items-center gap-2.5 mb-4">
          <KeyRound className="h-4 w-4 text-[#ffa16c]" />
          <h2 className="text-base font-semibold text-white">{wt.createTitle}</h2>
        </div>

        <form onSubmit={handleCreate} className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
          <div>
            <label className="block text-xs text-[#868f97] mb-1.5">{wt.nameLabel}</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={wt.namePlaceholder}
              className="fey-input w-full px-3.5 py-2.5 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs text-[#868f97] mb-1.5">
              {wt.passLabel} <span className="text-[#525252]">{wt.passHint}</span>
            </label>
            <input
              type="password"
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
              placeholder={wt.passPlaceholder}
              className="fey-input w-full px-3.5 py-2.5 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={creating}
            className="fey-btn-primary px-5 py-2.5 text-xs inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            {creating ? wt.generatingBtn : wt.generateBtn}
          </button>
        </form>

        {error && (
          <div className="mt-4 rounded-xl bg-[#ef4444]/10 border border-[#ef4444]/30 px-4 py-2.5 text-xs text-[#f87171]">
            {error}
          </div>
        )}
        {success && (
          <div className="mt-4 rounded-xl bg-[#4ebe96]/10 border border-[#4ebe96]/30 px-4 py-2.5 text-xs text-[#4ebe96]">
            {success}
          </div>
        )}
      </div>

      {/* Wallet Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
        {wallets.map((w) => (
          <div
            key={w.id}
            className="fey-card p-5 flex flex-col justify-between hover:border-white/20 transition-colors"
          >
            <div>
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-full bg-[#131313] border border-white/15 flex items-center justify-center text-sm font-semibold text-white">
                    {w.name.slice(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <h3 className="text-base font-semibold text-white">{w.name}</h3>
                    <p className="text-[11px] font-mono text-[#868f97]">{w.curve}</p>
                  </div>
                </div>
                <StatusPill status={w.uses_custom_passphrase ? 'PROTECTED' : 'VAULT'} />
              </div>

              <div className="mt-4 space-y-2.5">
                <div className="fey-well p-3">
                  <div className="text-[10px] uppercase tracking-wider text-[#868f97] mb-1">
                    {wt.addressLabel}
                  </div>
                  <HashViewer value={w.address} compact />
                </div>

                <div className="fey-well p-3">
                  <div className="text-[10px] uppercase tracking-wider text-[#868f97] mb-1">
                    {wt.pubKeyCompressedLabel}
                  </div>
                  <HashViewer value={w.public_key_compressed_hex} compact />
                </div>

                <div className="flex items-center justify-between text-xs px-1 pt-1">
                  <span className="text-[#868f97] flex items-center gap-1.5">
                    <Lock className="h-3.5 w-3.5 text-[#4ebe96]" />
                    {wt.pkEncrypted}
                  </span>
                  <span className="font-mono text-[#cccccc]">Nonce: {w.nonce_counter}</span>
                </div>
              </div>
            </div>

            <div className="mt-5 pt-4 border-t border-white/[0.06] flex items-center justify-between">
              <span className="text-[11px] text-[#868f97]">{formatTimestamp(w.created_at)}</span>
              <button
                type="button"
                onClick={() => openWalletDetail(w)}
                className="fey-btn-ghost px-3.5 py-1.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Eye className="h-3.5 w-3.5" /> {wt.inspectKeyBtn}
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Wallet Public Key & Curve Inspector Modal */}
      {selectedWallet && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="fey-card w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-white/[0.07] pb-4">
              <div>
                <h3 className="text-lg font-semibold text-white">
                  {wt.modalTitle(selectedWallet.name)}
                </h3>
                <p className="text-xs text-[#868f97]">{wt.modalSub}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedWallet(null)}
                className="p-2 rounded-full text-[#868f97] hover:text-white hover:bg-white/5 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="rounded-xl bg-[#4ebe96]/10 border border-[#4ebe96]/30 p-4 flex items-start gap-3">
              <ShieldCheck className="h-5 w-5 text-[#4ebe96] shrink-0 mt-0.5" />
              <div className="text-xs space-y-1">
                <div className="font-semibold text-[#4ebe96]">{wt.securityBannerTitle}</div>
                <p className="text-[#cccccc] leading-relaxed">{wt.securityBannerBody}</p>
              </div>
            </div>

            <div className="space-y-3">
              <HashViewer label={wt.lblAddress} value={selectedWallet.address} />
              <HashViewer label={wt.lblQx} value={selectedWallet.public_key_x} />
              <HashViewer label={wt.lblQy} value={selectedWallet.public_key_y} />
              <HashViewer label={wt.lblUncompressed} value={selectedWallet.public_key_hex} />
              <HashViewer label={wt.lblPem} value={selectedWallet.public_key_pem} />
            </div>

            {loadingDetail ? (
              <p className="text-xs text-[#868f97]">{wt.loadingParams}</p>
            ) : (
              pubDetail && (
                <div className="fey-well p-4 space-y-2">
                  <div className="text-[11px] font-medium uppercase tracking-wider text-[#868f97]">
                    {wt.paramsTitle(pubDetail.curve_parameters.equation)}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-mono text-[#cccccc]">
                    <div>
                      {wt.fieldSize} {pubDetail.curve_parameters.field_bits} bit
                    </div>
                    <div>
                      {wt.securityLevel} {pubDetail.curve_parameters.security_level_bits}-bit (≈ RSA-
                      {pubDetail.curve_parameters.equivalent_rsa_bits})
                    </div>
                  </div>
                  <div className="text-[11px] font-mono text-[#868f97] break-all">
                    p = {pubDetail.curve_parameters.p}
                  </div>
                  <div className="text-[11px] font-mono text-[#868f97] break-all">
                    n = {pubDetail.curve_parameters.n}
                  </div>
                </div>
              )
            )}
          </div>
        </div>
      )}
    </div>
  );
};
