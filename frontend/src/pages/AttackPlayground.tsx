import React, { useState } from 'react';
import {
  ShieldAlert,
  Play,
  RotateCcw,
  ShieldCheck,
  FileCheck2,
  Blocks,
  Link2,
  AlertTriangle,
  CheckCircle2,
  Info,
} from 'lucide-react';
import type { AttackSimulationResult, Block, Transaction, Wallet } from '../types';
import { api } from '../services/api';
import { StatusPill } from '../components/layout/StatusPill';
import { HashViewer } from '../components/layout/HashViewer';
import { useLanguage } from '../i18n/LanguageContext';

interface AttackPlaygroundProps {
  wallets: Wallet[];
  transactions: Transaction[];
  blocks: Block[];
  onRefresh: () => Promise<void>;
}

type AttackId =
  | 'fake_transaction'
  | 'transaction_tampering'
  | 'sender_impersonation'
  | 'block_tampering'
  | 'chain_manipulation';

export const AttackPlayground: React.FC<AttackPlaygroundProps> = ({
  wallets,
  transactions,
  blocks,
  onRefresh,
}) => {
  const { t } = useLanguage();
  const pg = t.playground;

  const [selectedAttack, setSelectedAttack] = useState<AttackId>('transaction_tampering');
  const [running, setRunning] = useState(false);
  const [verifyingStep, setVerifyingStep] = useState<string | null>(null);
  const [result, setResult] = useState<AttackSimulationResult | null>(null);
  const [liveVerifyOutput, setLiveVerifyOutput] = useState<{
    title: string;
    payload: Record<string, unknown>;
  } | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const signedTxs = transactions.filter((item) => Boolean(item.signature));
  const nonGenesisBlocks = blocks.filter((b) => b.index >= 1);

  const [targetTxId, setTargetTxId] = useState('');
  const [targetBlockIndex, setTargetBlockIndex] = useState<string>('');
  const [tamperedAmount, setTamperedAmount] = useState('100');
  const [victimId, setVictimId] = useState('');
  const [attackerId, setAttackerId] = useState('');
  const [fakePrevHash, setFakePrevHash] = useState('');

  const effectiveTxId = targetTxId || signedTxs[0]?.id || '';
  const effectiveBlockIdx =
    targetBlockIndex !== ''
      ? Number(targetBlockIndex)
      : nonGenesisBlocks[0]?.index ?? 1;

  const activeMeta = pg.catalog.find((a) => a.id === selectedAttack)!;

  const handleRunAttack = async () => {
    setError(null);
    setBanner(null);
    setLiveVerifyOutput(null);
    setRunning(true);
    try {
      let res: AttackSimulationResult;
      const amt = Number(tamperedAmount) || 100;

      if (selectedAttack === 'fake_transaction') {
        res = await api.runFakeTransactionAttack({
          sender_wallet_id: victimId || undefined,
          amount: amt,
        });
      } else if (selectedAttack === 'transaction_tampering') {
        res = await api.runTransactionTamperingAttack({
          transaction_id: effectiveTxId || undefined,
          tampered_amount: amt,
        });
      } else if (selectedAttack === 'sender_impersonation') {
        res = await api.runSenderImpersonationAttack({
          victim_wallet_id: victimId || undefined,
          attacker_wallet_id: attackerId || undefined,
          amount: amt,
        });
      } else if (selectedAttack === 'block_tampering') {
        res = await api.runBlockTamperingAttack({
          block_index: effectiveBlockIdx,
          tampered_amount: amt,
        });
      } else {
        res = await api.runChainManipulationAttack({
          block_index: effectiveBlockIdx,
          fake_previous_hash: fakePrevHash.trim() || undefined,
        });
      }

      setResult(res);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Simulation failed.');
    } finally {
      setRunning(false);
    }
  };

  const handleVerifySandboxTx = async () => {
    setVerifyingStep('tx');
    setError(null);
    try {
      const out = await api.verifySandboxTransaction();
      setLiveVerifyOutput({ title: pg.liveVerifyTitleTx, payload: out });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setVerifyingStep(null);
    }
  };

  const handleVerifySandboxBlock = async () => {
    setVerifyingStep('block');
    setError(null);
    try {
      const out = await api.verifySandboxBlock();
      setLiveVerifyOutput({ title: pg.liveVerifyTitleBlock, payload: out });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Block verification failed.');
    } finally {
      setVerifyingStep(null);
    }
  };

  const handleVerifySandboxChain = async () => {
    setVerifyingStep('chain');
    setError(null);
    try {
      const out = await api.verifySandboxBlockchain();
      setLiveVerifyOutput({ title: pg.liveVerifyTitleChain, payload: out });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chain verification failed.');
    } finally {
      setVerifyingStep(null);
    }
  };

  const handleReset = async () => {
    setVerifyingStep('reset');
    setError(null);
    try {
      const res = await api.resetAttackSimulation(false);
      setResult(null);
      setLiveVerifyOutput(null);
      setBanner(res.message);
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reset failed.');
    } finally {
      setVerifyingStep(null);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-mono uppercase tracking-widest text-[#ffa16c] mb-2">
            {pg.eyebrow}
          </p>
          <h1 className="fey-display text-3xl sm:text-4xl font-bold text-white">
            {pg.titlePrefix}
            <span className="text-[#ffa16c]">{pg.titleAccent}</span>
            {pg.titleSuffix}
          </h1>
          <p className="mt-2 text-sm text-[#868f97] max-w-2xl">{pg.subtitle}</p>
        </div>

        <button
          type="button"
          onClick={handleReset}
          disabled={verifyingStep === 'reset'}
          className="fey-btn-ghost px-4 py-2.5 text-xs inline-flex items-center gap-2 cursor-pointer"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          {pg.resetBtn}
        </button>
      </div>

      {/* Attack Selector Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {pg.catalog.map((atk) => {
          const active = selectedAttack === atk.id;
          return (
            <button
              key={atk.id}
              type="button"
              onClick={() => {
                setSelectedAttack(atk.id);
                setError(null);
              }}
              className={`text-left rounded-2xl p-4 border transition-all cursor-pointer ${
                active
                  ? 'bg-[#191919] border-[#ffa16c] shadow-[0_0_24px_rgba(255,161,108,0.14)]'
                  : 'bg-[#131313] border-white/[0.07] hover:border-white/25'
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <span className="font-mono text-[10px] text-[#ffa16c]">{atk.code}</span>
                <span className="text-[10px] text-[#868f97]">{atk.layer}</span>
              </div>
              <div className="text-sm font-semibold text-white">{atk.title}</div>
              <p className="mt-1.5 text-[11px] text-[#868f97] leading-relaxed">{atk.shortDesc}</p>
            </button>
          );
        })}
      </div>

      {/* Configuration & Action Bar */}
      <div className="fey-card p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/[0.07] pb-4">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="h-4 w-4 text-[#ffa16c]" />
            <h2 className="text-base font-semibold text-white">
              {pg.configurePrefix} {activeMeta.code} — {activeMeta.title}
            </h2>
          </div>
          <span className="text-xs text-[#868f97]">
            {pg.expectedPrefix} <span className="text-[#4ebe96]">{activeMeta.expected}</span>
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {selectedAttack === 'fake_transaction' && (
            <>
              <div>
                <label className="block text-xs text-[#868f97] mb-1.5">{pg.claimedSender}</label>
                <select
                  value={victimId}
                  onChange={(e) => setVictimId(e.target.value)}
                  className="fey-input w-full px-3.5 py-2.5 text-sm"
                >
                  <option value="" className="bg-[#131313]">
                    {pg.defaultAlice}
                  </option>
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id} className="bg-[#131313]">
                      {w.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-[#868f97] mb-1.5">{pg.forgedAmount}</label>
                <input
                  type="number"
                  value={tamperedAmount}
                  onChange={(e) => setTamperedAmount(e.target.value)}
                  className="fey-input w-full px-3.5 py-2.5 text-sm font-mono"
                />
              </div>
            </>
          )}

          {selectedAttack === 'transaction_tampering' && (
            <>
              <div className="md:col-span-2">
                <label className="block text-xs text-[#868f97] mb-1.5">{pg.targetSignedTx}</label>
                <select
                  value={effectiveTxId}
                  onChange={(e) => setTargetTxId(e.target.value)}
                  className="fey-input w-full px-3.5 py-2.5 text-sm font-mono"
                >
                  {signedTxs.map((item) => (
                    <option key={item.id} value={item.id} className="bg-[#131313]">
                      {item.id} ({item.sender_name} → {item.receiver_name}: {item.amount} TKN)
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-[#868f97] mb-1.5">{pg.tamperedAmount}</label>
                <input
                  type="number"
                  value={tamperedAmount}
                  onChange={(e) => setTamperedAmount(e.target.value)}
                  className="fey-input w-full px-3.5 py-2.5 text-sm font-mono"
                />
              </div>
            </>
          )}

          {selectedAttack === 'sender_impersonation' && (
            <>
              <div>
                <label className="block text-xs text-[#868f97] mb-1.5">{pg.victimLabel}</label>
                <select
                  value={victimId}
                  onChange={(e) => setVictimId(e.target.value)}
                  className="fey-input w-full px-3.5 py-2.5 text-sm"
                >
                  <option value="" className="bg-[#131313]">
                    {pg.defaultAlice}
                  </option>
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id} className="bg-[#131313]">
                      {w.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-[#868f97] mb-1.5">{pg.attackerLabel}</label>
                <select
                  value={attackerId}
                  onChange={(e) => setAttackerId(e.target.value)}
                  className="fey-input w-full px-3.5 py-2.5 text-sm"
                >
                  <option value="" className="bg-[#131313]">
                    {pg.defaultCharlie}
                  </option>
                  {wallets
                    .filter((w) => !w.uses_custom_passphrase)
                    .map((w) => (
                      <option key={w.id} value={w.id} className="bg-[#131313]">
                        {w.name}
                      </option>
                    ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-[#868f97] mb-1.5">{pg.amountLabel}</label>
                <input
                  type="number"
                  value={tamperedAmount}
                  onChange={(e) => setTamperedAmount(e.target.value)}
                  className="fey-input w-full px-3.5 py-2.5 text-sm font-mono"
                />
              </div>
            </>
          )}

          {selectedAttack === 'block_tampering' && (
            <>
              <div>
                <label className="block text-xs text-[#868f97] mb-1.5">{pg.targetBlock}</label>
                <select
                  value={String(effectiveBlockIdx)}
                  onChange={(e) => setTargetBlockIndex(e.target.value)}
                  className="fey-input w-full px-3.5 py-2.5 text-sm font-mono"
                >
                  {nonGenesisBlocks.map((b) => (
                    <option key={b.id} value={String(b.index)} className="bg-[#131313]">
                      Block #{b.index} ({b.transaction_count} {t.common.txSuffix})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-[#868f97] mb-1.5">
                  {pg.tamperedTxAmount}
                </label>
                <input
                  type="number"
                  value={tamperedAmount}
                  onChange={(e) => setTamperedAmount(e.target.value)}
                  className="fey-input w-full px-3.5 py-2.5 text-sm font-mono"
                />
              </div>
            </>
          )}

          {selectedAttack === 'chain_manipulation' && (
            <>
              <div>
                <label className="block text-xs text-[#868f97] mb-1.5">{pg.targetBlock}</label>
                <select
                  value={String(effectiveBlockIdx)}
                  onChange={(e) => setTargetBlockIndex(e.target.value)}
                  className="fey-input w-full px-3.5 py-2.5 text-sm font-mono"
                >
                  {nonGenesisBlocks.map((b) => (
                    <option key={b.id} value={String(b.index)} className="bg-[#131313]">
                      Block #{b.index}
                    </option>
                  ))}
                </select>
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs text-[#868f97] mb-1.5">
                  {pg.fakePrevHash} <span className="text-[#525252]">{pg.fakePrevHashHint}</span>
                </label>
                <input
                  type="text"
                  value={fakePrevHash}
                  onChange={(e) => setFakePrevHash(e.target.value)}
                  placeholder={pg.fakePrevHashPlaceholder}
                  className="fey-input w-full px-3.5 py-2.5 text-sm font-mono"
                />
              </div>
            </>
          )}
        </div>

        {/* All 5 Required Control Buttons */}
        <div className="flex flex-wrap items-center gap-2.5 pt-2">
          <button
            type="button"
            onClick={handleRunAttack}
            disabled={running}
            className="fey-btn-primary px-5 py-2.5 text-xs inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5 text-[#ffa16c]" />
            {running ? pg.runningAttackBtn : pg.runAttackBtn}
          </button>

          <button
            type="button"
            onClick={handleVerifySandboxTx}
            disabled={verifyingStep !== null}
            className="fey-btn-ghost px-4 py-2.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
          >
            <FileCheck2 className="h-3.5 w-3.5 text-[#479ffa]" />
            {pg.verifyTxBtn}
          </button>

          <button
            type="button"
            onClick={handleVerifySandboxBlock}
            disabled={verifyingStep !== null}
            className="fey-btn-ghost px-4 py-2.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Blocks className="h-3.5 w-3.5 text-[#479ffa]" />
            {pg.verifyBlockBtn}
          </button>

          <button
            type="button"
            onClick={handleVerifySandboxChain}
            disabled={verifyingStep !== null}
            className="fey-btn-ghost px-4 py-2.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Link2 className="h-3.5 w-3.5 text-[#4ebe96]" />
            {pg.verifyChainBtn}
          </button>

          <button
            type="button"
            onClick={handleReset}
            disabled={verifyingStep !== null}
            className="fey-btn-ghost px-4 py-2.5 text-xs inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {pg.resetBtn}
          </button>
        </div>

        {error && (
          <div className="rounded-xl bg-[#ef4444]/10 border border-[#ef4444]/30 px-4 py-2.5 text-xs text-[#f87171]">
            {error}
          </div>
        )}
        {banner && (
          <div className="rounded-xl bg-[#4ebe96]/10 border border-[#4ebe96]/30 px-4 py-2.5 text-xs text-[#4ebe96]">
            {banner}
          </div>
        )}
      </div>

      {/* Before vs After Cryptographic Comparison */}
      {result && (
        <div className="fey-card p-6 space-y-6 border border-[#ffa16c]/30">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/[0.07] pb-5">
            <div>
              <div className="flex items-center gap-2.5">
                <h3 className="text-lg font-semibold text-white">{result.attack_name}</h3>
                <StatusPill status={result.detected ? 'DETECTED' : 'UNDETECTED'} size="md" />
              </div>
              <p className="text-xs text-[#868f97] mt-1">
                Target: <span className="font-mono text-[#cccccc]">{result.target_id}</span> (
                {result.target_type}) — {result.description}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="fey-well px-3.5 py-2 text-center">
                <div className="text-[10px] uppercase text-[#868f97] mb-1">{pg.ecdsaLabel}</div>
                <StatusPill status={result.signature_status} />
              </div>
              <div className="fey-well px-3.5 py-2 text-center">
                <div className="text-[10px] uppercase text-[#868f97] mb-1">
                  {pg.blockStatusLabel}
                </div>
                <StatusPill status={result.block_status} />
              </div>
              <div className="fey-well px-3.5 py-2 text-center">
                <div className="text-[10px] uppercase text-[#868f97] mb-1">
                  {pg.chainStatusLabel}
                </div>
                <StatusPill status={result.blockchain_status} />
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-[#4ebe96]/10 border border-[#4ebe96]/35 p-4 flex items-start gap-3">
            <CheckCircle2 className="h-5 w-5 text-[#4ebe96] shrink-0 mt-0.5" />
            <div className="text-xs space-y-1">
              <div className="font-semibold text-[#4ebe96] uppercase tracking-wider">
                {pg.outcomeTitle}
              </div>
              <p className="text-white font-medium">{result.attack_result}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <HashViewer
              label={pg.beforeDataLabel}
              value={JSON.stringify(result.original_data, null, 2)}
              highlight="valid"
            />
            <HashViewer
              label={pg.afterDataLabel}
              value={JSON.stringify(result.modified_data, null, 2)}
              highlight="invalid"
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <HashViewer
              label={pg.origHashLabel}
              value={result.original_hash}
              highlight="valid"
            />
            <HashViewer
              label={pg.recalcHashLabel}
              value={result.recalculated_hash}
              highlight={
                result.original_hash && result.original_hash !== result.recalculated_hash
                  ? 'invalid'
                  : 'ember'
              }
            />
          </div>

          <div className="fey-well p-4 flex items-start gap-3 border border-[#479ffa]/25">
            <Info className="h-5 w-5 text-[#479ffa] shrink-0 mt-0.5" />
            <div className="text-xs space-y-1.5">
              <div className="font-semibold text-white">{pg.whyTitle}</div>
              <p className="text-[#cccccc] leading-relaxed">{result.security_explanation}</p>
              <p className="text-[11px] text-[#868f97]">{pg.whyDisclaimer}</p>
            </div>
          </div>
        </div>
      )}

      {liveVerifyOutput && (
        <div className="fey-card p-6 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#479ffa]" />
              <h3 className="text-sm font-semibold text-white">{liveVerifyOutput.title}</h3>
            </div>
            <AlertTriangle className="h-4 w-4 text-[#ffa16c]" />
          </div>
          <HashViewer
            label={pg.liveVerifyLabel}
            value={JSON.stringify(liveVerifyOutput.payload, null, 2)}
          />
        </div>
      )}
    </div>
  );
};
