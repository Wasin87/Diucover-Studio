import { Download, Moon, Sun } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { coverStore, useCoverStore } from '../lib/coverStore';
import { useTheme } from '../lib/themeStore';

export function Navbar() {
  const location = useLocation();
  const navigate = useNavigate();
  const { selected, generated } = useCoverStore();
  const { isInstallable, isInstalled, install } = usePWAInstall();
  const { isDark, toggleTheme } = useTheme();

  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem('diu_pwa_dismissed') === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const handleStorage = () => {
      try {
        setDismissed(localStorage.getItem('diu_pwa_dismissed') === 'true');
      } catch {}
    };
    window.addEventListener('storage', handleStorage);
    window.addEventListener('pwa-dismissed', handleStorage);
    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('pwa-dismissed', handleStorage);
    };
  }, []);

  const scrollToSection = useCallback(
    (sectionId: string) => {
      if (location.pathname !== '/') {
        navigate('/');
        setTimeout(() => {
          const el = document.getElementById(sectionId);
          if (el) {
            const top = el.getBoundingClientRect().top + window.scrollY - 68;
            window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
          }
        }, 80);
        return;
      }
      const el = document.getElementById(sectionId);
      if (el) {
        const top = el.getBoundingClientRect().top + window.scrollY - 68;
        window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
      }
    },
    [location.pathname, navigate],
  );

  const handleHomeClick = () => {
    if (location.pathname === '/') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleQuickCreate = () => {
    if (!selected) {
      coverStore.setSelected('lab-report');
    }
    navigate('/form');
  };

  const isHome = location.pathname === '/';
  const isForm = location.pathname === '/form';
  const isPreview = location.pathname === '/preview';

  return (
    <nav
      aria-label="Main navigation"
      className="fixed top-0 left-0 right-0 z-50 h-12 sm:h-[52px] lg:h-14 bg-white/95 dark:bg-black/95 backdrop-blur-md border-b border-[#A3E635]/40 dark:border-[#84CC16]/30 shadow-[0_2px_18px_-8px_rgba(22,101,52,0.22)] dark:shadow-[0_2px_18px_-8px_rgba(132,204,22,0.25)] transition-colors"
    >
      <div className="max-w-6xl mx-auto px-2.5 sm:px-5 lg:px-8 h-full flex items-center justify-between gap-1.5 sm:gap-4 lg:gap-6">
        {/* Zone 1: Brand Emblem & Wordmark */}
        <Link
          to="/"
          onClick={handleHomeClick}
          className="inline-flex items-center gap-1.5 sm:gap-2 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#166534] rounded-lg"
        >
          <span className="flex items-center justify-center w-6 h-6 sm:w-7 sm:h-7 lg:w-8 lg:h-8 rounded-full bg-white dark:bg-black border border-[#A3E635]/60 shadow-xs shrink-0 overflow-hidden">
            <img
              src="/favicon.svg"
              alt="DIU Cover logo"
              className="w-full h-full object-contain"
            />
          </span>
          <span className="font-display text-[13px] sm:text-sm lg:text-base font-bold text-[#166534] dark:text-[#A3E635] tracking-tight">
            DIU Cover
          </span>
        </Link>

        {/* Zone 2: Nav Links */}
        <div className="flex items-center gap-2 sm:gap-3.5 md:gap-4 lg:gap-6 text-[11px] sm:text-xs lg:text-sm font-medium text-slate-700 dark:text-white min-w-0">
          <Link
            to="/"
            onClick={handleHomeClick}
            className={`hidden md:inline-block hover:text-[#166534] dark:hover:text-[#A3E635] transition-colors whitespace-nowrap shrink-0 ${
              isHome ? 'text-[#166534] dark:text-[#A3E635] font-semibold underline decoration-[#84CC16] decoration-2 underline-offset-4' : ''
            }`}
          >
            Home
          </Link>
          <button
            type="button"
            onClick={() => scrollToSection('cover-templates')}
            className="hover:text-[#166534] dark:hover:text-[#A3E635] hover:underline decoration-[#84CC16] decoration-2 underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span className="md:hidden">Covers</span>
            <span className="hidden md:inline">Cover Pages</span>
          </button>
          <button
            type="button"
            onClick={() => scrollToSection('converters')}
            className="hover:text-[#166534] dark:hover:text-[#A3E635] hover:underline decoration-[#84CC16] decoration-2 underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span className="md:hidden">Tools</span>
            <span className="hidden md:inline">Converters</span>
          </button>
          <button
            type="button"
            onClick={() => scrollToSection('document-compress')}
            className="hover:text-[#166534] dark:hover:text-[#A3E635] hover:underline decoration-[#84CC16] decoration-2 underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer font-semibold text-[#166534] dark:text-[#84CC16]"
          >
            Compress
          </button>
          <button
            type="button"
            onClick={handleQuickCreate}
            className={`hidden lg:inline-block hover:text-[#166534] dark:hover:text-[#A3E635] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isForm ? 'text-[#166534] dark:text-[#A3E635] font-semibold underline decoration-[#84CC16] decoration-2 underline-offset-4' : ''
            }`}
          >
            Form
          </button>
          {generated && (
            <Link
              to="/preview"
              className={`hidden md:inline-block hover:text-[#166534] dark:hover:text-[#A3E635] transition-colors whitespace-nowrap shrink-0 ${
                isPreview ? 'text-[#166534] dark:text-[#A3E635] font-semibold underline decoration-[#84CC16] decoration-2 underline-offset-4' : ''
              }`}
            >
              Preview
            </Link>
          )}
        </div>

        {/* Zone 3: Actions + Theme Toggle */}
        <div className="flex items-center gap-1 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={toggleTheme}
            title={isDark ? 'Switch to White Mode' : 'Switch to Dark Mode'}
            aria-label={isDark ? 'Switch to White Mode' : 'Switch to Dark Mode'}
            className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-white dark:bg-neutral-900 border border-[#A3E635]/60 dark:border-[#84CC16]/50 text-[#166534] dark:text-[#A3E635] flex items-center justify-center transition hover:bg-[#ECFCCB] dark:hover:bg-neutral-800 cursor-pointer shrink-0"
          >
            {isDark ? <Sun size={14} /> : <Moon size={14} />}
          </button>

          {!isInstalled && isInstallable && !dismissed && (
            <button
              type="button"
              onClick={() => void install()}
              title="Install DIU Cover App"
              className="hidden lg:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-[#166534] dark:text-[#A3E635] bg-[#ECFCCB] dark:bg-neutral-900 hover:bg-[#D9F99D] dark:hover:bg-neutral-800 border border-[#A3E635] dark:border-[#84CC16]/60 transition cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download size={13} />
              <span>Install</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleQuickCreate}
            className="btn-lime h-7 sm:h-8 px-2.5 sm:px-3.5 lg:px-4 rounded-lg text-[11px] sm:text-xs font-semibold text-white dark:text-black inline-flex items-center justify-center whitespace-nowrap shrink-0 shadow-sm cursor-pointer"
          >
            <span className="sm:hidden">Create</span>
            <span className="hidden sm:inline">Create Cover</span>
          </button>
        </div>
      </div>
    </nav>
  );
}
