import React from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import {
  Wallet as WalletIcon,
  ArrowLeftRight,
  Blocks,
  ShieldCheck,
  ShieldAlert,
  ArrowRight,
  Activity,
} from 'lucide-react';
import type { DashboardData, PageId } from '../types';
import { StatusPill } from '../components/layout/StatusPill';
import { HashViewer } from '../components/layout/HashViewer';
import { formatTimestamp } from '../utils/format';
import { useLanguage } from '../i18n/LanguageContext';

interface DashboardProps {
  data: DashboardData | null;
  loading: boolean;
  error: string | null;
  onNavigate: (page: PageId) => void;
}

export const Dashboard: React.FC<DashboardProps> = ({ data, loading, error, onNavigate }) => {
  const { t } = useLanguage();
  const d = t.dashboard;

  if (loading && !data) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-24 rounded-2xl bg-[#191919]" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-32 rounded-2xl bg-[#191919]" />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="fey-card p-6 border border-[#ef4444]/40">
        <p className="text-sm text-[#f87171]">
          {d.loadError} {error}
        </p>
      </div>
    );
  }

  if (!data) return null;

  const { metrics, charts, recent_transactions, recent_blocks, recent_attacks } = data;
  const localizedStatus = charts.transaction_status.map((s) => ({
    ...s,
    label: d.statusNames[s.name] ?? s.name,
  }));
  const nonZeroStatus = localizedStatus.filter((s) => s.value > 0);

  return (
    <div className="space-y-8">
      {/* Hero Headline */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-mono uppercase tracking-widest text-[#868f97] mb-2">
            {d.eyebrow}
          </p>
          <h1 className="fey-display text-3xl sm:text-5xl font-bold text-white">
            {d.titlePrefix}
            <span className="text-[#ffa16c]">{d.titleAccent}</span>
            {d.titleSuffix}
          </h1>
          <p className="mt-2 text-sm text-[#868f97] max-w-2xl">{d.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('transactions')}
            className="fey-btn-primary px-5 py-2.5 text-xs inline-flex items-center gap-2 cursor-pointer"
          >
            {d.newTxBtn} <ArrowRight className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onNavigate('playground')}
            className="fey-btn-ghost px-4 py-2.5 text-xs inline-flex items-center gap-2 cursor-pointer"
          >
            <ShieldAlert className="h-3.5 w-3.5 text-[#ffa16c]" />
            {d.playgroundBtn}
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="fey-card p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between text-[#868f97] text-xs">
            <span>{d.kpiWallets}</span>
            <WalletIcon className="h-4 w-4 text-[#cccccc]" />
          </div>
          <div className="mt-4 flex items-baseline justify-between">
            <span className="text-4xl font-bold tracking-tight text-white">
              {metrics.total_wallets}
            </span>
            <span className="text-[11px] font-mono text-[#868f97]">ECC Q = dG</span>
          </div>
        </div>

        <div className="fey-card p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between text-[#868f97] text-xs">
            <span>{d.kpiTxs}</span>
            <ArrowLeftRight className="h-4 w-4 text-[#cccccc]" />
          </div>
          <div className="mt-4 flex items-baseline justify-between">
            <span className="text-4xl font-bold tracking-tight text-white">
              {metrics.total_transactions}
            </span>
            <div className="flex items-center gap-2 text-[11px] font-mono">
              <span className="text-[#4ebe96]">
                {metrics.valid_transactions} {d.kpiValid}
              </span>
              <span className="text-[#525252]">·</span>
              <span className="text-[#f87171]">
                {metrics.invalid_transactions} {d.kpiInvalid}
              </span>
            </div>
          </div>
        </div>

        <div className="fey-card p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between text-[#868f97] text-xs">
            <span>{d.kpiHeight}</span>
            <Blocks className="h-4 w-4 text-[#cccccc]" />
          </div>
          <div className="mt-4 flex items-baseline justify-between">
            <span className="text-4xl font-bold tracking-tight text-white">
              {metrics.total_blocks}
            </span>
            <StatusPill status={metrics.blockchain_status} />
          </div>
        </div>

        <div className="fey-card p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between text-[#868f97] text-xs">
            <span>{d.kpiDetectionRate}</span>
            <ShieldCheck className="h-4 w-4 text-[#4ebe96]" />
          </div>
          <div className="mt-4 flex items-baseline justify-between">
            <span className="text-4xl font-bold tracking-tight text-white">
              {metrics.total_attacks > 0 ? `${metrics.attack_detection_rate}%` : '—'}
            </span>
            <span className="text-[11px] font-mono text-[#868f97]">
              {metrics.detected_attacks}/{metrics.total_attacks} {d.kpiDetectedOf}
            </span>
          </div>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="fey-card p-6 lg:col-span-2">
          <div className="flex items-center justify-between mb-5">
            <div>
              <h2 className="text-base font-semibold text-white">{d.chartGrowthTitle}</h2>
              <p className="text-xs text-[#868f97]">{d.chartGrowthDesc}</p>
            </div>
            <span className="text-[11px] font-mono text-[#4ebe96] flex items-center gap-1.5">
              <Activity className="h-3.5 w-3.5" /> {d.chartLiveLedger}
            </span>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={charts.block_growth}
                margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
              >
                <defs>
                  <linearGradient id="growthFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#4ebe96" stopOpacity={0.35} />
                    <stop offset="95%" stopColor="#4ebe96" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <XAxis
                  dataKey="block"
                  stroke="#525252"
                  tick={{ fill: '#868f97', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  stroke="#525252"
                  tick={{ fill: '#868f97', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#131313',
                    border: '1px solid rgba(255,255,255,0.12)',
                    borderRadius: '10px',
                    fontSize: '12px',
                    color: '#ffffff',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="cumulative_txs"
                  name={d.chartCumulative}
                  stroke="#4ebe96"
                  strokeWidth={2}
                  fill="url(#growthFill)"
                />
                <Area
                  type="monotone"
                  dataKey="transactions"
                  name={d.chartTxInBlock}
                  stroke="#479ffa"
                  strokeWidth={1.5}
                  fillOpacity={0}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="fey-card p-6 flex flex-col justify-between">
          <div>
            <h2 className="text-base font-semibold text-white">{d.chartStatusTitle}</h2>
            <p className="text-xs text-[#868f97]">{d.chartStatusDesc}</p>
          </div>

          <div className="h-44 w-full my-2">
            {nonZeroStatus.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={nonZeroStatus}
                    dataKey="value"
                    nameKey="label"
                    cx="50%"
                    cy="50%"
                    innerRadius={45}
                    outerRadius={70}
                    paddingAngle={4}
                  >
                    {nonZeroStatus.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} stroke="none" />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#131313',
                      border: '1px solid rgba(255,255,255,0.12)',
                      borderRadius: '10px',
                      fontSize: '12px',
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-xs text-[#868f97]">
                {d.noTxsYet}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/[0.06]">
            {localizedStatus.map((item) => (
              <div key={item.name} className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 text-[#868f97]">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: item.color }}
                  />
                  {item.label}
                </span>
                <span className="font-mono text-white">{item.value}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Recent Transactions & Recent Blocks */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="fey-card p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-white">{d.recentTxsTitle}</h2>
            <button
              type="button"
              onClick={() => onNavigate('transactions')}
              className="text-xs text-[#479ffa] hover:underline cursor-pointer"
            >
              {t.common.viewAll}
            </button>
          </div>
          {recent_transactions.length === 0 ? (
            <p className="text-xs text-[#868f97] py-6 text-center">{d.noTxsYet}</p>
          ) : (
            <div className="space-y-2.5">
              {recent_transactions.slice(0, 5).map((tx) => (
                <div
                  key={tx.id}
                  className="fey-well px-4 py-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-sm font-medium text-white">
                      <span>{tx.sender_name}</span>
                      <ArrowRight className="h-3.5 w-3.5 text-[#868f97]" />
                      <span>{tx.receiver_name}</span>
                      <span className="font-mono text-xs text-[#4ebe96] ml-1">
                        {tx.amount} TKN
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center gap-2 text-[11px] text-[#868f97]">
                      <HashViewer value={tx.id} compact />
                      <span>·</span>
                      <span>nonce #{tx.nonce}</span>
                    </div>
                  </div>
                  <StatusPill status={tx.status} />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="fey-card p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-white">{d.recentBlocksTitle}</h2>
            <button
              type="button"
              onClick={() => onNavigate('explorer')}
              className="text-xs text-[#479ffa] hover:underline cursor-pointer"
            >
              {t.common.exploreChain}
            </button>
          </div>
          <div className="space-y-2.5">
            {recent_blocks.slice(0, 5).map((block) => (
              <div
                key={block.id}
                className="fey-well px-4 py-3 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-semibold text-white">
                      {block.index === 0 ? t.explorer.genesisLabel : t.explorer.blockLabel(block.index)}
                    </span>
                    <span className="text-[11px] text-[#868f97]">
                      {block.transaction_count} {t.common.txSuffix}
                    </span>
                  </div>
                  <div className="mt-1">
                    <HashViewer value={block.block_hash} compact />
                  </div>
                </div>
                <StatusPill status={block.validation_status} />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Recent Attack Simulation History */}
      <div className="fey-card p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-base font-semibold text-white">{d.recentAttacksTitle}</h2>
            <p className="text-xs text-[#868f97]">{d.recentAttacksDesc}</p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('playground')}
            className="fey-btn-ghost px-3.5 py-1.5 text-xs cursor-pointer"
          >
            {d.runSimBtn}
          </button>
        </div>

        {recent_attacks.length === 0 ? (
          <div className="fey-well p-6 text-center">
            <p className="text-xs text-[#868f97]">
              {d.noAttacksPrefix}
              <button
                type="button"
                onClick={() => onNavigate('playground')}
                className="text-[#ffa16c] hover:underline cursor-pointer"
              >
                {d.noAttacksLink}
              </button>
              {d.noAttacksSuffix}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/[0.07] text-[#868f97] uppercase text-[10px] tracking-wider">
                  <th className="pb-2.5 pr-4">{d.colAttack}</th>
                  <th className="pb-2.5 pr-4">{d.colTarget}</th>
                  <th className="pb-2.5 pr-4">{d.colEcdsa}</th>
                  <th className="pb-2.5 pr-4">{d.colChain}</th>
                  <th className="pb-2.5 pr-4">{d.colDetection}</th>
                  <th className="pb-2.5">{d.colTimestamp}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {recent_attacks.slice(0, 5).map((atk) => (
                  <tr key={atk.id} className="hover:bg-white/[0.02]">
                    <td className="py-3 pr-4 font-medium text-white">{atk.attack_name}</td>
                    <td className="py-3 pr-4 font-mono text-[#cccccc]">{atk.target_id}</td>
                    <td className="py-3 pr-4">
                      <StatusPill status={atk.signature_status} />
                    </td>
                    <td className="py-3 pr-4">
                      <StatusPill status={atk.blockchain_status} />
                    </td>
                    <td className="py-3 pr-4">
                      <StatusPill status={atk.detected ? 'DETECTED' : 'UNDETECTED'} />
                    </td>
                    <td className="py-3 text-[#868f97]">{formatTimestamp(atk.timestamp)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
