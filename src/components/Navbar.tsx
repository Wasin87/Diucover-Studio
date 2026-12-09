import { Download } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { coverStore, useCoverStore } from '../lib/coverStore';

export function Navbar() {
  const location = useLocation();
  const navigate = useNavigate();
  const { selected, generated } = useCoverStore();
  const { isInstallable, isInstalled, install } = usePWAInstall();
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
      className="fixed top-0 left-0 right-0 z-50 h-12 sm:h-14 bg-white/90 backdrop-blur-md border-b border-[#A3E635]/40 shadow-[0_2px_18px_-8px_rgba(22,101,52,0.22)]"
    >
      <div className="max-w-5xl mx-auto px-3 sm:px-6 md:px-10 h-full flex items-center justify-between gap-2 sm:gap-6">
        {/* Zone 1: Brand Emblem & Wordmark */}
        <Link
          to="/"
          onClick={handleHomeClick}
          className="inline-flex items-center gap-2 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#166534] rounded-lg"
        >
          <span className="flex items-center justify-center w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-white border border-[#A3E635]/60 shadow-xs shrink-0 overflow-hidden">
            <img
              src="/favicon.svg"
              alt="DIU Cover logo"
              className="w-full h-full object-contain"
            />
          </span>
          <span className="font-display text-sm sm:text-base font-bold text-[#166534] tracking-tight">
            DIU Cover
          </span>
        </Link>

        {/* Zone 2: Nav Links */}
        <div className="flex items-center gap-3 sm:gap-6 text-xs sm:text-sm font-medium text-slate-600">
          <Link
            to="/"
            onClick={handleHomeClick}
            className={`hidden sm:inline-block hover:text-[#166534] transition-colors whitespace-nowrap shrink-0 ${
              isHome ? 'text-[#166534] font-semibold underline decoration-[#84CC16] decoration-2 underline-offset-4' : ''
            }`}
          >
            Home
          </Link>
          <button
            type="button"
            onClick={() => scrollToSection('cover-templates')}
            className="hover:text-[#166534] hover:underline decoration-[#84CC16] decoration-2 underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span className="sm:hidden">Covers</span>
            <span className="hidden sm:inline">Cover Pages</span>
          </button>
          <button
            type="button"
            onClick={() => scrollToSection('converters')}
            className="hover:text-[#166534] hover:underline decoration-[#84CC16] decoration-2 underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span className="sm:hidden">Tools</span>
            <span className="hidden sm:inline">Converters</span>
          </button>
          <button
            type="button"
            onClick={handleQuickCreate}
            className={`hidden md:inline-block hover:text-[#166534] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isForm ? 'text-[#166534] font-semibold underline decoration-[#84CC16] decoration-2 underline-offset-4' : ''
            }`}
          >
            Form
          </button>
          {generated && (
            <Link
              to="/preview"
              className={`hidden md:inline-block hover:text-[#166534] transition-colors whitespace-nowrap shrink-0 ${
                isPreview ? 'text-[#166534] font-semibold underline decoration-[#84CC16] decoration-2 underline-offset-4' : ''
              }`}
            >
              Preview
            </Link>
          )}
        </div>

        {/* Zone 3: Single Primary Action + Optional Compact Install */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {!isInstalled && isInstallable && !dismissed && (
            <button
              type="button"
              onClick={() => void install()}
              title="Install DIU Cover App"
              className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-[#166534] bg-[#ECFCCB] hover:bg-[#D9F99D] border border-[#A3E635] transition cursor-pointer"
            >
              <Download size={13} />
              <span>Install</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleQuickCreate}
            className="btn-lime px-3 sm:px-4 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 shadow-sm cursor-pointer"
          >
            <span className="sm:hidden">Create</span>
            <span className="hidden sm:inline">Create Cover</span>
          </button>
        </div>
      </div>
    </nav>
  );
}
