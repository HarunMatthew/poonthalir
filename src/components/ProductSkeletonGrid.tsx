import { Loader2 } from 'lucide-react';

interface ProductSkeletonGridProps {
  count?: number;
  message?: string;
}

export function ProductSkeletonGrid({
  count = 4,
  message = 'Preparing your shopping experience...',
}: ProductSkeletonGridProps) {
  return (
    <div className="space-y-4">
      {message && (
        <div className="inline-flex items-center gap-2 rounded-full border border-[#D4AF37]/30 bg-[#151515] px-3.5 py-1.5 text-xs font-medium text-[#F5D76E]">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#D4AF37]" />
          <span>{message}</span>
        </div>
      )}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-5">
        {Array.from({ length: count }).map((_, idx) => (
          <div
            key={idx}
            aria-hidden="true"
            className="luxury-card rounded-2xl overflow-hidden flex flex-col border border-[#D4AF37]/15"
          >
            {/* Image Placeholder + Offer Badge Placeholder */}
            <div className="relative aspect-square w-full bg-[#121212] animate-pulse">
              <div className="absolute top-2 left-2 sm:top-3 sm:left-3 h-5 w-16 rounded-full bg-[#D4AF37]/25" />
              <div className="hidden sm:block absolute top-3 right-3 h-5 w-20 rounded-full bg-white/10" />
              <div className="absolute bottom-2 left-2 sm:bottom-3 sm:left-3 h-5 w-14 rounded-lg bg-white/10" />
            </div>

            {/* Body Placeholders */}
            <div className="flex flex-1 flex-col p-2 sm:p-5 space-y-2.5">
              {/* Brand */}
              <div className="h-3 w-20 rounded bg-[#D4AF37]/20 animate-pulse" />
              {/* Product Name (2 lines) */}
              <div className="space-y-1.5 min-h-[2.6em]">
                <div className="h-3.5 w-full rounded bg-white/10 animate-pulse" />
                <div className="h-3.5 w-2/3 rounded bg-white/10 animate-pulse" />
              </div>
              {/* Price Placeholder */}
              <div className="flex items-baseline gap-2 pt-1">
                <div className="h-5 w-16 rounded bg-[#D4AF37]/30 animate-pulse" />
                <div className="h-3.5 w-10 rounded bg-white/10 animate-pulse" />
              </div>
              {/* Stock line */}
              <div className="h-3 w-24 rounded bg-white/10 animate-pulse" />
              {/* Add to Cart Button Placeholder */}
              <div className="pt-1 sm:pt-2 mt-auto">
                <div className="h-8 sm:h-11 w-full rounded-lg sm:rounded-xl bg-[#D4AF37]/20 animate-pulse" />
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
