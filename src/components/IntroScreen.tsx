import React, { useEffect, useState } from 'react';

export const INTRO_SESSION_KEY = 'poonthalir_intro_seen';

interface IntroScreenProps {
  onComplete: () => void;
}

interface ParticleSpec {
  id: number;
  left: string;
  top: string;
  size: number;
  delay: string;
  duration: string;
  drift: string;
  opacity: number;
  mobileHidden?: boolean;
}

const GOLDEN_PARTICLES: ParticleSpec[] = [
  { id: 1, left: '12%', top: '76%', size: 3, delay: '0.25s', duration: '3.1s', drift: '10px', opacity: 0.7 },
  { id: 2, left: '22%', top: '34%', size: 2, delay: '0.4s', duration: '2.9s', drift: '-8px', opacity: 0.55 },
  { id: 3, left: '31%', top: '68%', size: 4, delay: '0.3s', duration: '3.2s', drift: '14px', opacity: 0.75 },
  { id: 4, left: '42%', top: '26%', size: 2, delay: '0.55s', duration: '2.8s', drift: '-10px', opacity: 0.5, mobileHidden: true },
  { id: 5, left: '48%', top: '78%', size: 3, delay: '0.35s', duration: '3.0s', drift: '6px', opacity: 0.65 },
  { id: 6, left: '57%', top: '30%', size: 3, delay: '0.45s', duration: '3.1s', drift: '-12px', opacity: 0.7 },
  { id: 7, left: '66%', top: '70%', size: 4, delay: '0.28s', duration: '3.2s', drift: '9px', opacity: 0.8 },
  { id: 8, left: '75%', top: '38%', size: 2, delay: '0.5s', duration: '2.9s', drift: '-7px', opacity: 0.6, mobileHidden: true },
  { id: 9, left: '84%', top: '72%', size: 3, delay: '0.38s', duration: '3.0s', drift: '12px', opacity: 0.65 },
  { id: 10, left: '18%', top: '52%', size: 2, delay: '0.65s', duration: '2.7s', drift: '8px', opacity: 0.5, mobileHidden: true },
  { id: 11, left: '80%', top: '56%', size: 2, delay: '0.6s', duration: '2.8s', drift: '-9px', opacity: 0.55 },
  { id: 12, left: '38%', top: '44%', size: 3, delay: '0.7s', duration: '2.7s', drift: '7px', opacity: 0.6 },
  { id: 13, left: '62%', top: '46%', size: 3, delay: '0.72s', duration: '2.8s', drift: '-11px', opacity: 0.6, mobileHidden: true },
  { id: 14, left: '26%', top: '82%', size: 2, delay: '0.42s', duration: '3.0s', drift: '11px', opacity: 0.55 },
  { id: 15, left: '71%', top: '82%', size: 2, delay: '0.48s', duration: '3.0s', drift: '-6px', opacity: 0.55, mobileHidden: true },
  { id: 16, left: '51%', top: '20%', size: 3, delay: '0.58s', duration: '2.9s', drift: '5px', opacity: 0.6 },
];

export const IntroScreen: React.FC<IntroScreenProps> = ({ onComplete }) => {
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    let reducedMotion = false;
    try {
      reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches ?? false;
    } catch {
      reducedMotion = false;
    }

    // Hold brand cleanly then transition into homepage (~3.7s normal, ~1.0s reduced-motion)
    const exitStartMs = reducedMotion ? 650 : 3150;
    const doneMs = reducedMotion ? 1050 : 3750;

    const exitTimer = window.setTimeout(() => {
      setExiting(true);
    }, exitStartMs);

    const completeTimer = window.setTimeout(() => {
      onComplete();
    }, doneMs);

    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(completeTimer);
      document.body.style.overflow = prevOverflow;
    };
  }, [onComplete]);

  return (
    <div
      role="presentation"
      aria-hidden={exiting}
      data-testid="poonthalir-intro-screen"
      className={`fixed inset-0 z-[100] flex items-center justify-center overflow-hidden bg-[#050505] px-5 select-none transition-all duration-600 ease-out ${
        exiting ? 'opacity-0 scale-[1.02] pointer-events-none' : 'opacity-100 scale-100'
      }`}
    >
      {/* Deep Black Vignette + Radial Gold Glow */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 48%, rgba(212, 175, 55, 0.12) 0%, rgba(11, 11, 11, 0.92) 48%, #050505 100%)',
        }}
      />

      {/* Ambient Golden Aura Bloom */}
      <div
        className="intro-aura-bloom pointer-events-none absolute h-[260px] w-[260px] sm:h-[380px] sm:w-[380px] rounded-full opacity-0 blur-3xl"
        style={{
          background:
            'radial-gradient(circle, rgba(245, 215, 110, 0.24) 0%, rgba(212, 175, 55, 0.08) 55%, transparent 75%)',
        }}
      />

      {/* Golden Particles */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        {GOLDEN_PARTICLES.map((p) => (
          <span
            key={p.id}
            className={`intro-particle absolute rounded-full opacity-0 ${p.mobileHidden ? 'hidden sm:block' : 'block'}`}
            style={
              {
                left: p.left,
                top: p.top,
                width: `${p.size}px`,
                height: `${p.size}px`,
                background: 'radial-gradient(circle, #FFF3C4 0%, #D4AF37 65%, transparent 100%)',
                boxShadow: '0 0 8px rgba(245, 215, 110, 0.65)',
                '--p-delay': p.delay,
                '--p-duration': p.duration,
                '--p-drift': p.drift,
                '--p-opacity': String(p.opacity),
              } as React.CSSProperties
            }
          />
        ))}
      </div>

      {/* Sweeping Golden Light Streak */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div
          className="intro-light-sweep absolute inset-y-0 left-0 w-1/3 opacity-0"
          style={{
            background:
              'linear-gradient(90deg, transparent 0%, rgba(212, 175, 55, 0.06) 30%, rgba(245, 215, 110, 0.28) 50%, rgba(212, 175, 55, 0.06) 70%, transparent 100%)',
          }}
        />
      </div>

      {/* Subtle Minimalist Grocery Botanical Accents (Left & Right) */}
      <svg
        viewBox="0 0 120 160"
        fill="none"
        className="intro-botanical-reveal pointer-events-none absolute left-3 sm:left-12 bottom-10 sm:bottom-16 h-24 w-20 sm:h-36 sm:w-28 opacity-0 text-[#D4AF37]/20"
        aria-hidden="true"
      >
        <path d="M60 148C60 102 62 58 60 16" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
        <path d="M60 112C42 104 28 90 22 72C40 74 54 88 60 112Z" stroke="currentColor" strokeWidth="1.1" />
        <path d="M60 88C78 80 92 66 98 48C80 50 66 64 60 88Z" stroke="currentColor" strokeWidth="1.1" />
        <path d="M60 62C46 54 36 42 32 28C46 30 56 42 60 62Z" stroke="currentColor" strokeWidth="1.1" />
      </svg>

      <svg
        viewBox="0 0 120 160"
        fill="none"
        className="intro-botanical-reveal pointer-events-none absolute right-3 sm:right-12 top-10 sm:top-16 h-24 w-20 sm:h-36 sm:w-28 opacity-0 text-[#D4AF37]/20"
        aria-hidden="true"
      >
        <path d="M24 94H96L88 134H32L24 94Z" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round" />
        <path d="M40 94C40 76 48 64 60 64C72 64 80 76 80 94" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
        <circle cx="48" cy="86" r="8" stroke="currentColor" strokeWidth="1.1" />
        <circle cx="68" cy="84" r="10" stroke="currentColor" strokeWidth="1.1" />
        <path d="M68 74C70 67 75 63 81 62" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" />
      </svg>

      {/* Center Brand Reveal */}
      <div className="relative z-10 flex max-w-full flex-col items-center text-center">
        {/* Minimalist Gold Sprout & Basket Crest */}
        <div className="intro-crest-reveal mb-4 sm:mb-5 flex h-12 w-12 sm:h-14 sm:w-14 items-center justify-center rounded-full border border-[#D4AF37]/40 bg-[#12100B]/90 shadow-[0_0_28px_rgba(212,175,55,0.22)] opacity-0">
          <svg viewBox="0 0 36 36" fill="none" className="h-6 w-6 sm:h-7 sm:w-7 text-[#F5D76E]" aria-hidden="true">
            <path
              d="M18 29V15M18 19C13 18.5 9.5 15 9 10.5C13.5 10.5 17 13.8 18 19ZM18 15.5C22.5 15 26 11.8 26.5 7.5C22 7.5 18.8 10.8 18 15.5Z"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path d="M12 29H24" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </div>

        {/* Brand Name */}
        <h1
          className="intro-brand-reveal font-display text-3xl min-[360px]:text-4xl sm:text-6xl md:text-7xl font-bold uppercase opacity-0 bg-gradient-to-r from-[#D4AF37] via-[#FFF1B8] to-[#D4AF37] bg-clip-text text-transparent drop-shadow-[0_4px_24px_rgba(212,175,55,0.3)]"
        >
          POONTHALIR
        </h1>

        {/* Expanding Gold Hairline Divider */}
        <div className="mt-3 sm:mt-4 flex items-center justify-center gap-3 w-full max-w-[240px] sm:max-w-[320px]">
          <span className="intro-rule-expand h-px flex-1 origin-right opacity-0 bg-gradient-to-r from-transparent to-[#D4AF37]" />
          <span className="intro-crest-reveal h-1.5 w-1.5 rotate-45 bg-[#F5D76E] opacity-0" />
          <span className="intro-rule-expand h-px flex-1 origin-left opacity-0 bg-gradient-to-l from-transparent to-[#D4AF37]" />
        </div>

        {/* Tagline */}
        <p className="intro-tagline-fade mt-3 sm:mt-4 text-xs min-[360px]:text-sm sm:text-base font-medium tracking-[0.18em] sm:tracking-[0.24em] uppercase text-[#E8DFC5] opacity-0">
          Fresh Choices. Better Savings.
        </p>
      </div>
    </div>
  );
};
