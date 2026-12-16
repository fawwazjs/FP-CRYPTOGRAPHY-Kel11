import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { copyToClipboard, shortHash } from '../../utils/format';
import { useLanguage } from '../../i18n/LanguageContext';

interface HashViewerProps {
  value: string | null | undefined;
  label?: string;
  compact?: boolean;
  highlight?: 'default' | 'valid' | 'invalid' | 'ember';
  className?: string;
}

export const HashViewer: React.FC<HashViewerProps> = ({
  value,
  label,
  compact = false,
  highlight = 'default',
  className = '',
}) => {
  const { t } = useLanguage();
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    if (!value) return;
    const ok = await copyToClipboard(value);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    }
  };

  const textColor =
    highlight === 'valid'
      ? 'text-[#4ebe96]'
      : highlight === 'invalid'
        ? 'text-[#f87171]'
        : highlight === 'ember'
          ? 'text-[#ffa16c]'
          : 'text-[#cccccc]';

  if (compact) {
    return (
      <span className={`inline-flex items-center gap-1.5 font-mono text-xs ${textColor} ${className}`}>
        <span title={value ?? ''}>{shortHash(value)}</span>
        {value && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleCopy();
            }}
            className="text-[#868f97] hover:text-white transition-colors cursor-pointer"
            title={t.common.copy}
          >
            {copied ? <Check className="h-3 w-3 text-[#4ebe96]" /> : <Copy className="h-3 w-3" />}
          </button>
        )}
      </span>
    );
  }

  return (
    <div className={`fey-well p-3 ${className}`}>
      {label && (
        <div className="mb-1.5 flex items-center justify-between">
          <span className="text-[11px] font-medium uppercase tracking-wider text-[#868f97]">
            {label}
          </span>
          {value && (
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1 text-[11px] text-[#868f97] hover:text-white transition-colors cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="h-3 w-3 text-[#4ebe96]" /> {t.common.copied}
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" /> {t.common.copy}
                </>
              )}
            </button>
          )}
        </div>
      )}
      <pre
        className={`font-mono text-xs break-all whitespace-pre-wrap leading-relaxed ${textColor}`}
      >
        {value ?? '—'}
      </pre>
    </div>
  );
};
