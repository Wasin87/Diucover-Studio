import { Eye, FileText, Home } from 'lucide-react';
import { Link } from 'react-router-dom';

export type NavTab = 'home' | 'form' | 'preview';

export function MobileNav({ current }: { current: NavTab }) {
  const items = [
    { id: 'home' as const, Icon: Home, label: 'Home', to: '/' },
    { id: 'form' as const, Icon: FileText, label: 'Form', to: '/form' },
    { id: 'preview' as const, Icon: Eye, label: 'Preview', to: '/preview' },
  ];

  return (
    <nav
      aria-label="Mobile quick navigation"
      className="md:hidden fixed left-3 right-3 z-[9999] rounded-2xl bg-[#FBF9F2]/95 dark:bg-neutral-950/95 backdrop-blur-md border border-black/5 dark:border-[#84CC16]/35 shadow-[0_8px_28px_-8px_rgba(0,0,0,0.18)] dark:shadow-[0_8px_28px_-8px_rgba(0,0,0,0.9)] px-2 py-1.5 flex justify-around items-stretch transition-colors"
      style={{
        bottom: 'calc(env(safe-area-inset-bottom, 0px) + 8px)',
        maxWidth: 'calc(100vw - 24px)',
      }}
    >
      {items.map((item) => {
        const active = current === item.id;
        const { Icon } = item;
        return (
          <Link
            key={item.id}
            to={item.to}
            aria-current={active ? 'page' : undefined}
            className="flex-1 min-w-0 flex flex-col items-center justify-center gap-0.5 px-1 py-0.5"
          >
            <span
              className={`flex items-center justify-center w-10 h-7 rounded-xl transition-all ${
                active
                  ? 'bg-[#166534] dark:bg-[#84CC16] text-white dark:text-black shadow-[0_4px_12px_-4px_rgba(22,101,52,0.55)]'
                  : 'text-[#1f2937] dark:text-white'
              }`}
            >
              <Icon size={18} strokeWidth={active ? 2.4 : 2} />
            </span>
            <span
              className={`text-[10px] font-semibold tracking-wide truncate ${
                active ? 'text-[#166534] dark:text-[#A3E635]' : 'text-[#374151] dark:text-white/85'
              }`}
            >
              {item.label}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
