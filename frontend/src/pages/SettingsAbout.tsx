import React, { useState } from 'react';
import {
  Settings,
  RotateCcw,
  ExternalLink,
  BookOpen,
  Shield,
  Cpu,
  Languages,
} from 'lucide-react';
import type { SystemInfo } from '../types';
import { api, IS_STANDALONE_MODE } from '../services/api';
import { HashViewer } from '../components/layout/HashViewer';
import { useLanguage } from '../i18n/LanguageContext';

interface SettingsAboutProps {
  systemInfo: SystemInfo | null;
  onRefresh: () => Promise<void>;
}

export const SettingsAbout: React.FC<SettingsAboutProps> = ({ systemInfo, onRefresh }) => {
  const { lang, setLang, t } = useLanguage();
  const st = t.settings;

  const [resetting, setResetting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const handleResetDemo = async () => {
    setResetting(true);
    setStatusMsg(null);
    try {
      const res = await api.resetDemo();
      setStatusMsg(res.message);
      await onRefresh();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to reset demo environment.');
    } finally {
      setResetting(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-mono uppercase tracking-widest text-[#868f97] mb-2">
            {st.eyebrow}
          </p>
          <h1 className="fey-display text-3xl sm:text-4xl font-bold text-white">
            {st.titlePrefix}
            <span className="text-[#479ffa]">{st.titleAccent}</span>
            {st.titleSuffix}
          </h1>
          <p className="mt-2 text-sm text-[#868f97] max-w-2xl">{st.subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {IS_STANDALONE_MODE ? (
            <a
              href="https://github.com/fawwazjs/FP-CRYPTOGRAPHY-Kel11"
              target="_blank"
              rel="noreferrer"
              className="fey-btn-ghost px-4 py-2.5 text-xs inline-flex items-center gap-1.5"
            >
              GitHub Repository <ExternalLink className="h-3.5 w-3.5" />
            </a>
          ) : (
            <a
              href="http://127.0.0.1:8000/docs"
              target="_blank"
              rel="noreferrer"
              className="fey-btn-ghost px-4 py-2.5 text-xs inline-flex items-center gap-1.5"
            >
              {st.swaggerBtn} <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
          <button
            type="button"
            onClick={handleResetDemo}
            disabled={resetting}
            className="fey-btn-primary px-5 py-2.5 text-xs inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <RotateCcw className="h-3.5 w-3.5 text-[#ffa16c]" />
            {resetting ? st.resettingBtn : st.resetDemoBtn}
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="rounded-xl bg-[#4ebe96]/10 border border-[#4ebe96]/30 px-4 py-3 text-xs text-[#4ebe96]">
          {statusMsg}
        </div>
      )}

      {/* Language Selector Card */}
      <div className="fey-card p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Languages className="h-5 w-5 text-[#479ffa] shrink-0 mt-0.5" />
          <div>
            <h2 className="text-base font-semibold text-white">{st.langCardTitle}</h2>
            <p className="text-xs text-[#868f97] mt-0.5">{st.langCardDesc}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setLang('id')}
            className={`px-4 py-2 rounded-full text-xs font-medium transition-all cursor-pointer ${
              lang === 'id'
                ? 'bg-[#131313] text-white border border-[#479ffa]'
                : 'fey-btn-ghost'
            }`}
          >
            Bahasa Indonesia (ID)
          </button>
          <button
            type="button"
            onClick={() => setLang('en')}
            className={`px-4 py-2 rounded-full text-xs font-medium transition-all cursor-pointer ${
              lang === 'en'
                ? 'bg-[#131313] text-white border border-[#479ffa]'
                : 'fey-btn-ghost'
            }`}
          >
            English (EN)
          </button>
        </div>
      </div>

      {/* Cryptographic Specification */}
      {systemInfo && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="fey-card p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Cpu className="h-4 w-4 text-[#479ffa]" />
              <h2 className="text-base font-semibold text-white">{st.stackTitle}</h2>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="fey-well p-3 flex justify-between gap-4">
                <span className="text-[#868f97]">{st.lblCurve}</span>
                <span className="font-mono text-white text-right">
                  {systemInfo.cryptography.curve.name}
                </span>
              </div>
              <div className="fey-well p-3 flex justify-between gap-4">
                <span className="text-[#868f97]">{st.lblSig}</span>
                <span className="font-mono text-white text-right">
                  {systemInfo.cryptography.signature_algorithm}
                </span>
              </div>
              <div className="fey-well p-3 flex justify-between gap-4">
                <span className="text-[#868f97]">{st.lblHash}</span>
                <span className="font-mono text-white text-right">
                  {systemInfo.cryptography.hashing_algorithm}
                </span>
              </div>
              <div className="fey-well p-3 flex justify-between gap-4">
                <span className="text-[#868f97]">{st.lblVault}</span>
                <span className="font-mono text-[#4ebe96] text-right">
                  {systemInfo.cryptography.private_key_encryption}
                </span>
              </div>
              <div className="fey-well p-3 flex justify-between gap-4">
                <span className="text-[#868f97]">{st.lblSer}</span>
                <span className="font-mono text-[#cccccc] text-right">
                  {systemInfo.cryptography.canonical_serialization}
                </span>
              </div>
            </div>
          </div>

          <div className="fey-card p-6 space-y-3">
            <div className="flex items-center gap-2">
              <Settings className="h-4 w-4 text-[#ffa16c]" />
              <h2 className="text-base font-semibold text-white">{st.paramsTitle}</h2>
            </div>
            <p className="text-xs text-[#868f97]">
              {st.curveEqLabel}{' '}
              <code className="font-mono text-white">{systemInfo.cryptography.curve.equation}</code>
            </p>
            <HashViewer label={st.primeP} value={systemInfo.cryptography.curve.p} />
            <HashViewer label={st.baseGx} value={systemInfo.cryptography.curve.Gx} />
            <HashViewer label={st.orderN} value={systemInfo.cryptography.curve.n} />
          </div>
        </div>
      )}

      {/* Presentation Demonstration Scenarios */}
      <div className="fey-card p-6 space-y-4">
        <div className="flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-[#4ebe96]" />
          <h2 className="text-base font-semibold text-white">{st.demoTitle}</h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {st.scenarios.map((sc) => (
            <div key={sc.id} className="fey-well p-4 space-y-2">
              <div className="text-[11px] font-mono text-[#ffa16c]">{sc.id}</div>
              <div className="text-sm font-semibold text-white">{sc.title}</div>
              <p className="text-xs text-[#cccccc] leading-relaxed">{sc.steps}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Limitations */}
      {systemInfo && (
        <div className="fey-card p-6 space-y-3">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-[#868f97]" />
            <h2 className="text-base font-semibold text-white">{st.scopeTitle}</h2>
          </div>
          <ul className="space-y-2 text-xs text-[#cccccc]">
            {systemInfo.limitations.map((lim, i) => (
              <li key={i} className="fey-well px-4 py-2.5">
                {i + 1}. {lim}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};
