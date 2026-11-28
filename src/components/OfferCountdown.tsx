import { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { getCountdownString } from '../lib/utils';

export function OfferCountdown({ expiryDate }: { expiryDate: string }) {
  const { t } = useTranslation();
  const [countdown, setCountdown] = useState(() => getCountdownString(expiryDate));

  useEffect(() => {
    setCountdown(getCountdownString(expiryDate));
    const timer = window.setInterval(() => {
      setCountdown(getCountdownString(expiryDate));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [expiryDate]);

  if (!countdown) {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-400">
        <Clock className="h-3 w-3" />
        {t('product.expired')}
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-[#D4AF37]/15 border border-[#D4AF37]/30 px-2 py-0.5 text-[11px] font-semibold text-[#F5D76E]">
      <Clock className="h-3 w-3 text-[#D4AF37]" />
      {t('product.endsIn', { time: countdown })}
    </span>
  );
}

