import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  FileText,
  FileType2,
  Presentation,
  UploadCloud,
  X,
} from 'lucide-react';
import { type ChangeEvent, type DragEvent, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { launchSuccessConfetti } from '../lib/confetti';
import {
  type ConvertedDocumentResult,
  convertPdfToDocx,
  convertPdfToPptxConverter,
  convertPptxToDocx,
  convertPptxToPdf,
  downloadConvertedFile,
} from '../lib/docConverters';

type ConverterToolId = 'pdf-to-word' | 'pdf-to-pptx' | 'pptx-to-pdf' | 'pptx-to-word';

interface ConverterDef {
  id: ConverterToolId;
  title: string;
  shortTitle: string;
  subtitle: string;
  accept: string;
  acceptHint: string;
  formatLabel: string;
  outputExt: string;
  icon: typeof FileText;
}

const CONVERTER_TOOLS: ConverterDef[] = [
  {
    id: 'pdf-to-word',
    title: 'PDF to Word',
    shortTitle: 'PDF to Word',
    subtitle: 'Exact page layout, graphics & editable Word text',
    accept: '.pdf,application/pdf',
    acceptHint: 'Select a .pdf file',
    formatLabel: 'PDF → DOCX',
    outputExt: '.DOCX',
    icon: FileText,
  },
  {
    id: 'pdf-to-pptx',
    title: 'PDF to PPTX',
    shortTitle: 'PDF to PPTX',
    subtitle: 'Convert PDF pages into PowerPoint slides',
    accept: '.pdf,application/pdf',
    acceptHint: 'Select a .pdf file',
    formatLabel: 'PDF → PPTX',
    outputExt: '.PPTX',
    icon: Presentation,
  },
  {
    id: 'pptx-to-pdf',
    title: 'PPTX to PDF',
    shortTitle: 'PPTX to PDF',
    subtitle: 'High-resolution slides exported edge-to-edge as PDF',
    accept:
      '.pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation',
    acceptHint: 'Select a .pptx file',
    formatLabel: 'PPTX → PDF',
    outputExt: '.PDF',
    icon: Presentation,
  },
  {
    id: 'pptx-to-word',
    title: 'PPTX to Word',
    shortTitle: 'PPTX to Word',
    subtitle: 'Original slide design with editable boxes & tables',
    accept:
      '.pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation',
    acceptHint: 'Select a .pptx file',
    formatLabel: 'PPTX → DOCX',
    outputExt: '.DOCX',
    icon: FileType2,
  },
];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function DocumentToolsSection() {
  const [activeToolId, setActiveToolId] = useState<ConverterToolId>('pdf-to-word');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [converting, setConverting] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [progressText, setProgressText] = useState<string>('');
  const [dragActive, setDragActive] = useState(false);
  const [convertedResult, setConvertedResult] =
    useState<ConvertedDocumentResult | null>(null);
  const [activePreviewPage, setActivePreviewPage] = useState(0);
  const [previewViewMode, setPreviewViewMode] = useState<'word' | 'visual' | 'text'>(
    'word',
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pageRefs = useRef<(HTMLDivElement | null)[]>([]);

  const activeTool =
    CONVERTER_TOOLS.find((t) => t.id === activeToolId) || CONVERTER_TOOLS[0];

  const resetConversionState = () => {
    setConvertedResult(null);
    setActivePreviewPage(0);
    setPreviewViewMode('word');
    setProgressText('');
    pageRefs.current = [];
  };

  useEffect(() => {
    if (!isModalOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !converting) {
        setIsModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isModalOpen, converting]);

  const handleOpenToolModal = (toolId: ConverterToolId) => {
    if (converting) return;
    setActiveToolId(toolId);
    setSelectedFile(null);
    resetConversionState();
    setIsModalOpen(true);
  };

  const handleCloseModal = () => {
    if (converting) return;
    setIsModalOpen(false);
  };

  const validateAndSetFile = (file: File | undefined) => {
    if (!file) return;
    const lower = file.name.toLowerCase();
    const isPdf = lower.endsWith('.pdf') || file.type === 'application/pdf';
    const isPptx =
      lower.endsWith('.pptx') ||
      file.type ===
        'application/vnd.openxmlformats-officedocument.presentationml.presentation';

    if ((activeToolId === 'pdf-to-word' || activeToolId === 'pdf-to-pptx') && !isPdf) {
      toast.error('Please upload a valid .pdf file for this converter.');
      return;
    }
    if (
      (activeToolId === 'pptx-to-pdf' || activeToolId === 'pptx-to-word') &&
      !isPptx
    ) {
      toast.error('Please upload a valid .pptx presentation file.');
      return;
    }
    setSelectedFile(file);
    resetConversionState();
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    if (converting) return;
    validateAndSetFile(e.dataTransfer.files?.[0]);
  };

  const handleConvert = async () => {
    if (!selectedFile || converting) return;
    setConverting(true);
    setConvertedResult(null);
    setActivePreviewPage(0);
    setProgressText('Starting conversion...');
    const toastId = toast.loading(`Converting ${selectedFile.name}...`);

    try {
      let result: ConvertedDocumentResult;
      if (activeToolId === 'pdf-to-word') {
        result = await convertPdfToDocx(selectedFile, setProgressText);
      } else if (activeToolId === 'pdf-to-pptx') {
        result = await convertPdfToPptxConverter(selectedFile, setProgressText);
      } else if (activeToolId === 'pptx-to-pdf') {
        result = await convertPptxToPdf(selectedFile, setProgressText);
      } else {
        result = await convertPptxToDocx(selectedFile, setProgressText);
      }
      setConvertedResult(result);
      setActivePreviewPage(0);
      setPreviewViewMode(result.pages[0]?.wordPreviewDataUrl ? 'word' : 'visual');
      setProgressText(
        `Preview ready (${result.pages.length} ${result.pages.length === 1 ? 'page' : 'pages'})`,
      );
      toast.success('Preview ready! Review your converted pages below.', {
        id: toastId,
      });
    } catch (err) {
      console.error(err);
      const message =
        err instanceof Error
          ? err.message
          : 'Conversion failed. Please try another file.';
      toast.error(message, { id: toastId });
      setProgressText('');
    } finally {
      setConverting(false);
    }
  };

  const handleDownloadConverted = async () => {
    if (!convertedResult || downloading) return;
    setDownloading(true);
    try {
      await downloadConvertedFile(convertedResult.blob, convertedResult.filename);
      launchSuccessConfetti();
      toast.success(`Downloaded ${convertedResult.filename}`);
    } catch (err) {
      console.error(err);
      toast.error('Failed to download file. Please try again.');
    } finally {
      setDownloading(false);
    }
  };

  const jumpToPage = (idx: number) => {
    const total = convertedResult?.pages.length ?? 0;
    if (!total) return;
    const clamped = Math.min(Math.max(0, idx), total - 1);
    setActivePreviewPage(clamped);
    pageRefs.current[clamped]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const totalPreviewPages = convertedResult?.pages.length ?? 0;
  const safePageIdx = Math.min(
    Math.max(0, activePreviewPage),
    Math.max(0, totalPreviewPages - 1),
  );
  const firstPage = convertedResult?.pages[0] ?? null;
  const hasWordPreview = Boolean(firstPage?.wordPreviewDataUrl);
  const hasExtractedText = Boolean(
    convertedResult?.pages.some((p) => Boolean(p.extractedTextPreview)),
  );

  return (
    <section
      id="converters"
      aria-labelledby="featured-converters-heading"
      className="relative px-3 sm:px-5 lg:px-8 mt-4 sm:mt-6 lg:mt-7"
    >
      <div className="max-w-6xl mx-auto">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-0.5 mb-2 sm:mb-3">
          <div>
            <p className="text-[10px] sm:text-[11px] tracking-[0.2em] text-[#65A30D] dark:text-[#84CC16] font-bold uppercase">
              Document Tools
            </p>
            <h2
              id="featured-converters-heading"
              className="font-display text-base sm:text-xl lg:text-2xl text-[#166534] dark:text-[#A3E635] leading-snug"
            >
              Document Converter Tools
            </h2>
          </div>
          <p className="text-[11px] sm:text-xs text-slate-600 dark:text-white/80">
            Click any card to convert &amp; preview before downloading.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-2.5 lg:gap-3">
          {CONVERTER_TOOLS.map((tool) => {
            const Icon = tool.icon;
            const isActive = isModalOpen && activeToolId === tool.id;
            return (
              <button
                key={tool.id}
                type="button"
                onClick={() => handleOpenToolModal(tool.id)}
                className={`card-deep rounded-xl p-2.5 sm:p-3 lg:p-3.5 text-left active:scale-[.98] flex flex-col justify-between transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#166534] cursor-pointer ${
                  isActive ? 'is-active lime-glow' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-1.5">
                  <span
                    className={`w-7 h-7 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center shrink-0 transition ${
                      isActive
                        ? 'bg-black/15 text-black'
                        : 'bg-white/80 dark:bg-neutral-900 text-[#166534] dark:text-[#A3E635] border border-[#A3E635]/60 dark:border-[#84CC16]/50'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                  </span>
                  <span
                    className={`hidden sm:inline-flex items-center gap-1 text-[11px] font-semibold whitespace-nowrap ${
                      isActive ? 'text-black/80' : 'text-[#3f6212] dark:text-[#84CC16]'
                    }`}
                  >
                    {tool.formatLabel}
                  </span>
                </div>

                <div className="mt-2">
                  <h3
                    className={`font-display text-xs sm:text-base font-bold leading-tight truncate ${
                      isActive ? 'text-black' : 'text-[#166534] dark:text-[#A3E635]'
                    }`}
                  >
                    {tool.shortTitle}
                  </h3>
                  <p
                    className={`hidden sm:block text-xs mt-1 line-clamp-2 ${
                      isActive ? 'text-black/80' : 'text-[#3f6212]/90 dark:text-white/80'
                    }`}
                  >
                    {tool.subtitle}
                  </p>
                </div>

                <div
                  className={`mt-2 pt-1.5 sm:pt-2 border-t flex items-center justify-between text-[10px] sm:text-[11px] font-semibold ${
                    isActive
                      ? 'border-black/15 text-black'
                      : 'border-[#65A30D]/20 dark:border-[#84CC16]/25 text-[#166534] dark:text-white'
                  }`}
                >
                  <span className="truncate">Open {tool.outputExt}</span>
                  <ArrowRight className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" aria-hidden="true" />
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Converter Modal with Static Fixed Action & Download Bar */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-1.5 sm:p-4 lg:p-6 bg-black/75 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="converter-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) handleCloseModal();
          }}
        >
          <div className="w-full max-w-4xl lg:max-w-5xl max-h-[94dvh] sm:max-h-[90dvh] flex flex-col overflow-hidden rounded-2xl bg-white dark:bg-black border-2 border-[#84CC16]/80 shadow-2xl pop-in">
            {/* Fixed Modal Header (Non-scrolling) */}
            <div className="shrink-0 bg-white dark:bg-black px-3 sm:px-5 pt-2.5 sm:pt-3 pb-2 border-b border-[#A3E635]/40 dark:border-[#84CC16]/30">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
                  <span className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl bg-[#ECFCCB] dark:bg-neutral-900 border border-[#A3E635] dark:border-[#84CC16]/60 flex items-center justify-center text-[#166534] dark:text-[#A3E635] shrink-0">
                    <activeTool.icon className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
                  </span>
                  <div className="min-w-0">
                    <h3
                      id="converter-modal-title"
                      className="font-display text-sm sm:text-lg font-bold text-[#166534] dark:text-[#A3E635] truncate"
                    >
                      {activeTool.title} Converter
                    </h3>
                    <p className="text-[11px] sm:text-xs text-slate-600 dark:text-white/75 truncate">
                      {activeTool.subtitle}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                  <span className="hidden sm:inline-block text-xs font-bold px-2.5 py-1 rounded-lg bg-[#ECFCCB] dark:bg-neutral-900 text-[#166534] dark:text-[#A3E635] border border-[#A3E635]/70 dark:border-[#84CC16]/50 whitespace-nowrap">
                    {activeTool.formatLabel}
                  </span>
                  <button
                    type="button"
                    disabled={converting}
                    onClick={handleCloseModal}
                    aria-label="Close converter modal"
                    className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-slate-100 dark:bg-neutral-900 text-slate-700 dark:text-white hover:bg-red-50 dark:hover:bg-red-950/60 hover:text-red-600 flex items-center justify-center transition disabled:opacity-40 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Quick Tool Switcher */}
              <div className="flex flex-wrap items-center gap-1 sm:gap-1.5 mt-2 sm:mt-3">
                {CONVERTER_TOOLS.map((tool) => {
                  const selected = tool.id === activeToolId;
                  return (
                    <button
                      key={tool.id}
                      type="button"
                      disabled={converting}
                      onClick={() => handleOpenToolModal(tool.id)}
                      className={`px-2 sm:px-2.5 py-1 rounded-lg text-[11px] sm:text-xs font-semibold transition cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50 ${
                        selected
                          ? 'bg-[#166534] dark:bg-[#84CC16] text-white dark:text-black shadow-xs'
                          : 'bg-[#F7FEE7] dark:bg-neutral-900 text-[#166534] dark:text-white border border-[#A3E635]/60 dark:border-[#84CC16]/40 hover:bg-[#ECFCCB] dark:hover:bg-neutral-800'
                      }`}
                    >
                      {tool.shortTitle}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Static Fixed Action & Download Bar (Always visible when scrolling preview pages) */}
            <div className="shrink-0 bg-[#F7FEE7]/95 dark:bg-neutral-950 border-b-2 border-[#84CC16]/70 px-3 sm:px-5 py-2 shadow-[0_8px_20px_-8px_rgba(22,101,52,0.18)] dark:shadow-[0_8px_20px_-8px_rgba(0,0,0,0.85)] overflow-hidden">
              <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2">
                <div className="min-w-0 flex-1">
                  {convertedResult ? (
                    <>
                      <p className="text-xs sm:text-sm font-bold text-[#166534] dark:text-[#A3E635] truncate">
                        {convertedResult.filename}
                      </p>
                      <p className="text-[11px] text-slate-600 dark:text-white/75 tabular-nums truncate">
                        {totalPreviewPages} {totalPreviewPages === 1 ? 'page' : 'pages'} ·{' '}
                        {formatBytes(convertedResult.fileSizeBytes)}
                        {firstPage?.ocrApplied ? ' · OCR' : ''}
                      </p>
                    </>
                  ) : selectedFile ? (
                    <>
                      <p className="text-xs sm:text-sm font-bold text-[#166534] dark:text-white truncate">
                        {selectedFile.name}
                      </p>
                      <p className="text-[11px] text-slate-600 dark:text-white/75 tabular-nums truncate">
                        {formatBytes(selectedFile.size)}
                        {progressText ? ` · ${progressText}` : ' · Ready'}
                      </p>
                    </>
                  ) : (
                    <>
                      <p className="text-xs sm:text-sm font-semibold text-[#166534] dark:text-white truncate">
                        No file selected
                      </p>
                      <p className="text-[11px] text-slate-600 dark:text-white/75 truncate">
                        {activeTool.acceptHint} below
                      </p>
                    </>
                  )}
                </div>

                {/* Static Pinned Action Buttons */}
                <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 ml-auto">
                  {selectedFile && (
                    <button
                      type="button"
                      disabled={converting}
                      onClick={() => void handleConvert()}
                      className="px-2.5 sm:px-3.5 h-8 sm:h-9 rounded-lg sm:rounded-xl font-semibold text-[11px] sm:text-sm inline-flex items-center gap-1 sm:gap-1.5 whitespace-nowrap shrink-0 cursor-pointer border border-[#166534]/30 dark:border-[#84CC16]/60 bg-white dark:bg-neutral-900 text-[#166534] dark:text-[#A3E635] hover:bg-[#ECFCCB] dark:hover:bg-neutral-800 transition disabled:opacity-50"
                    >
                      {converting ? (
                        <span className="inline-block w-3.5 h-3.5 rounded-full border-2 border-[#166534] dark:border-[#A3E635] border-t-transparent animate-spin" />
                      ) : (
                        <Eye className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span className="sm:hidden">
                        {converting ? 'Working...' : convertedResult ? 'Re-run' : 'Preview'}
                      </span>
                      <span className="hidden sm:inline">
                        {converting
                          ? 'Converting...'
                          : convertedResult
                            ? 'Re-convert'
                            : 'Convert & Preview'}
                      </span>
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={!convertedResult || downloading || converting}
                    onClick={() => void handleDownloadConverted()}
                    aria-label={
                      convertedResult
                        ? `Download ${convertedResult.filename}`
                        : `Download converted ${activeTool.outputExt.replace('.', '')}`
                    }
                    title={
                      convertedResult
                        ? `Download ${convertedResult.filename}`
                        : `Convert a file first to download ${activeTool.outputExt}`
                    }
                    className="btn-lime w-9 sm:w-auto sm:px-4 h-8 sm:h-9 rounded-lg sm:rounded-xl font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer shadow-md"
                  >
                    {downloading ? (
                      <span className="inline-block w-4 h-4 rounded-full border-2 border-current border-t-transparent animate-spin" />
                    ) : (
                      <Download className="w-4 h-4 shrink-0" />
                    )}
                    <span className="hidden sm:inline">
                      {downloading
                        ? 'Downloading...'
                        : `Download ${convertedResult ? convertedResult.outputExt : activeTool.outputExt.replace('.', '')}`}
                    </span>
                  </button>
                </div>
              </div>

              {/* View Mode + Page Jumper row (when preview exists) */}
              {convertedResult && (hasWordPreview || hasExtractedText || totalPreviewPages > 1) && (
                <div className="mt-2 pt-2 border-t border-[#A3E635]/35 dark:border-[#84CC16]/25 flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
                  {(hasWordPreview || hasExtractedText) ? (
                    <div className="inline-flex rounded-lg border border-[#A3E635]/60 dark:border-[#84CC16]/50 bg-white dark:bg-neutral-900 p-0.5 text-[10px] sm:text-[11px] font-semibold">
                      {hasWordPreview && (
                        <button
                          type="button"
                          onClick={() => setPreviewViewMode('word')}
                          className={`px-2 sm:px-2.5 py-1 rounded-md transition cursor-pointer whitespace-nowrap ${
                            previewViewMode === 'word'
                              ? 'bg-[#166534] dark:bg-[#84CC16] text-white dark:text-black'
                              : 'text-[#166534] dark:text-white hover:bg-[#ECFCCB] dark:hover:bg-neutral-800'
                          }`}
                        >
                          Word Layout
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setPreviewViewMode('visual')}
                        className={`px-2 sm:px-2.5 py-1 rounded-md transition cursor-pointer whitespace-nowrap ${
                          previewViewMode === 'visual'
                            ? 'bg-[#166534] dark:bg-[#84CC16] text-white dark:text-black'
                            : 'text-[#166534] dark:text-white hover:bg-[#ECFCCB] dark:hover:bg-neutral-800'
                        }`}
                      >
                        {hasWordPreview ? 'Original PDF' : 'Layout'}
                      </button>
                      {hasExtractedText && (
                        <button
                          type="button"
                          onClick={() => setPreviewViewMode('text')}
                          className={`px-2 sm:px-2.5 py-1 rounded-md transition cursor-pointer whitespace-nowrap ${
                            previewViewMode === 'text'
                              ? 'bg-[#166534] dark:bg-[#84CC16] text-white dark:text-black'
                              : 'text-[#166534] dark:text-white hover:bg-[#ECFCCB] dark:hover:bg-neutral-800'
                          }`}
                        >
                          Editable Text
                        </button>
                      )}
                    </div>
                  ) : (
                    <span />
                  )}

                  <div className="inline-flex items-center rounded-lg border border-[#A3E635]/60 dark:border-[#84CC16]/50 bg-white dark:bg-neutral-900 overflow-hidden shrink-0">
                    <button
                      type="button"
                      disabled={safePageIdx <= 0}
                      onClick={() => jumpToPage(safePageIdx - 1)}
                      aria-label="Previous page"
                      className="h-7 w-7 flex items-center justify-center text-[#166534] dark:text-[#A3E635] hover:bg-[#ECFCCB] dark:hover:bg-neutral-800 disabled:opacity-35 transition cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <span className="px-1.5 sm:px-2 text-[11px] font-semibold text-[#166534] dark:text-white tabular-nums whitespace-nowrap">
                      {safePageIdx + 1}/{totalPreviewPages}
                    </span>
                    <button
                      type="button"
                      disabled={safePageIdx >= totalPreviewPages - 1}
                      onClick={() => jumpToPage(safePageIdx + 1)}
                      aria-label="Next page"
                      className="h-7 w-7 flex items-center justify-center text-[#166534] dark:text-[#A3E635] hover:bg-[#ECFCCB] dark:hover:bg-neutral-800 disabled:opacity-35 transition cursor-pointer"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Scrollable Body (Dropzone + Full Page Preview Stack) */}
            <div className="flex-1 overflow-y-auto p-3 sm:p-6 space-y-3 sm:space-y-4 bg-white dark:bg-black">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={handleDrop}
                className={`rounded-xl border-2 border-dashed ${
                  convertedResult ? 'p-2.5 sm:p-4' : 'p-4 sm:p-8'
                } text-center transition ${
                  dragActive
                    ? 'border-[#166534] dark:border-[#A3E635] bg-[#ECFCCB] dark:bg-neutral-900'
                    : 'border-[#84CC16]/80 bg-[#F7FEE7]/75 dark:bg-neutral-950'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept={activeTool.accept}
                  className="hidden"
                  onChange={(e: ChangeEvent<HTMLInputElement>) => {
                    validateAndSetFile(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />

                {!selectedFile ? (
                  <button
                    type="button"
                    disabled={converting}
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full flex flex-col items-center justify-center gap-2 cursor-pointer py-2"
                  >
                    <span className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl bg-white dark:bg-neutral-900 border border-[#A3E635] flex items-center justify-center text-[#166534] dark:text-[#A3E635] shadow-xs shrink-0">
                      <UploadCloud className="w-5 h-5 sm:w-6 sm:h-6" />
                    </span>
                    <div className="text-center">
                      <p className="font-semibold text-xs sm:text-base text-[#166534] dark:text-white">
                        Click or drop your file to convert
                      </p>
                      <p className="text-[11px] sm:text-xs text-slate-600 dark:text-white/75 mt-0.5">
                        {activeTool.acceptHint} · Preview &amp; download as{' '}
                        <strong className="text-[#166534] dark:text-[#A3E635]">
                          {activeTool.outputExt}
                        </strong>
                      </p>
                    </div>
                  </button>
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-left min-w-0 flex-1">
                      <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-white dark:bg-neutral-900 border border-[#A3E635] flex items-center justify-center text-[#166534] dark:text-[#A3E635] shrink-0">
                        <activeTool.icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="font-semibold text-xs sm:text-sm text-[#166534] dark:text-white truncate">
                          {selectedFile.name}
                        </p>
                        <p className="text-[11px] sm:text-xs text-slate-600 dark:text-white/75 tabular-nums truncate">
                          {formatBytes(selectedFile.size)}
                          {progressText ? ` · ${progressText}` : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={converting}
                        onClick={() => fileInputRef.current?.click()}
                        className="px-2.5 sm:px-3 h-8 rounded-lg bg-white dark:bg-neutral-900 border border-[#A3E635]/70 dark:border-[#84CC16]/50 text-[11px] sm:text-xs font-semibold text-[#166534] dark:text-[#A3E635] hover:bg-[#ECFCCB] dark:hover:bg-neutral-800 transition cursor-pointer disabled:opacity-50 whitespace-nowrap"
                      >
                        Change
                      </button>
                      <button
                        type="button"
                        disabled={converting}
                        onClick={() => {
                          setSelectedFile(null);
                          resetConversionState();
                        }}
                        aria-label="Remove selected file"
                        className="w-8 h-8 rounded-lg bg-white dark:bg-neutral-900 border border-slate-200 dark:border-neutral-700 text-slate-600 dark:text-white hover:bg-red-50 dark:hover:bg-red-950/60 hover:text-red-600 flex items-center justify-center transition disabled:opacity-50 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Scrollable Multi-Page Pre-Download Preview */}
              {convertedResult && (
                <div className="space-y-3 sm:space-y-4">
                  {convertedResult.pages.map((page, idx) => {
                    const imageSrc =
                      previewViewMode === 'word' && page.wordPreviewDataUrl
                        ? page.wordPreviewDataUrl
                        : page.previewDataUrl;

                    return (
                      <div
                        key={`preview-page-${page.pageNumber}`}
                        ref={(el) => {
                          pageRefs.current[idx] = el;
                        }}
                        className="rounded-xl border border-[#A3E635]/60 dark:border-[#84CC16]/40 bg-slate-100 dark:bg-neutral-950 overflow-hidden shadow-sm"
                      >
                        <div className="px-3 py-1.5 sm:px-3.5 sm:py-2 bg-[#F7FEE7] dark:bg-neutral-900 border-b border-[#A3E635]/40 dark:border-[#84CC16]/30 flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-[#166534] dark:text-[#A3E635] tabular-nums whitespace-nowrap">
                            Page {page.pageNumber} / {totalPreviewPages}
                          </span>
                          <span className="text-[11px] text-slate-600 dark:text-white/75 tabular-nums truncate">
                            {page.ocrApplied ? 'OCR Extracted' : 'Native Layout'}
                            {page.editableCount !== undefined &&
                              ` · ${page.editableCount} blocks`}
                          </span>
                        </div>

                        <div className="p-2 sm:p-4 flex items-center justify-center">
                          {previewViewMode === 'text' && page.extractedTextPreview ? (
                            <div className="w-full max-w-2xl rounded-lg border border-slate-200 dark:border-neutral-800 bg-white dark:bg-black p-3 sm:p-4 shadow-sm text-left">
                              <pre className="whitespace-pre-wrap break-words font-sans text-xs sm:text-sm leading-relaxed text-slate-800 dark:text-white/90">
                                {page.extractedTextPreview}
                              </pre>
                            </div>
                          ) : (
                            <img
                              src={imageSrc}
                              alt={`Preview of page ${page.pageNumber}`}
                              className="max-h-[380px] sm:max-h-[440px] lg:max-h-[500px] w-auto max-w-full object-contain rounded border border-slate-200 dark:border-neutral-800 bg-white shadow-md"
                            />
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
