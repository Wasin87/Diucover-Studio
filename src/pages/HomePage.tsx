import {
  ArrowRight,
  BookOpen,
  Cpu,
  FlaskConical,
  GraduationCap,
  Layers,
  Presentation,
} from 'lucide-react';
import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import diuLogo from '../assets/diu-logo.png';
import { DocumentCompressSection } from '../components/DocumentCompressSection';
import { DocumentToolsSection } from '../components/DocumentToolsSection';
import { Footer } from '../components/Footer';
import { MobileNav } from '../components/MobileNav';
import { Navbar } from '../components/Navbar';
import { type CoverType, coverStore, useCoverStore } from '../lib/coverStore';
import { applyPageSeo } from '../lib/seo';

interface CoverCardOption {
  id: CoverType;
  title: string;
  desc: string;
  total: number;
  icon: typeof FlaskConical;
}

const COVER_OPTIONS: CoverCardOption[] = [
  {
    id: 'lab-report',
    title: 'Lab Report',
    desc: 'Understanding · Implementation · Report',
    total: 25,
    icon: FlaskConical,
  },
  {
    id: 'assignment',
    title: 'Course Assignment',
    desc: 'Content · Clarity · Grammar · Format',
    total: 5,
    icon: BookOpen,
  },
  {
    id: 'lab-final',
    title: 'Lab Final',
    desc: 'Understanding · Analysis · Impl · Report',
    total: 40,
    icon: GraduationCap,
  },
  {
    id: 'lab-project-assignment',
    title: 'Lab/Project Report',
    desc: 'Creativity · Content · Problem solving',
    total: 5,
    icon: Layers,
  },
  {
    id: 'lab-performance',
    title: 'Lab Performance',
    desc: 'Lab Work · Lab Assignment · Viva',
    total: 25,
    icon: Cpu,
  },
  {
    id: 'theory-presentation',
    title: 'Theory Presentation',
    desc: 'Delivery · Content · Enthusiasm',
    total: 8,
    icon: Presentation,
  },
];

export function HomePage() {
  const navigate = useNavigate();
  const { selected } = useCoverStore();

  useEffect(() => {
    applyPageSeo({
      title: 'DIU Cover & Document Studio — Cover Page & PDF Tools',
      description:
        'Create official Daffodil International University cover pages with rich text, scan notes, and convert PDF or PPTX to Word and PDF online.',
      path: '/',
    });
  }, []);

  const handleSelect = (id: CoverType) => {
    coverStore.setSelected(id);
    navigate('/form');
  };

  return (
    <div className="min-h-screen pt-12 sm:pt-[52px] lg:pt-14 pb-20 md:pb-8 relative overflow-x-clip">
      <Navbar />

      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 -left-24 w-72 h-72 rounded-full bg-[#BEF264]/35 dark:bg-[#84CC16]/10 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-40 -right-24 w-80 h-80 rounded-full bg-[#65A30D]/15 dark:bg-[#166534]/15 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 dot-grid opacity-35 dark:opacity-20"
      />

      {/* Compact Hero with Fitted DIU Crest Logo */}
      <header className="relative px-3 sm:px-5 lg:px-8 pt-2.5 sm:pt-4 lg:pt-5 pb-2 sm:pb-3 lg:pb-4">
        <div className="max-w-6xl mx-auto flex flex-col items-center text-center">
          <div className="p-0.5 bg-transparent transition-all">
            <img
              src={diuLogo}
              alt="Daffodil International University logo"
              className="h-16 sm:h-24 lg:h-28 w-auto object-contain drop-shadow-md dark:brightness-125 dark:contrast-110 dark:drop-shadow-[0_0_2px_rgba(255,255,255,0.45)] soft-float select-none"
            />
          </div>
          <p className="mt-1 sm:mt-1.5 text-[9px] sm:text-[11px] tracking-[0.22em] text-[#65A30D] dark:text-[#84CC16] font-bold uppercase">
            Daffodil International University
          </p>
          <h1 className="font-display text-lg sm:text-2xl lg:text-3xl font-bold text-[#166534] dark:text-[#A3E635] mt-0.5 text-balance max-w-2xl leading-tight">
            DIU Cover &amp; Document Studio
          </h1>
        </div>
      </header>

      {/* Compact Cover Page Grid */}
      <section
        id="cover-templates"
        aria-labelledby="choose-cover-heading"
        className="relative px-3 sm:px-5 lg:px-8 mt-1 sm:mt-2"
      >
        <div className="max-w-6xl mx-auto">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-0.5 mb-2 sm:mb-3">
            <div>
              <p className="text-[10px] sm:text-[11px] tracking-[0.2em] text-[#65A30D] dark:text-[#84CC16] font-bold uppercase">
                Cover Generator
              </p>
              <h2
                id="choose-cover-heading"
                className="font-display text-base sm:text-xl lg:text-2xl text-[#166534] dark:text-[#A3E635] leading-snug"
              >
                Choose your cover page
              </h2>
            </div>
            <p className="text-[11px] sm:text-xs text-slate-600 dark:text-white/80">
              6 official templates · Multi-student ready
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 sm:gap-2.5 lg:gap-3">
            {COVER_OPTIONS.map((option, idx) => {
              const Icon = option.icon;
              const isActive = selected === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => handleSelect(option.id)}
                  style={{ animationDelay: `${idx * 40}ms` }}
                  className={`card-deep pop-in rounded-xl p-2.5 sm:p-3 lg:p-3.5 text-left active:scale-[.98] flex flex-col justify-between min-h-[86px] sm:min-h-[100px] lg:min-h-[108px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#166534] cursor-pointer ${
                    isActive ? 'is-active lime-glow' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-1.5">
                    <span
                      className={`w-6 h-6 sm:w-7 sm:h-7 lg:w-8 lg:h-8 rounded-lg flex items-center justify-center shrink-0 transition ${
                        isActive
                          ? 'bg-black/15 text-black'
                          : 'bg-white/80 dark:bg-neutral-900 text-[#166534] dark:text-[#A3E635] border border-[#A3E635]/60 dark:border-[#84CC16]/50'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                    </span>
                    <span
                      className={`text-[10px] sm:text-[11px] font-semibold tabular-nums whitespace-nowrap ${
                        isActive ? 'text-black/85' : 'text-[#3f6212] dark:text-[#84CC16]'
                      }`}
                    >
                      {option.total} Marks
                    </span>
                  </div>

                  <div className="mt-1.5 sm:mt-2">
                    <h3
                      className={`font-display text-xs sm:text-sm lg:text-base font-bold leading-tight truncate ${
                        isActive ? 'text-black' : 'text-[#166534] dark:text-[#A3E635]'
                      }`}
                    >
                      {option.title}
                    </h3>
                    <p
                      className={`hidden sm:block text-[11px] lg:text-xs mt-0.5 line-clamp-1 ${
                        isActive ? 'text-black/80' : 'text-[#3f6212]/90 dark:text-white/80'
                      }`}
                    >
                      {option.desc}
                    </p>
                  </div>

                  <div
                    className={`mt-1.5 sm:mt-2 pt-1.5 border-t flex items-center justify-between text-[10px] sm:text-[11px] font-semibold ${
                      isActive
                        ? 'border-black/15 text-black'
                        : 'border-[#65A30D]/20 dark:border-[#84CC16]/25 text-[#166534] dark:text-white'
                    }`}
                  >
                    <span>Open form</span>
                    <ArrowRight className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" aria-hidden="true" />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      <DocumentToolsSection />
      <DocumentCompressSection />

      <Footer />
      <MobileNav current="home" />
    </div>
  );
}
