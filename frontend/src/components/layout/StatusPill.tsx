import React from 'react';
import { CheckCircle2, XCircle, Clock, ShieldAlert, Info } from 'lucide-react';
import { useLanguage } from '../../i18n/LanguageContext';

interface StatusPillProps {
  status: string;
  size?: 'sm' | 'md';
}

export const StatusPill: React.FC<StatusPillProps> = ({ status, size = 'sm' }) => {
  const { translateStatus } = useLanguage();
  const upper = status.toUpperCase();

  let classes = 'bg-[#131313] text-[#cccccc] border border-[#525252]/60';
  let Icon = Info;

  if (['VALID', 'VERIFIED', 'MINED', 'DETECTED', 'INTACT'].includes(upper)) {
    classes = 'bg-[#4ebe96]/15 text-[#4ebe96] border border-[#4ebe96]/40';
    Icon = CheckCircle2;
  } else if (['INVALID', 'FAILED', 'REJECTED', 'TAMPERED', 'UNDETECTED'].includes(upper)) {
    classes = 'bg-[#ef4444]/15 text-[#f87171] border border-[#ef4444]/40';
    Icon = XCircle;
  } else if (['PENDING', 'WARNING', 'NOT_MINED', 'NOT_INCLUDED'].includes(upper)) {
    classes = 'bg-[#ffa16c]/15 text-[#ffa16c] border border-[#ffa16c]/40';
    Icon = upper === 'WARNING' ? ShieldAlert : Clock;
  } else if (['SIGNED', 'INFO', 'ACTIVE', 'PROTECTED'].includes(upper)) {
    classes = 'bg-[#479ffa]/15 text-[#479ffa] border border-[#479ffa]/40';
    Icon = Info;
  }

  const padding = size === 'sm' ? 'px-2.5 py-0.5 text-[10px]' : 'px-3 py-1 text-xs';

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full font-medium uppercase tracking-wider ${padding} ${classes}`}
    >
      <Icon className={size === 'sm' ? 'h-3 w-3' : 'h-3.5 w-3.5'} />
      {translateStatus(status)}
    </span>
  );
};
