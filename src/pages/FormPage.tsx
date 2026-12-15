import { Sparkles, UserPlus, X } from 'lucide-react';
import { type ChangeEvent, type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import diuLogo from '../assets/diu-logo.png';
import {
  COVER_TITLES,
  TITLE_VARIANTS,
  TOTAL_MARKS,
} from '../components/CoverPage';
import { MobileNav } from '../components/MobileNav';
import { Navbar } from '../components/Navbar';
import { RichTextEditor } from '../components/RichTextEditor';
import {
  type AttachedImage,
  type CoverForm,
  coverStore,
  useCoverStore,
} from '../lib/coverStore';
import {
  type ScanMode,
  applyScanFilter,
  extractPdfPagesAsImages,
} from '../lib/docScanner';
import { extractPptxSlidesAsImages } from '../lib/pptxRenderer';
import { applyPageSeo } from '../lib/seo';
import { hitStat } from '../lib/stats';

function CraftingOverlay() {
  const [typed, setTyped] = useState('');
  const message = 'Crafting your cover page...';

  const particles = useMemo(
    () =>
      Array.from({ length: 18 }).map((_, idx) => ({
        id: idx,
        left: `${((idx * 17 + 7) % 97) + 1}%`,
        duration: `${3 + (idx % 4) * 0.75}s`,
        delay: `${(idx % 5) * 0.4}s`,
        opacity: 0.4 + (idx % 5) * 0.1,
      })),
    [],
  );

  useEffect(() => {
    let i = 0;
    const timer = setInterval(() => {
      i++;
      setTyped(message.slice(0, i));
      if (i >= message.length) clearInterval(timer);
    }, 50);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="fixed inset-0 z-[10000] bg-white/95 dark:bg-black/95 backdrop-blur-md flex flex-col items-center justify-center overflow-hidden px-6">
      <div className="absolute top-0 left-0 h-1.5 progress-bar bg-gradient-to-r from-[#A3E635] via-[#84CC16] to-[#65A30D]" />
      {particles.map((p) => (
        <span
          key={p.id}
          className="particle"
          style={{
            left: p.left,
            animationDuration: p.duration,
            animationDelay: p.delay,
            opacity: p.opacity,
          }}
        />
      ))}

      <div className="relative w-56 h-56 sm:w-64 sm:h-64 flex items-center justify-center">
        <div
          className="absolute inset-0 rounded-full border-4 border-transparent border-t-[#84CC16] border-r-[#65A30D] animate-spin"
          style={{ animationDuration: '1.4s' }}
        />
        <div
          className="absolute inset-3 rounded-full border-2 border-dashed border-[#A3E635] animate-spin"
          style={{ animationDuration: '3s', animationDirection: 'reverse' }}
        />
        <div className="absolute inset-6 rounded-full bg-gradient-to-br from-[#F7FEE7] to-[#ECFCCB] dark:from-black dark:to-neutral-950 border border-[#A3E635]/40 dark:border-[#84CC16]/35 shadow-[0_0_50px_rgba(132,204,22,0.45)] flex items-center justify-center">
          <img
            src={diuLogo}
            alt="Daffodil International University logo"
            className="w-28 h-28 sm:w-32 sm:h-32 object-contain dark:brightness-125 dark:contrast-110 dark:drop-shadow-[0_0_2px_rgba(255,255,255,0.45)] animate-pulse"
            style={{ animationDuration: '2.2s' }}
          />
        </div>
        {[0, 120, 240].map((deg) => (
          <span
            key={deg}
            className="absolute w-3 h-3 rounded-full bg-[#84CC16] shadow-lg"
            style={{
              top: '50%',
              left: '50%',
              transform: `rotate(${deg}deg) translateX(110px)`,
              animation: 'spin-ring 2s linear infinite',
              transformOrigin: '0 0',
            }}
          />
        ))}
      </div>

      <p className="mt-10 font-display text-xl sm:text-2xl text-[#166534] dark:text-[#A3E635] typewriter text-center">
        {typed}
      </p>
      <p className="mt-2 text-xs sm:text-sm text-[#65A30D] dark:text-[#84CC16] tracking-widest uppercase font-semibold">
        Daffodil International University
      </p>
    </div>
  );
}

interface FieldDef {
  key: keyof CoverForm;
  label: string;
  type?: 'date';
}

const OTHER_GROUPS: { title: string; fields: FieldDef[] }[] = [
  {
    title: 'Course Info',
    fields: [
      { key: 'semester', label: 'Semester' },
      { key: 'courseCode', label: 'Course Code' },
      { key: 'courseName', label: 'Course Name' },
    ],
  },
  {
    title: 'Submission Details',
    fields: [
      { key: 'teacherName', label: 'Teacher Name' },
      { key: 'designation', label: 'Designation' },
      { key: 'submissionDate', label: 'Submission Date', type: 'date' },
    ],
  },
];

const SCAN_MODE_OPTIONS: { id: ScanMode; label: string; hint: string }[] = [
  { id: 'original', label: 'Original', hint: 'Untouched original pages' },
  {
    id: 'camscanner-clear',
    label: 'CamScanner Clear',
    hint: 'Bright white paper, crisp text & preserved margins',
  },
  { id: 'bw-document', label: 'Black & White', hint: 'Pure black & white scan' },
  { id: 'sepia', label: 'Sepia', hint: 'Warm classic sepia tone' },
];

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export function FormPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const additionalSectionRef = useRef<HTMLDivElement | null>(null);
  const {
    selected,
    titleVariant,
    form,
    extraStudents,
    extraText,
    extraTextHtml,
    extraTextStyle,
    images,
    scanMode,
  } = useCoverStore();
  const [crafting, setCrafting] = useState(false);
  const shouldOpenAdditional =
    selected === 'theory-presentation' ||
    Boolean((location.state as { openAdditional?: boolean } | null)?.openAdditional) ||
    location.hash === '#additional';
  const [additionalOpen, setAdditionalOpen] = useState(shouldOpenAdditional);
  const [processingFiles, setProcessingFiles] = useState(false);

  useEffect(() => {
    const label = selected ? COVER_TITLES[selected] : 'Cover Form';
    applyPageSeo({
      title: `${label} Cover Page — DIU Cover & Document Studio`,
      description: `Fill student details, format long text, and attach images or PDFs for your Daffodil International University ${label} cover page.`,
      path: '/form',
    });
  }, [selected]);

  useEffect(() => {
    if (!selected) {
      navigate('/', { replace: true });
    }
  }, [selected, navigate]);

  useEffect(() => {
    const navState = location.state as { openAdditional?: boolean } | null;
    if (navState?.openAdditional || location.hash === '#additional') {
      setAdditionalOpen(true);
      const timer = setTimeout(() => {
        const el = additionalSectionRef.current;
        if (el) {
          const top = el.getBoundingClientRect().top + window.scrollY - 68;
          window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
        }
      }, 140);
      return () => clearTimeout(timer);
    }
  }, [location.state, location.hash]);

  if (!selected) return null;

  const variants = TITLE_VARIANTS[selected];

  const handleScanModeChange = async (nextMode: ScanMode) => {
    coverStore.setScanMode(nextMode);
    if (!images.length) return;
    setProcessingFiles(true);
    try {
      const updated = await Promise.all(
        images.map(async (img) => ({
          ...img,
          dataUrl:
            nextMode === 'original'
              ? img.originalDataUrl
              : await applyScanFilter(img.originalDataUrl, nextMode),
        })),
      );
      coverStore.replaceImages(updated);
    } catch {
      toast.error('Failed to apply scan filter.');
    } finally {
      setProcessingFiles(false);
    }
  };

  const isTheoryPresentation = selected === 'theory-presentation';

  const handleAttachmentFiles = async (fileList: FileList | null) => {
    if (!fileList || !fileList.length) return;
    const files = Array.from(fileList);
    const isPptxFile = (f: File) =>
      f.name.toLowerCase().endsWith('.pptx') ||
      f.type ===
        'application/vnd.openxmlformats-officedocument.presentationml.presentation';
    const isPdfFile = (f: File) =>
      f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf');

    if (!isTheoryPresentation && files.some(isPptxFile)) {
      toast.info('.pptx upload is supported for Theory Presentation Assessment only.');
    }

    const validFiles = files.filter(
      (f) =>
        f.type.startsWith('image/') ||
        isPdfFile(f) ||
        (isTheoryPresentation && isPptxFile(f)),
    );
    if (!validFiles.length) {
      toast.error(
        isTheoryPresentation
          ? 'Please select PPTX, PDF, or image files.'
          : 'Please select image or PDF files.',
      );
      return;
    }

    setProcessingFiles(true);
    const hasPptx = validFiles.some(isPptxFile);
    const hasPdf = validFiles.some(isPdfFile);
    const toastId = toast.loading(
      hasPptx
        ? 'Converting PPTX slides & preparing pages...'
        : hasPdf
          ? 'Extracting PDF pages & enhancing...'
          : 'Enhancing document pages...',
    );

    try {
      const effectiveMode: ScanMode = scanMode;

      const created: AttachedImage[] = [];
      for (const file of validFiles) {
        if (isTheoryPresentation && isPptxFile(file)) {
          const slides = await extractPptxSlidesAsImages(file);
          for (const slide of slides) {
            const processed =
              effectiveMode === 'original'
                ? slide.originalDataUrl
                : await applyScanFilter(slide.originalDataUrl, effectiveMode);
            created.push({
              id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
              originalDataUrl: slide.originalDataUrl,
              dataUrl: processed,
              name: slide.name,
              sourceType: 'pptx',
            });
          }
        } else if (isPdfFile(file)) {
          const pdfPages = await extractPdfPagesAsImages(file);
          for (const page of pdfPages) {
            const enhanced =
              effectiveMode === 'original'
                ? page.originalDataUrl
                : await applyScanFilter(page.originalDataUrl, effectiveMode);
            created.push({
              id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
              originalDataUrl: page.originalDataUrl,
              dataUrl: enhanced,
              name: page.name,
              sourceType: 'pdf',
            });
          }
        } else {
          const originalDataUrl = await readFileAsDataUrl(file);
          const enhanced =
            effectiveMode === 'original'
              ? originalDataUrl
              : await applyScanFilter(originalDataUrl, effectiveMode);
          created.push({
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
            originalDataUrl,
            dataUrl: enhanced,
            name: file.name,
            sourceType: 'image',
          });
        }
      }

      if (!created.length) {
        toast.error('No pages or slides found in the selected file(s).', { id: toastId });
        return;
      }

      coverStore.addImages(created);
      toast.success(
        `${created.length} page${created.length > 1 ? 's' : ''} added`,
        { id: toastId },
      );
    } catch (err) {
      console.error(err);
      toast.error('Failed to process one or more files.', { id: toastId });
    } finally {
      setProcessingFiles(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (processingFiles) {
      toast.info('Please wait while your pages finish processing...');
      return;
    }
    setCrafting(true);
    void hitStat('generates');

    const cleanedExtraStudents = extraStudents
      .map((s) => ({
        ...s,
        name: s.name.trim(),
        studentId: s.studentId.trim(),
      }))
      .filter((s) => s.name.length > 0 || s.studentId.length > 0);

    setTimeout(() => {
      coverStore.setGenerated({
        ...form,
        type: selected,
        titleVariant: variants ? titleVariant || variants[0] : undefined,
        extraStudents: cleanedExtraStudents,
        extraText,
        extraTextHtml,
        extraTextStyle,
        images,
        scanMode,
      });
      setCrafting(false);
      toast.success('Cover page generated!', {
        description: 'Opening preview & download...',
      });
      navigate('/preview');
    }, 1500);
  };

  return (
    <div className="min-h-screen pt-12 sm:pt-[52px] lg:pt-14 pb-20 md:pb-10 overflow-x-hidden">
      <Navbar />
      {crafting && <CraftingOverlay />}

      <header className="px-3 sm:px-5 lg:px-8 pt-2.5 sm:pt-4 pb-1.5">
        <div className="max-w-4xl mx-auto flex items-center justify-between gap-2 sm:gap-3">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-[#166534] dark:text-[#A3E635] bg-white/80 dark:bg-neutral-900 hover:bg-white dark:hover:bg-neutral-800 px-2.5 sm:px-3 py-1.5 rounded-lg border border-[#A3E635]/50 dark:border-[#84CC16]/50 transition shrink-0"
          >
            <span aria-hidden="true">←</span> Back
          </Link>
          <div className="text-right min-w-0">
            <p className="text-[10px] sm:text-xs tracking-[0.22em] text-[#65A30D] dark:text-[#84CC16] font-semibold uppercase">
              Step 2 of 3
            </p>
            <h1 className="font-display text-base sm:text-xl lg:text-2xl text-[#166534] dark:text-[#A3E635] leading-tight truncate">
              {COVER_TITLES[selected]}
            </h1>
          </div>
        </div>
      </header>

      <section className="px-2.5 sm:px-5 lg:px-8 mt-1 sm:mt-2.5">
        <div className="max-w-4xl mx-auto bg-white/95 dark:bg-[#0a0a0a]/95 backdrop-blur-xl border border-[#A3E635]/40 dark:border-[#84CC16]/45 shadow-[0_12px_45px_-12px_rgba(22,101,52,0.15)] dark:shadow-[0_12px_45px_-12px_rgba(0,0,0,0.85)] rounded-2xl p-3.5 sm:p-5 lg:p-6 slide-in-right">
          <h2 className="font-display text-base sm:text-xl text-[#14532d] dark:text-[#A3E635] font-bold mb-0.5">
            Fill in your details
          </h2>
          <p className="text-[11px] sm:text-xs text-slate-600 dark:text-white/80 mb-3 sm:mb-4">
            First student is required; additional students are optional. Total mark:{' '}
            <strong className="text-[#166534] dark:text-[#A3E635]">{TOTAL_MARKS[selected]}</strong>
          </p>

          <form onSubmit={handleSubmit} className="space-y-3.5 sm:space-y-5">
            {variants && (
              <div>
                <h3 className="text-[10px] sm:text-xs uppercase tracking-widest text-[#65A30D] dark:text-[#84CC16] font-bold mb-3">
                  Cover Page Title
                </h3>
                <select
                  aria-label="Cover page title"
                  value={titleVariant || variants[0]}
                  onChange={(e) => coverStore.setTitleVariant(e.target.value)}
                  className="w-full rounded-2xl border border-[#A3E635] dark:border-[#84CC16]/60 bg-white dark:bg-neutral-950 px-4 py-3 text-sm sm:text-base font-semibold text-[#166534] dark:text-white outline-none focus:ring-2 focus:ring-[#65A30D] dark:focus:ring-[#84CC16]"
                >
                  {variants.map((variant) => (
                    <option key={variant} value={variant}>
                      {variant}
                    </option>
                  ))}
                </select>
                <p className="mt-2 text-xs text-gray-600 dark:text-white/75">
                  This title will be printed on the generated cover page.
                </p>
              </div>
            )}

            <div>
              <div className="flex items-center justify-between gap-3 mb-3">
                <h3 className="text-[10px] sm:text-xs uppercase tracking-widest text-[#65A30D] dark:text-[#84CC16] font-bold">
                  Student Info
                </h3>
                <button
                  type="button"
                  onClick={() => coverStore.addExtraStudent()}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#F7FEE7] dark:bg-neutral-900 hover:bg-[#ECFCCB] dark:hover:bg-neutral-800 border border-[#A3E635] dark:border-[#84CC16]/60 px-3 py-1.5 text-xs font-semibold text-[#166534] dark:text-[#A3E635] transition active:scale-95"
                >
                  <UserPlus size={14} aria-hidden="true" />
                  <span>Add Student</span>
                </button>
              </div>

              <div className="space-y-3 sm:space-y-4">
                {extraStudents.length > 0 ? (
                  <div className="rounded-2xl border border-[#84CC16]/50 dark:border-[#84CC16]/50 bg-white/70 dark:bg-neutral-950/90 p-3.5 sm:p-4">
                    <div className="flex items-center justify-between mb-2.5">
                      <span className="text-xs font-bold text-[#166534] dark:text-[#A3E635]">
                        Student 1{' '}
                        <span className="ml-1 text-[10px] font-semibold text-[#65A30D] dark:text-[#84CC16] uppercase tracking-wider">
                          Required
                        </span>
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                      <div className="float-label">
                        <input
                          id="studentName"
                          type="text"
                          placeholder=" "
                          required
                          value={form.studentName}
                          onChange={(e) => coverStore.updateField('studentName', e.target.value)}
                        />
                        <label htmlFor="studentName">Student Name</label>
                      </div>
                      <div className="float-label">
                        <input
                          id="studentId"
                          type="text"
                          placeholder=" "
                          required
                          value={form.studentId}
                          onChange={(e) => coverStore.updateField('studentId', e.target.value)}
                        />
                        <label htmlFor="studentId">Student ID</label>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                    <div className="float-label">
                      <input
                        id="studentName"
                        type="text"
                        placeholder=" "
                        required
                        value={form.studentName}
                        onChange={(e) => coverStore.updateField('studentName', e.target.value)}
                      />
                      <label htmlFor="studentName">Student Name</label>
                    </div>
                    <div className="float-label">
                      <input
                        id="studentId"
                        type="text"
                        placeholder=" "
                        required
                        value={form.studentId}
                        onChange={(e) => coverStore.updateField('studentId', e.target.value)}
                      />
                      <label htmlFor="studentId">Student ID</label>
                    </div>
                  </div>
                )}

                {extraStudents.map((student, index) => (
                  <div
                    key={student.id}
                    className="rounded-2xl border border-[#A3E635]/50 dark:border-[#84CC16]/50 bg-white/55 dark:bg-neutral-950/90 p-3.5 sm:p-4 pop-in"
                  >
                    <div className="flex items-center justify-between mb-2.5">
                      <span className="text-xs font-bold text-[#166534] dark:text-[#A3E635]">
                        Student {index + 2}{' '}
                        <span className="ml-1 text-[10px] font-medium text-gray-500 dark:text-white/70 uppercase tracking-wider">
                          Optional
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => coverStore.removeExtraStudent(student.id)}
                        aria-label={`Remove Student ${index + 2}`}
                        className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-red-50 dark:bg-red-950/70 hover:bg-red-100 dark:hover:bg-red-900/80 text-red-600 dark:text-red-400 transition"
                      >
                        <X size={14} />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
                      <div className="float-label">
                        <input
                          id={`extra-name-${student.id}`}
                          type="text"
                          placeholder=" "
                          value={student.name}
                          onChange={(e) =>
                            coverStore.updateExtraStudent(student.id, 'name', e.target.value)
                          }
                        />
                        <label htmlFor={`extra-name-${student.id}`}>
                          Student Name (Optional)
                        </label>
                      </div>
                      <div className="float-label">
                        <input
                          id={`extra-id-${student.id}`}
                          type="text"
                          placeholder=" "
                          value={student.studentId}
                          onChange={(e) =>
                            coverStore.updateExtraStudent(student.id, 'studentId', e.target.value)
                          }
                        />
                        <label htmlFor={`extra-id-${student.id}`}>
                          Student ID (Optional)
                        </label>
                      </div>
                    </div>
                  </div>
                ))}

                <div className="grid grid-cols-2 gap-2.5 sm:gap-3.5">
                  <div className="float-label">
                    <input
                      id="batch"
                      type="text"
                      placeholder=" "
                      required
                      value={form.batch}
                      onChange={(e) => coverStore.updateField('batch', e.target.value)}
                    />
                    <label htmlFor="batch">Batch</label>
                  </div>
                  <div className="float-label">
                    <input
                      id="section"
                      type="text"
                      placeholder=" "
                      required
                      value={form.section}
                      onChange={(e) => coverStore.updateField('section', e.target.value)}
                    />
                    <label htmlFor="section">Section</label>
                  </div>
                </div>
              </div>
            </div>

            {OTHER_GROUPS.map((group) => (
              <div key={group.title}>
                <h3 className="text-[10px] sm:text-xs uppercase tracking-widest text-[#65A30D] dark:text-[#84CC16] font-bold mb-2.5">
                  {group.title}
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5 sm:gap-3.5">
                  {group.fields.map((field) => {
                    const isDate = field.type === 'date';
                    return (
                      <div
                        key={field.key}
                        className={`float-label${isDate ? ' is-date' : ''}`}
                      >
                        <input
                          id={field.key}
                          type={isDate ? 'date' : 'text'}
                          placeholder=" "
                          required
                          value={form[field.key]}
                          onChange={(e) => coverStore.updateField(field.key, e.target.value)}
                          onClick={(e) => {
                            if (!isDate) return;
                            const input = e.currentTarget as HTMLInputElement & {
                              showPicker?: () => void;
                            };
                            try {
                              input.showPicker?.();
                            } catch {
                              // Ignore unsupported showPicker
                            }
                          }}
                        />
                        <label htmlFor={field.key}>{field.label}</label>
                        {isDate && (
                          <span className="date-icon" aria-hidden="true">
                            <svg
                              width="16"
                              height="16"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            >
                              <rect x="3" y="4" width="18" height="18" rx="2" />
                              <path d="M16 2v4M8 2v4M3 10h18" />
                            </svg>
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}

            <div
              id="additional-content"
              ref={additionalSectionRef}
              className="rounded-2xl sm:rounded-3xl border border-[#A3E635]/50 dark:border-[#84CC16]/50 bg-white/40 dark:bg-neutral-950/80 overflow-hidden"
            >
              <button
                type="button"
                onClick={() => setAdditionalOpen((open) => !open)}
                className="w-full flex items-center justify-between gap-3 px-3.5 sm:px-5 py-3 sm:py-4 text-left hover:bg-white/50 dark:hover:bg-neutral-900 transition-colors cursor-pointer"
                aria-expanded={additionalOpen}
              >
                <h3 className="text-[10px] sm:text-xs uppercase tracking-widest text-[#65A30D] dark:text-[#A3E635] font-bold">
                  Additional Content (Optional)
                </h3>
                <span
                  className={`shrink-0 w-8 h-8 rounded-full bg-[#F7FEE7] dark:bg-neutral-900 border border-[#A3E635]/60 dark:border-[#84CC16]/60 flex items-center justify-center text-[#166534] dark:text-[#A3E635] transition-transform duration-300 ${
                    additionalOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                >
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="m6 9 6 6 6-6" />
                  </svg>
                </span>
              </button>

              <div className={`accordion-body ${additionalOpen ? 'is-open' : ''}`}>
                <div className="px-3 sm:px-5 pb-4 sm:pb-6 pt-1">
                  <RichTextEditor
                    plainText={extraText}
                    html={extraTextHtml}
                    docStyle={extraTextStyle}
                    onContentChange={(text, html) =>
                      coverStore.setExtraTextContent(text, html)
                    }
                    onStyleChange={(partial) => coverStore.setExtraTextStyle(partial)}
                  />

                  <div className="rounded-xl sm:rounded-2xl border-2 border-dashed border-[#A3E635] dark:border-[#84CC16]/70 bg-[#F7FEE7]/60 dark:bg-black/80 p-3 sm:p-5 space-y-3 sm:space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-2.5 sm:pb-3 border-b border-[#A3E635]/40 dark:border-[#84CC16]/35">
                      <div className="flex items-center gap-1.5 text-[11px] sm:text-xs font-bold text-[#166534] dark:text-[#A3E635]">
                        <Sparkles size={14} className="text-[#65A30D] dark:text-[#84CC16]" />
                        <span>Document Scan Style</span>
                      </div>
                      <div className="flex flex-wrap gap-1 sm:gap-1.5">
                        {SCAN_MODE_OPTIONS.map((opt) => {
                          const active = scanMode === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              disabled={processingFiles}
                              title={opt.hint}
                              onClick={() => void handleScanModeChange(opt.id)}
                              className={`px-2.5 sm:px-3 py-1 rounded-full text-[11px] sm:text-xs font-semibold transition border ${
                                active
                                  ? 'bg-[#166534] dark:bg-[#84CC16] text-white dark:text-black border-[#166534] dark:border-[#84CC16] shadow-sm'
                                  : 'bg-white dark:bg-neutral-900 text-[#166534] dark:text-[#A3E635] border-[#A3E635] dark:border-[#84CC16]/50 hover:bg-[#ECFCCB] dark:hover:bg-neutral-800'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <label
                      htmlFor="imageUpload"
                      className="flex flex-col items-center justify-center cursor-pointer text-center py-3"
                    >
                      <span className="text-2xl sm:text-3xl mb-1.5 sm:mb-2">
                        {isTheoryPresentation ? '📊' : '📄'}
                      </span>
                      <span className="font-semibold text-[#166534] dark:text-[#A3E635] text-xs sm:text-base">
                        {isTheoryPresentation
                          ? 'Upload PPTX, PDF, or Images'
                          : 'Upload Images or PDF'}
                      </span>
                      <span className="text-[11px] sm:text-xs text-gray-600 dark:text-white/75 mt-1 max-w-md">
                        {isTheoryPresentation
                          ? 'Upload your .pptx slides, PDF, or images. Every slide and page will be added full-page after the presentation cover.'
                          : 'Add photos or PDF files. Kept Original by default, or pick CamScanner Clear, Black & White, or Sepia above.'}
                      </span>
                      <input
                        id="imageUpload"
                        type="file"
                        accept={
                          isTheoryPresentation
                            ? 'image/*,application/pdf,.pdf,.pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation'
                            : 'image/*,application/pdf,.pdf'
                        }
                        multiple
                        className="hidden"
                        onChange={(e: ChangeEvent<HTMLInputElement>) => {
                          void handleAttachmentFiles(e.target.files);
                          e.target.value = '';
                        }}
                      />
                    </label>

                    {images.length > 0 && (
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <span className="text-xs font-semibold text-[#65A30D] dark:text-[#A3E635]">
                            {images.length} full page{images.length > 1 ? 's' : ''} ready
                          </span>
                          <button
                            type="button"
                            onClick={() => coverStore.clearImages()}
                            className="text-xs text-red-600 dark:text-red-400 hover:underline"
                          >
                            Clear all
                          </button>
                        </div>
                        <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2">
                          {images.map((img, idx) => (
                            <div
                              key={img.id}
                              className="relative aspect-[794/1123] rounded-lg overflow-hidden border border-[#A3E635]/60 bg-white shadow-sm group"
                            >
                              <img
                                src={img.dataUrl}
                                alt={`Page ${idx + 1}: ${img.name}`}
                                className="w-full h-full object-contain bg-white"
                              />
                              <span className="absolute bottom-1 left-1 rounded bg-black/65 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                                P{idx + 2}
                              </span>
                              <button
                                type="button"
                                onClick={() => coverStore.removeImage(img.id)}
                                className="absolute top-1 right-1 w-6 h-6 rounded-full bg-black/60 text-white text-xs flex items-center justify-center opacity-80 hover:opacity-100"
                                aria-label="Remove"
                              >
                                ✕
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={processingFiles}
              className="btn-lime w-full py-2.5 sm:py-3.5 rounded-xl sm:rounded-2xl font-display font-semibold text-sm sm:text-lg tracking-wide text-white dark:text-black disabled:opacity-60 cursor-pointer"
            >
              {processingFiles ? 'Processing Pages...' : '✨ Generate Cover Page'}
            </button>
          </form>
        </div>
      </section>

      <MobileNav current="form" />
    </div>
  );
}
