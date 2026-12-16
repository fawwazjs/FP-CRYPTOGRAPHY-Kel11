import React from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { ShieldCheck, AlertTriangle, Lock, Fingerprint, Link2 } from 'lucide-react';
import type { AttackLog, SecurityStatistics } from '../types';
import { StatusPill } from '../components/layout/StatusPill';
import { formatTimestamp } from '../utils/format';
import { useLanguage } from '../i18n/LanguageContext';

interface SecurityAnalysisProps {
  stats: SecurityStatistics | null;
  history: AttackLog[];
}

export const SecurityAnalysis: React.FC<SecurityAnalysisProps> = ({ stats, history }) => {
  const { t } = useLanguage();
  const s = t.security;

  if (!stats) {
    return <div className="fey-card p-6 text-xs text-[#868f97]">{s.loading}</div>;
  }

  const localizedChartData = stats.attacks_by_type.map((item) => ({
    ...item,
    displayLabel: s.attackTypeLabels[item.attack_type] ?? item.label,
  }));

  return (
    <div className="space-y-8">
      <div>
        <p className="text-xs font-mono uppercase tracking-widest text-[#868f97] mb-2">
          {s.eyebrow}
        </p>
        <h1 className="fey-display text-3xl sm:text-4xl font-bold text-white">
          {s.titlePrefix}
          <span className="text-[#4ebe96]">{s.titleAccent}</span>
          {s.titleSuffix}
        </h1>
        <p className="mt-2 text-sm text-[#868f97] max-w-2xl">{s.subtitle}</p>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="fey-card p-5">
          <div className="text-xs text-[#868f97]">{s.kpiRate}</div>
          <div className="mt-3 text-4xl font-bold text-[#4ebe96] tracking-tight">
            {stats.total_attack_simulations > 0 ? `${stats.attack_detection_rate}%` : '—'}
          </div>
          <div className="mt-2 text-[11px] font-mono text-[#868f97]">
            ({stats.detected_attacks} / {stats.total_attack_simulations}) × 100%
          </div>
        </div>

        <div className="fey-card p-5">
          <div className="text-xs text-[#868f97]">{s.kpiSim}</div>
          <div className="mt-3 text-4xl font-bold text-white tracking-tight">
            {stats.total_attack_simulations}
          </div>
          <div className="mt-2 text-[11px] font-mono text-[#cccccc]">
            {stats.detected_attacks} {s.kpiDetected} · {stats.undetected_attacks} {s.kpiMissed}
          </div>
        </div>

        <div className="fey-card p-5">
          <div className="text-xs text-[#868f97]">{s.kpiTxAuth}</div>
          <div className="mt-3 text-4xl font-bold text-white tracking-tight">
            {stats.valid_transactions}
          </div>
          <div className="mt-2 text-[11px] font-mono text-[#868f97]">
            {s.kpiTxBreakdown(stats.invalid_transactions, stats.pending_transactions)}
          </div>
        </div>

        <div className="fey-card p-5">
          <div className="text-xs text-[#868f97]">{s.kpiChainStatus}</div>
          <div className="mt-3 flex items-center gap-3">
            <StatusPill status={stats.blockchain_status} size="md" />
          </div>
          <div className="mt-3 text-[11px] font-mono text-[#868f97]">
            {s.kpiChainSub(stats.total_blocks, stats.tampered_blocks_simulated)}
          </div>
        </div>
      </div>

      {/* Detection Chart by Attack Vector */}
      <div className="fey-card p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-5">
          <div>
            <h2 className="text-base font-semibold text-white">{s.chartTitle}</h2>
            <p className="text-xs text-[#868f97]">{s.chartFormula}</p>
          </div>
          <span className="text-xs font-mono text-[#4ebe96]">{s.chartExpected}</span>
        </div>

        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={localizedChartData}
              margin={{ top: 8, right: 16, left: -12, bottom: 8 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
              <XAxis
                dataKey="displayLabel"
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
                }}
              />
              <Bar dataKey="total" name={s.barSimulated} fill="#479ffa" radius={[6, 6, 0, 0]} />
              <Bar dataKey="detected" name={s.barDetected} fill="#4ebe96" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Cryptographic Role Architecture Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        <div className="fey-card p-5 space-y-2.5">
          <div className="flex items-center gap-2 text-[#479ffa]">
            <Lock className="h-4 w-4" />
            <h3 className="text-sm font-semibold text-white">{s.roleEccTitle}</h3>
          </div>
          <p className="text-xs text-[#cccccc] leading-relaxed">{s.roleEccBody}</p>
        </div>

        <div className="fey-card p-5 space-y-2.5">
          <div className="flex items-center gap-2 text-[#4ebe96]">
            <Fingerprint className="h-4 w-4" />
            <h3 className="text-sm font-semibold text-white">{s.roleEcdsaTitle}</h3>
          </div>
          <p className="text-xs text-[#cccccc] leading-relaxed">{s.roleEcdsaBody}</p>
        </div>

        <div className="fey-card p-5 space-y-2.5">
          <div className="flex items-center gap-2 text-[#ffa16c]">
            <Link2 className="h-4 w-4" />
            <h3 className="text-sm font-semibold text-white">{s.roleShaTitle}</h3>
          </div>
          <p className="text-xs text-[#cccccc] leading-relaxed">{s.roleShaBody}</p>
        </div>
      </div>

      {/* Explicit System Limitations */}
      <div className="fey-card p-6 border border-[#ffa16c]/25 space-y-3">
        <div className="flex items-center gap-2 text-[#ffa16c]">
          <AlertTriangle className="h-4 w-4" />
          <h2 className="text-base font-semibold text-white">{s.limitationsTitle}</h2>
        </div>
        <ul className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs text-[#cccccc]">
          {s.limitations.map((item, idx) => (
            <li key={idx} className="fey-well p-3">
              • {item}
            </li>
          ))}
        </ul>
      </div>

      {/* Full Attack Audit Table */}
      <div className="fey-card p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#4ebe96]" />
            <h2 className="text-base font-semibold text-white">{s.auditLogTitle}</h2>
          </div>
          <span className="text-xs font-mono text-[#868f97]">
            {history.length} {t.common.records}
          </span>
        </div>

        {history.length === 0 ? (
          <div className="fey-well p-6 text-center text-xs text-[#868f97]">{s.emptyLog}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/[0.07] text-[#868f97] uppercase text-[10px] tracking-wider">
                  <th className="pb-2.5 pr-4">{s.colAttack}</th>
                  <th className="pb-2.5 pr-4">{s.colTarget}</th>
                  <th className="pb-2.5 pr-4">{s.colSig}</th>
                  <th className="pb-2.5 pr-4">{s.colBlock}</th>
                  <th className="pb-2.5 pr-4">{s.colChain}</th>
                  <th className="pb-2.5 pr-4">{s.colDetected}</th>
                  <th className="pb-2.5">{s.colTime}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.05]">
                {history.map((log) => (
                  <tr key={log.id} className="hover:bg-white/[0.02]">
                    <td className="py-3 pr-4 font-medium text-white">{log.attack_name}</td>
                    <td className="py-3 pr-4 font-mono text-[#cccccc]">{log.target_id}</td>
                    <td className="py-3 pr-4">
                      <StatusPill status={log.signature_status} />
                    </td>
                    <td className="py-3 pr-4">
                      <StatusPill status={log.block_status} />
                    </td>
                    <td className="py-3 pr-4">
                      <StatusPill status={log.blockchain_status} />
                    </td>
                    <td className="py-3 pr-4">
                      <StatusPill status={log.detected ? 'DETECTED' : 'UNDETECTED'} />
                    </td>
                    <td className="py-3 text-[#868f97]">{formatTimestamp(log.timestamp)}</td>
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
