import { type CSSProperties, type ReactNode, useEffect, useState } from 'react';
import { getStat, trackVisitOnce } from '../lib/stats';

function formatStat(val: number | null): string {
  return val === null ? '—' : val.toLocaleString();
}

function StatsBadges() {
  const [visits, setVisits] = useState<number | null>(null);
  const [generates, setGenerates] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      const [v, g] = await Promise.all([trackVisitOnce(), getStat('generates')]);
      if (active) {
        setVisits(v);
        setGenerates(g);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="mt-2.5 sm:mt-3 flex flex-wrap items-center justify-center sm:justify-start gap-1.5 sm:gap-2">
      <span className="inline-flex items-center gap-1 rounded-full bg-white/15 border border-white/25 px-2.5 py-0.5 sm:py-1 text-[10px] sm:text-xs font-semibold text-white tabular-nums">
        <span aria-hidden="true">👀</span> Visitors: {formatStat(visits)}
      </span>
      <span className="inline-flex items-center gap-1 rounded-full bg-white/15 border border-white/25 px-2.5 py-0.5 sm:py-1 text-[10px] sm:text-xs font-semibold text-white tabular-nums">
        <span aria-hidden="true">📄</span> Covers generated: {formatStat(generates)}
      </span>
    </div>
  );
}

function SocialLink({
  href,
  label,
  brand,
  children,
}: {
  href: string;
  label: string;
  brand: string;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={label}
      style={{ '--brand': brand } as CSSProperties}
      className="social-icon group relative w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-white/15 text-white flex items-center justify-center transition-all hover:scale-110 active:scale-95 hover:bg-white hover:text-[var(--brand)] hover:shadow-[0_8px_24px_-6px_var(--brand)]"
    >
      <span className="absolute inset-0 rounded-full ring-2 ring-white/0 group-hover:ring-white/40 transition" />
      {children}
    </a>
  );
}

export function Footer() {
  return (
    <footer className="mt-5 sm:mt-8 lg:mt-10 px-3 sm:px-5 lg:px-8 pb-20 md:pb-8">
      <div className="footer-card relative overflow-hidden max-w-6xl mx-auto rounded-2xl bg-gradient-to-r from-[#166534] via-[#3f6212] to-[#65A30D] dark:from-[#09090b] dark:via-[#052e16] dark:to-[#1a2e05] dark:border dark:border-[#84CC16]/40 text-white p-3.5 sm:p-5 shadow-[0_20px_60px_-20px_rgba(22,101,52,0.6)] dark:shadow-[0_20px_60px_-20px_rgba(0,0,0,0.9)]">
        <span className="footer-shine" aria-hidden="true" />
        <div className="relative flex flex-col sm:flex-row items-center justify-between gap-3 sm:gap-4">
          <div className="text-center sm:text-left">
            <p className="font-display text-sm sm:text-base lg:text-lg font-semibold tracking-wide">
              Developed by{' '}
              <span className="underline decoration-[#A3E635] decoration-2 underline-offset-4">
                Md Wasin Ahmed
              </span>
            </p>
            <p className="text-[11px] sm:text-xs text-white/80 mt-0.5">
              © {new Date().getFullYear()} DIU Cover. All rights reserved.
            </p>
            <StatsBadges />
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5">
            <SocialLink
              href="https://www.facebook.com/wasin.ahmed.79/"
              label="Facebook profile of Md Wasin Ahmed"
              brand="#1877F2"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M22 12c0-5.52-4.48-10-10-10S2 6.48 2 12c0 4.84 3.44 8.87 8 9.8V15H8v-3h2V9.5C10 7.57 11.57 6 13.5 6H16v3h-2c-.55 0-1 .45-1 1v2h3v3h-3v6.95c5.05-.5 9-4.76 9-9.95z" />
              </svg>
            </SocialLink>
            <SocialLink
              href="https://www.linkedin.com/in/md-wasin-ahmed/"
              label="LinkedIn profile of Md Wasin Ahmed"
              brand="#0A66C2"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14zM8.34 18.34v-7.9H5.67v7.9h2.67zM7.01 9.27a1.55 1.55 0 1 0 0-3.1 1.55 1.55 0 0 0 0 3.1zm11.32 9.07v-4.33c0-2.4-1.28-3.52-2.99-3.52-1.38 0-2 .76-2.34 1.29v-1.11h-2.67c.04.75 0 7.9 0 7.9h2.67v-4.41c0-.24.02-.48.09-.65.19-.48.63-.98 1.37-.98.97 0 1.36.74 1.36 1.82v4.22h2.51z" />
              </svg>
            </SocialLink>
          </div>
        </div>
      </div>
    </footer>
  );
}
