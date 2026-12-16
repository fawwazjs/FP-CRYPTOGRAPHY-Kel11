import React, { useState } from 'react';
import {
  Blocks,
  ArrowRight,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Link2,
  Pickaxe,
} from 'lucide-react';
import type { Block, BlockchainOverview, BlockValidation, ChainValidation } from '../types';
import { api } from '../services/api';
import { StatusPill } from '../components/layout/StatusPill';
import { HashViewer } from '../components/layout/HashViewer';
import { formatTimestamp, shortHash } from '../utils/format';
import { useLanguage } from '../i18n/LanguageContext';

interface BlockchainExplorerProps {
  blockchain: BlockchainOverview | null;
  onRefresh: () => Promise<void>;
}

export const BlockchainExplorer: React.FC<BlockchainExplorerProps> = ({
  blockchain,
  onRefresh,
}) => {
  const { t } = useLanguage();
  const ex = t.explorer;

  const [selectedBlockIndex, setSelectedBlockIndex] = useState<number>(0);
  const [chainReport, setChainReport] = useState<ChainValidation | null>(null);
  const [blockReport, setBlockReport] = useState<BlockValidation | null>(null);
  const [validatingChain, setValidatingChain] = useState(false);
  const [validatingBlock, setValidatingBlock] = useState(false);
  const [mining, setMining] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const blocks = blockchain?.blocks ?? [];
  const activeBlock: Block | undefined =
    blocks.find((b) => b.index === selectedBlockIndex) ?? blocks[blocks.length - 1];

  const activeValidation = chainReport ?? blockchain?.validation ?? null;

  const handleValidateChain = async () => {
    setError(null);
    setMessage(null);
    setValidatingChain(true);
    try {
      const report = await api.validateBlockchain();
      setChainReport(report);
      setMessage(
        report.valid
          ? ex.chainValidMsg(report.total_blocks)
          : ex.chainInvalidMsg(report.invalid_blocks)
      );
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Validation failed.');
    } finally {
      setValidatingChain(false);
    }
  };

  const handleValidateBlock = async (block: Block) => {
    setError(null);
    setMessage(null);
    setValidatingBlock(true);
    try {
      const report = await api.validateBlock(String(block.index));
      setBlockReport(report);
      setMessage(
        report.valid
          ? ex.blockValidMsg(block.index)
          : ex.blockInvalidMsg(block.index, report.errors.join(' | '))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Block validation failed.');
    } finally {
      setValidatingBlock(false);
    }
  };

  const handleMine = async () => {
    setError(null);
    setMessage(null);
    setMining(true);
    try {
      const created = await api.mineBlock();
      setSelectedBlockIndex(created.index);
      setMessage(ex.minedMsg(created.index, created.transaction_count));
      await onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to mine block.');
    } finally {
      setMining(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-mono uppercase tracking-widest text-[#868f97] mb-2">
            {ex.eyebrow}
          </p>
          <h1 className="fey-display text-3xl sm:text-4xl font-bold text-white">
            {ex.titlePrefix}
            <span className="text-[#4ebe96]">{ex.titleAccent}</span>
            {ex.titleSuffix}
          </h1>
          <p className="mt-2 text-sm text-[#868f97] max-w-2xl">{ex.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleMine}
            disabled={mining}
            className="fey-btn-ghost px-4 py-2.5 text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Pickaxe className="h-3.5 w-3.5 text-[#ffa16c]" />
            {mining ? ex.miningBtn : ex.mineBtn}
          </button>
          <button
            type="button"
            onClick={handleValidateChain}
            disabled={validatingChain}
            className="fey-btn-primary px-5 py-2.5 text-xs inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <ShieldCheck className="h-4 w-4 text-[#4ebe96]" />
            {validatingChain ? ex.validatingChainBtn : ex.validateChainBtn}
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-[#ef4444]/10 border border-[#ef4444]/30 px-4 py-3 text-xs text-[#f87171]">
          {error}
        </div>
      )}
      {message && (
        <div className="rounded-xl bg-[#4ebe96]/10 border border-[#4ebe96]/30 px-4 py-3 text-xs text-[#4ebe96]">
          {message}
        </div>
      )}

      {/* Visual Horizontal Chain Flow */}
      <div className="fey-card p-6">
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-2">
            <Link2 className="h-4 w-4 text-[#479ffa]" />
            <h2 className="text-base font-semibold text-white">{ex.chainVizTitle}</h2>
          </div>
          {activeValidation && <StatusPill status={activeValidation.status} size="md" />}
        </div>

        <div className="flex items-stretch gap-3 overflow-x-auto pb-3">
          {blocks.map((block, i) => {
            const isSelected = activeBlock?.index === block.index;
            return (
              <React.Fragment key={block.id}>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedBlockIndex(block.index);
                    setBlockReport(null);
                  }}
                  className={`min-w-[230px] text-left rounded-2xl p-4 border transition-all cursor-pointer shrink-0 ${
                    isSelected
                      ? 'bg-[#131313] border-[#479ffa] shadow-[0_0_24px_rgba(71,159,250,0.18)]'
                      : block.valid
                        ? 'bg-[#131313] border-white/10 hover:border-white/30'
                        : 'bg-[#ef4444]/10 border-[#ef4444]/50'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-mono text-xs font-semibold text-white flex items-center gap-1.5">
                      <Blocks className="h-3.5 w-3.5 text-[#479ffa]" />
                      {block.index === 0 ? ex.genesisLabel : ex.blockLabel(block.index)}
                    </span>
                    <StatusPill status={block.validation_status} />
                  </div>
                  <div className="text-[11px] text-[#868f97] space-y-1 font-mono">
                    <div>
                      <span className="text-[#525252]">hash: </span>
                      <span className="text-[#cccccc]">{shortHash(block.block_hash, 8, 6)}</span>
                    </div>
                    <div>
                      <span className="text-[#525252]">prev: </span>
                      <span>{shortHash(block.previous_hash, 8, 6)}</span>
                    </div>
                  </div>
                  <div className="mt-3 pt-2 border-t border-white/[0.06] flex items-center justify-between text-[11px] text-[#868f97]">
                    <span>
                      {block.transaction_count} {t.common.txSuffix}
                    </span>
                    <span className="text-[#479ffa]">{t.common.inspect} →</span>
                  </div>
                </button>

                {i < blocks.length - 1 && (
                  <div className="flex items-center shrink-0 text-[#525252]">
                    <ArrowRight className="h-5 w-5 text-[#4ebe96]" />
                  </div>
                )}
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {/* Selected Block Detailed Inspector */}
      {activeBlock && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="fey-card p-6 lg:col-span-2 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] pb-4">
              <div>
                <h2 className="text-lg font-semibold text-white">
                  {activeBlock.index === 0 ? ex.genesisFull : ex.blockLabel(activeBlock.index)}
                </h2>
                <p className="text-xs text-[#868f97]">
                  {ex.createdAt} {formatTimestamp(activeBlock.timestamp)} ·{' '}
                  {activeBlock.transaction_count} {t.common.txSuffix}
                </p>
              </div>
              <button
                type="button"
                disabled={validatingBlock}
                onClick={() => handleValidateBlock(activeBlock)}
                className="fey-btn-ghost px-4 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-[#4ebe96]" />
                {validatingBlock ? ex.validatingBlockBtn : ex.validateBlockBtn}
              </button>
            </div>

            <div className="space-y-3">
              <HashViewer
                label={ex.currentHashLabel}
                value={activeBlock.block_hash}
                highlight={activeBlock.valid ? 'valid' : 'invalid'}
              />
              <HashViewer label={ex.prevHashLabel} value={activeBlock.previous_hash} />
            </div>

            <div className="pt-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#868f97] mb-3">
                {ex.txsInBlockTitle(activeBlock.index)}
              </h3>
              {activeBlock.transactions.length === 0 ? (
                <div className="fey-well p-4 text-xs text-[#868f97]">{ex.genesisEmpty}</div>
              ) : (
                <div className="space-y-2.5">
                  {activeBlock.transactions.map((tx) => (
                    <div key={tx.transaction_id} className="fey-well p-4 space-y-2">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2 text-sm font-medium text-white">
                          <span>{tx.sender_name}</span>
                          <ArrowRight className="h-3.5 w-3.5 text-[#868f97]" />
                          <span>{tx.receiver_name}</span>
                          <span className="font-mono text-xs text-[#4ebe96]">{tx.amount} TKN</span>
                        </div>
                        <StatusPill status={tx.status} />
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] font-mono text-[#868f97]">
                        <div>
                          Hash Tx: <HashViewer value={tx.transaction_hash} compact />
                        </div>
                        <div>Nonce: #{tx.nonce}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="fey-card p-6 space-y-4">
            <h3 className="text-base font-semibold text-white">{ex.auditTitle}</h3>
            <p className="text-xs text-[#868f97]">{ex.auditSub(activeBlock.index)}</p>

            {(() => {
              const bVal =
                blockReport ??
                activeValidation?.block_results.find((r) => r.index === activeBlock.index) ??
                null;
              if (!bVal) return null;

              const items = [
                { key: 'A', label: ex.checkA, desc: ex.checkADesc, ok: bVal.checks.block_hash_valid },
                {
                  key: 'B',
                  label: ex.checkB,
                  desc: ex.checkBDesc,
                  ok: bVal.checks.previous_hash_valid,
                },
                {
                  key: 'C',
                  label: ex.checkC,
                  desc: ex.checkCDesc,
                  ok: bVal.checks.transactions_valid,
                },
                {
                  key: 'D',
                  label: ex.checkD,
                  desc: ex.checkDDesc,
                  ok: bVal.checks.structure_valid,
                },
              ];

              return (
                <div className="space-y-3">
                  {items.map((item) => (
                    <div
                      key={item.key}
                      className="fey-well p-3.5 flex items-start justify-between gap-3"
                    >
                      <div>
                        <div className="text-xs font-semibold text-white">
                          {item.key}. {item.label}
                        </div>
                        <div className="text-[11px] text-[#868f97] mt-0.5">{item.desc}</div>
                      </div>
                      {item.ok ? (
                        <CheckCircle2 className="h-4 w-4 text-[#4ebe96] shrink-0 mt-0.5" />
                      ) : (
                        <XCircle className="h-4 w-4 text-[#f87171] shrink-0 mt-0.5" />
                      )}
                    </div>
                  ))}

                  <HashViewer
                    label={ex.recalcDigestLabel}
                    value={bVal.recalculated_hash}
                    highlight={bVal.checks.block_hash_valid ? 'valid' : 'invalid'}
                  />

                  {bVal.errors.length > 0 && (
                    <div className="rounded-xl bg-[#ef4444]/10 border border-[#ef4444]/30 p-3 space-y-1">
                      <div className="text-[11px] font-semibold text-[#f87171]">
                        {ex.detectedErrors}
                      </div>
                      {bVal.errors.map((err, idx) => (
                        <p key={idx} className="text-[11px] text-[#cccccc]">
                          • {err}
                        </p>
                      ))}
                    </div>
                  )}
                </div>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
};
