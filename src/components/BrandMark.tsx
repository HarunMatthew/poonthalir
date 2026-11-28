interface BrandMarkProps {
  logoUrl?: string | null;
  storeName?: string;
  size?: 'sm' | 'md' | 'lg';
}

export const OFFICIAL_LOGO_PATH = '/images/poonthalir-logo.png';

export function BrandMark({
  logoUrl,
  storeName = 'பூந்தளிர் சூப்பர் மார்ட் — POONTHALIR SUPERMART',
  size = 'md',
}: BrandMarkProps) {
  const heightClass =
    size === 'sm'
      ? 'h-9 sm:h-10'
      : size === 'lg'
      ? 'h-14 sm:h-16'
      : 'h-10 sm:h-12';

  const resolvedSrc = logoUrl || OFFICIAL_LOGO_PATH;

  return (
    <div className="inline-flex items-center select-none max-w-full min-w-0">
      <img
        src={resolvedSrc}
        alt={storeName || 'பூந்தளிர் — சூப்பர் மார்ட்'}
        className={`${heightClass} w-auto max-w-full object-contain block`}
      />
    </div>
  );
}
