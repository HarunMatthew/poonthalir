import { Globe } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { changeAppLanguage, type AppLanguage } from '../i18n';

const LANGUAGES: { code: AppLanguage; label: string; short: string }[] = [
  { code: 'en', label: 'English', short: 'EN' },
  { code: 'ta', label: 'தமிழ்', short: 'தமிழ்' },
  { code: 'hi', label: 'हिन्दी', short: 'हिन्दी' },
];

export function LanguageSelector({ compact = false }: { compact?: boolean }) {
  const { i18n } = useTranslation();
  const current = (i18n.language || 'en').slice(0, 2) as AppLanguage;

  return (
    <div
      className="inline-flex items-center rounded-full border border-[#D4AF37]/35 bg-[#151515] p-0.5"
      role="group"
      aria-label="Language selector"
    >
      {!compact && <Globe className="ml-2 mr-1 h-3.5 w-3.5 text-[#D4AF37] hidden sm:block" />}
      {LANGUAGES.map((lang) => {
        const active = current === lang.code;
        return (
          <button
            key={lang.code}
            type="button"
            onClick={() => void changeAppLanguage(lang.code)}
            className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition-colors ${
              active
                ? 'bg-[#D4AF37] text-[#0B0B0B]'
                : 'text-[#BDBDBD] hover:text-[#F5D76E]'
            }`}
          >
            {compact ? lang.short : lang.label}
          </button>
        );
      })}
    </div>
  );
}

