import { Download, Plus, Share, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { registerSW } from 'virtual:pwa-register';
import { usePWAInstall } from '../hooks/usePWAInstall';

const isInIframe = (() => {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
})();

export function PwaInstallPrompt() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIosGuide, setShowIosGuide] = useState(false);
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem('diu_pwa_dismissed') === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
    if (isInIframe) {
      navigator.serviceWorker.getRegistrations().then((regs) => {
        regs.forEach((reg) => reg.unregister());
      });
      return;
    }
    registerSW({
      immediate: true,
      onRegisteredSW() {
        // Service worker active for offline caching and installability
      },
    });
  }, []);

  const handleInstall = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    if (isIOS) {
      setShowIosGuide(true);
    }
  };

  const handleDismiss = (e: React.MouseEvent) => {
    e.stopPropagation();
    setDismissed(true);
    try {
      localStorage.setItem('diu_pwa_dismissed', 'true');
      window.dispatchEvent(new Event('pwa-dismissed'));
    } catch {}
  };

  if (isInstalled || dismissed || !(isInstallable || isIOS)) {
    return null;
  }

  return (
    <>
      <div className="fixed z-[10000] right-4 bottom-24 md:bottom-6 flex items-center gap-1.5 p-1.5 rounded-full shadow-[0_12px_32px_-10px_rgba(22,101,52,0.7)] bg-gradient-to-r from-[#166534] via-[#3f6212] to-[#65A30D] backdrop-blur-md ring-1 ring-white/20 animate-[pop-in_.5s_cubic-bezier(.2,.8,.2,1)_both]">
        <button
          type="button"
          onClick={() => void handleInstall()}
          aria-label="Install DIU Cover app"
          className="inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-sm font-semibold text-white transition hover:scale-[1.02] active:scale-95 cursor-pointer"
        >
          <Download size={16} className="drop-shadow" />
          <span className="whitespace-nowrap">Install App</span>
        </button>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label="Dismiss install prompt"
          className="w-7 h-7 rounded-full bg-black/20 hover:bg-black/40 text-white flex items-center justify-center transition cursor-pointer mr-0.5"
        >
          <X size={14} />
        </button>
      </div>

      {showIosGuide && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[10001] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-4"
          onClick={() => setShowIosGuide(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-sm rounded-3xl bg-white dark:bg-neutral-950 p-6 shadow-2xl border border-[#A3E635]/40 dark:border-[#84CC16]/50"
          >
            <button
              type="button"
              onClick={() => setShowIosGuide(false)}
              aria-label="Close"
              className="absolute top-3 right-3 w-8 h-8 rounded-full bg-gray-100 dark:bg-neutral-800 hover:bg-gray-200 dark:hover:bg-neutral-700 text-gray-700 dark:text-white flex items-center justify-center"
            >
              <X size={16} />
            </button>
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#166534] to-[#65A30D] flex items-center justify-center text-white shadow-lg">
                <Download size={22} />
              </div>
              <div>
                <h3 className="font-display text-lg text-[#166534] dark:text-[#A3E635] font-bold">
                  Install on iPhone / iPad
                </h3>
                <p className="text-xs text-gray-500 dark:text-white/75">Add to your Home Screen</p>
              </div>
            </div>
            <ol className="mt-5 space-y-3 text-sm text-gray-700 dark:text-white/90">
              <li className="flex items-start gap-3">
                <span className="mt-0.5 w-6 h-6 rounded-full bg-[#ECFCCB] dark:bg-neutral-800 text-[#166534] dark:text-[#A3E635] text-xs font-bold flex items-center justify-center">
                  1
                </span>
                <span>
                  Tap the <Share size={14} className="inline -mt-0.5 text-[#65A30D] dark:text-[#A3E635]" />{' '}
                  <b>Share</b> button in Safari toolbar.
                </span>
              </li>
              <li className="flex items-start gap-3">
                <span className="mt-0.5 w-6 h-6 rounded-full bg-[#ECFCCB] dark:bg-neutral-800 text-[#166534] dark:text-[#A3E635] text-xs font-bold flex items-center justify-center">
                  2
                </span>
                <span>
                  Scroll down and tap <Plus size={14} className="inline -mt-0.5 text-[#65A30D] dark:text-[#A3E635]" />{' '}
                  <b>Add to Home Screen</b>.
                </span>
              </li>
              <li className="flex items-start gap-3">
                <span className="mt-0.5 w-6 h-6 rounded-full bg-[#ECFCCB] dark:bg-neutral-800 text-[#166534] dark:text-[#A3E635] text-xs font-bold flex items-center justify-center">
                  3
                </span>
                <span>
                  Tap <b>Add</b> in the top right to finish.
                </span>
              </li>
            </ol>
            <button
              type="button"
              onClick={() => setShowIosGuide(false)}
              className="mt-6 w-full rounded-xl py-3 font-semibold text-white bg-gradient-to-r from-[#166534] to-[#65A30D] active:scale-[.98] transition"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
