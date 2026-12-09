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
    <div className="min-h-screen pt-12 sm:pt-14 pb-24 md:pb-10 relative overflow-x-hidden">
      <Navbar />

      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 -left-24 w-72 h-72 rounded-full bg-[#BEF264]/35 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-40 -right-24 w-80 h-80 rounded-full bg-[#65A30D]/15 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 dot-grid opacity-35"
      />

      {/* Hero with Prominent Fitted DIU Crest Logo */}
      <header className="relative px-3 sm:px-6 md:px-10 pt-5 sm:pt-8 pb-4 sm:pb-6">
        <div className="max-w-5xl mx-auto flex flex-col items-center text-center">
          <img
            src={diuLogo}
            alt="Daffodil International University logo"
            className="h-24 sm:h-32 md:h-36 w-auto object-contain drop-shadow-md soft-float"
          />
          <p className="mt-2.5 text-[10px] sm:text-xs tracking-[0.26em] text-[#65A30D] font-bold uppercase">
            Daffodil International University
          </p>
          <h1 className="font-display text-2xl sm:text-3xl md:text-4xl font-bold text-[#166534] mt-1 text-balance max-w-2xl leading-tight">
            DIU Cover &amp; Document Studio
          </h1>
        </div>
      </header>

      {/* Compact Cover Page Grid */}
      <section
        id="cover-templates"
        aria-labelledby="choose-cover-heading"
        className="relative px-3 sm:px-6 md:px-10 mt-2 sm:mt-3"
      >
        <div className="max-w-5xl mx-auto">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-0.5 mb-2.5 sm:mb-4">
            <div>
              <p className="text-[10px] sm:text-[11px] tracking-[0.2em] text-[#65A30D] font-bold uppercase">
                Cover Generator
              </p>
              <h2
                id="choose-cover-heading"
                className="font-display text-base sm:text-2xl text-[#166534] leading-snug"
              >
                Choose your cover page
              </h2>
            </div>
            <p className="text-[11px] sm:text-xs text-slate-600">
              6 official templates · Multi-student ready
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 sm:gap-3.5">
            {COVER_OPTIONS.map((option, idx) => {
              const Icon = option.icon;
              const isActive = selected === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => handleSelect(option.id)}
                  style={{ animationDelay: `${idx * 45}ms` }}
                  className={`card-deep pop-in rounded-xl p-2.5 sm:p-4 text-left active:scale-[.98] flex flex-col justify-between min-h-[104px] sm:min-h-[120px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#166534] cursor-pointer ${
                    isActive ? 'is-active lime-glow' : ''
                  }`}
                >
                  <div className="flex items-start justify-between gap-1.5">
                    <span
                      className={`w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center shrink-0 transition ${
                        isActive
                          ? 'bg-black/15 text-black'
                          : 'bg-white/80 text-[#166534] border border-[#A3E635]/60'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                    </span>
                    <span
                      className={`text-[10px] sm:text-[11px] font-semibold tabular-nums whitespace-nowrap ${
                        isActive ? 'text-black/80' : 'text-[#3f6212]'
                      }`}
                    >
                      {option.total} Marks
                    </span>
                  </div>

                  <div className="mt-2">
                    <h3
                      className={`font-display text-[13px] sm:text-base font-bold leading-tight ${
                        isActive ? 'text-black' : 'text-[#166534]'
                      }`}
                    >
                      {option.title}
                    </h3>
                    <p
                      className={`hidden sm:block text-xs mt-1 line-clamp-1 ${
                        isActive ? 'text-black/80' : 'text-[#3f6212]/90'
                      }`}
                    >
                      {option.desc}
                    </p>
                  </div>

                  <div
                    className={`mt-2 pt-1.5 sm:pt-2 border-t flex items-center justify-between text-[10px] sm:text-[11px] font-semibold ${
                      isActive
                        ? 'border-black/15 text-black'
                        : 'border-[#65A30D]/20 text-[#166534]'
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

      <Footer />
      <MobileNav current="home" />
    </div>
  );
}
