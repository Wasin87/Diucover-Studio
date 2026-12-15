import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Download,
  Minimize2,
  Presentation,
  UploadCloud,
  X,
} from 'lucide-react';
import { type ChangeEvent, type DragEvent, useRef, useState } from 'react';
import { toast } from 'sonner';
import { launchSuccessConfetti } from '../lib/confetti';
import {
  type CompressionLevel,
  type CompressedResult,
  compressPdfFile,
  compressPptxFile,
} from '../lib/docCompressor';
import { downloadConvertedFile } from '../lib/docConverters';

type CompressorToolId = 'pdf-compressed' | 'pptx-compressed';

interface CompressorDef {
  id: CompressorToolId;
  title: string;
  shortTitle: string;
  subtitle: string;
  accept: string;
  acceptHint: string;
  formatLabel: string;
  outputExt: string;
  icon: typeof Presentation;
}

const COMPRESSOR_TOOLS: CompressorDef[] = [
  {
    id: 'pdf-compressed',
    title: 'PDF File Compressed',
    shortTitle: 'PDF Compress',
    subtitle: 'Reduce PDF file size with High, Medium or Low modes',
    accept: '.pdf,application/pdf',
    acceptHint: 'Select a .pdf file',
    formatLabel: 'PDF COMPRESS',
    outputExt: '.PDF',
    icon: Minimize2,
  },
  {
    id: 'pptx-compressed',
    title: 'PPTX File Compressed',
    shortTitle: 'PPTX Compress',
    subtitle: 'Compress PowerPoint slide images and media size',
    accept:
      '.pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation',
    acceptHint: 'Select a .pptx file',
    formatLabel: 'PPTX COMPRESS',
    outputExt: '.PPTX',
    icon: Presentation,
  },
];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function DocumentCompressSection() {
  const [activeToolId, setActiveToolId] = useState<CompressorToolId>('pdf-compressed');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [processing, setProcessing] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [progressText, setProgressText] = useState<string>('');
  const [dragActive, setDragActive] = useState(false);
  const [compressionLevel, setCompressionLevel] = useState<CompressionLevel>('medium');
  const [compressedResult, setCompressedResult] = useState<CompressedResult | null>(null);
  const [activePreviewIdx, setActivePreviewIdx] = useState(0);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dropzoneRef = useRef<HTMLDivElement | null>(null);
  const previewRefs = useRef<(HTMLDivElement | null)[]>([]);

  const activeTool =
    COMPRESSOR_TOOLS.find((t) => t.id === activeToolId) || COMPRESSOR_TOOLS[0];

  const resetState = () => {
    setCompressedResult(null);
    setActivePreviewIdx(0);
    setProgressText('');
    previewRefs.current = [];
  };

  const handleSelectTool = (toolId: CompressorToolId) => {
    if (processing) return;
    setActiveToolId(toolId);
    setSelectedFile(null);
    resetState();
    setTimeout(() => {
      dropzoneRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 50);
  };

  const validateAndSetFile = (file: File | undefined) => {
    if (!file) return;
    const lower = file.name.toLowerCase();
    const isPdf = lower.endsWith('.pdf') || file.type === 'application/pdf';
    const isPptx =
      lower.endsWith('.pptx') ||
      file.type ===
        'application/vnd.openxmlformats-officedocument.presentationml.presentation';

    if (activeToolId === 'pdf-compressed' && !isPdf) {
      toast.error('Please upload a valid .pdf file.');
      return;
    }
    if (activeToolId === 'pptx-compressed' && !isPptx) {
      toast.error('Please upload a valid .pptx presentation file.');
      return;
    }
    setSelectedFile(file);
    resetState();
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    if (processing) return;
    validateAndSetFile(e.dataTransfer.files?.[0]);
  };

  const handleCompress = async () => {
    if (!selectedFile || processing) return;
    setProcessing(true);
    resetState();
    const toastId = toast.loading(`Compressing ${selectedFile.name}...`);

    try {
      let res: CompressedResult;
      if (activeToolId === 'pdf-compressed') {
        res = await compressPdfFile(selectedFile, compressionLevel, setProgressText);
      } else {
        res = await compressPptxFile(selectedFile, compressionLevel, setProgressText);
      }
      setCompressedResult(res);
      toast.success(
        res.savingsPercent > 0
          ? `Compression preview ready! Saved ${res.savingsPercent}% size.`
          : 'Compression preview ready!',
        { id: toastId },
      );
    } catch (err) {
      console.error(err);
      const message =
        err instanceof Error ? err.message : 'Compression failed. Please try another file.';
      toast.error(message, { id: toastId });
      setProgressText('');
    } finally {
      setProcessing(false);
    }
  };

  const handleDownload = async () => {
    if (!compressedResult || downloading) return;
    setDownloading(true);
    try {
      await downloadConvertedFile(compressedResult.blob, compressedResult.filename);
      launchSuccessConfetti();
      toast.success(`Downloaded ${compressedResult.filename}`);
    } catch (err) {
      console.error(err);
      toast.error('Failed to download file. Please try again.');
    } finally {
      setDownloading(false);
    }
  };

  const previewPages = compressedResult?.previewPages || [];
  const safePreviewIdx = Math.min(Math.max(0, activePreviewIdx), Math.max(0, previewPages.length - 1));

  const jumpToPreview = (idx: number) => {
    if (!previewPages.length) return;
    const clamped = Math.min(Math.max(0, idx), previewPages.length - 1);
    setActivePreviewIdx(clamped);
    const el = previewRefs.current[clamped];
    if (el) {
      const top = el.getBoundingClientRect().top + window.scrollY - 140;
      window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
    }
  };

  return (
    <section
      id="document-compress"
      aria-labelledby="document-compress-heading"
      className="relative px-3 sm:px-5 lg:px-8 mt-5 sm:mt-7 lg:mt-8"
    >
      <div className="max-w-6xl mx-auto">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-0.5 mb-2 sm:mb-3">
          <div>
            <p className="text-[10px] sm:text-[11px] tracking-[0.2em] text-[#65A30D] dark:text-[#84CC16] font-bold uppercase">
              Document Compress
            </p>
            <h2
              id="document-compress-heading"
              className="font-display text-base sm:text-xl lg:text-2xl text-[#166534] dark:text-[#A3E635] leading-snug"
            >
              Document Size Compression Tools
            </h2>
          </div>
          <p className="text-[11px] sm:text-xs text-slate-600 dark:text-white/80">
            Compress PDF &amp; PPTX files, preview compressed pages, and download.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:gap-2.5 lg:gap-3">
          {COMPRESSOR_TOOLS.map((tool) => {
            const Icon = tool.icon;
            const isActive = activeToolId === tool.id;
            return (
              <button
                key={tool.id}
                type="button"
                onClick={() => handleSelectTool(tool.id)}
                className={`card-deep rounded-xl sm:rounded-2xl p-2.5 sm:p-3.5 lg:p-4 text-left active:scale-[.98] flex flex-col justify-between transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#166534] cursor-pointer ${
                  isActive ? 'is-active lime-glow' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-1.5">
                  <span
                    className={`w-7 h-7 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl flex items-center justify-center shrink-0 transition ${
                      isActive
                        ? 'bg-black/15 text-black'
                        : 'bg-white/90 dark:bg-neutral-900 text-[#166534] dark:text-[#A3E635] border border-[#A3E635] dark:border-[#84CC16]/50'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 sm:w-4.5 sm:h-4.5" />
                  </span>
                  <span
                    className={`hidden sm:inline text-[11px] font-bold uppercase tracking-wider whitespace-nowrap ${
                      isActive ? 'text-black/80' : 'text-[#3f6212] dark:text-[#84CC16]'
                    }`}
                  >
                    {tool.formatLabel}
                  </span>
                </div>

                <div className="mt-2 sm:mt-3">
                  <h3
                    className={`font-display text-xs sm:text-lg font-bold leading-tight truncate ${
                      isActive ? 'text-black' : 'text-[#166534] dark:text-[#A3E635]'
                    }`}
                  >
                    <span className="sm:hidden">{tool.shortTitle}</span>
                    <span className="hidden sm:inline">{tool.title}</span>
                  </h3>
                  <p
                    className={`hidden sm:block text-xs mt-1 ${
                      isActive ? 'text-black/80' : 'text-[#3f6212]/90 dark:text-white/85'
                    }`}
                  >
                    {tool.subtitle}
                  </p>
                </div>

                <div
                  className={`mt-2 sm:mt-3 pt-1.5 sm:pt-2.5 border-t flex items-center justify-between text-[10px] sm:text-xs font-semibold ${
                    isActive
                      ? 'border-black/15 text-black'
                      : 'border-[#65A30D]/20 dark:border-[#84CC16]/25 text-[#166534] dark:text-white'
                  }`}
                >
                  <span className="truncate">Select {tool.outputExt}</span>
                  <ArrowRight className="w-3 h-3 sm:w-4 sm:h-4 shrink-0" aria-hidden="true" />
                </div>
              </button>
            );
          })}
        </div>

        <div
          ref={dropzoneRef}
          className="mt-2.5 sm:mt-3.5 glass dark:bg-neutral-950/95 rounded-xl sm:rounded-2xl p-3 sm:p-4 lg:p-5 shadow-md border-2 border-[#84CC16]/70"
        >
          <div className="flex items-center justify-between gap-2 pb-2.5 sm:pb-3 border-b border-[#A3E635]/40 dark:border-[#84CC16]/30">
            <div className="min-w-0">
              <h3 className="font-display text-sm sm:text-lg font-bold text-[#166534] dark:text-[#A3E635] truncate">
                {activeTool.title} Utility
              </h3>
              <p className="text-[11px] sm:text-xs text-slate-600 dark:text-white/80 truncate">
                {activeTool.subtitle}
              </p>
            </div>
            <span className="hidden sm:inline-block text-xs font-bold px-2.5 py-1 rounded-lg bg-[#ECFCCB] dark:bg-neutral-900 text-[#166534] dark:text-[#A3E635] border border-[#A3E635] dark:border-[#84CC16]/60 whitespace-nowrap shrink-0">
              {activeTool.formatLabel}
            </span>
          </div>

          {/* Compression Level Selector */}
          <div className="mt-2.5 sm:mt-3.5 flex flex-wrap items-center gap-1.5 sm:gap-2 p-2 sm:p-3 rounded-xl bg-[#F7FEE7] dark:bg-neutral-900 border border-[#A3E635]/60 dark:border-[#84CC16]/40">
            <span className="text-[11px] sm:text-xs font-bold text-[#166534] dark:text-[#A3E635] mr-0.5">
              Mode:
            </span>
            {(['low', 'medium', 'high'] as CompressionLevel[]).map((lvl) => {
              const active = compressionLevel === lvl;
              return (
                <button
                  key={lvl}
                  type="button"
                  disabled={processing}
                  onClick={() => {
                    setCompressionLevel(lvl);
                    if (compressedResult) {
                      resetState();
                    }
                  }}
                  className={`px-2.5 sm:px-3 py-1 sm:py-1.5 rounded-lg text-[11px] sm:text-xs font-semibold uppercase transition cursor-pointer whitespace-nowrap disabled:opacity-50 ${
                    active
                      ? 'bg-[#166534] dark:bg-[#84CC16] text-white dark:text-black shadow-sm'
                      : 'bg-white dark:bg-black text-[#166534] dark:text-white border border-[#A3E635] dark:border-[#84CC16]/50 hover:bg-[#ECFCCB] dark:hover:bg-neutral-800'
                  }`}
                >
                  {lvl}
                  <span className="hidden sm:inline">
                    {lvl === 'high'
                      ? ' (Smallest Size)'
                      : lvl === 'medium'
                        ? ' (Balanced)'
                        : ' (High Quality)'}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Sticky Static Compress & Download Action Bar (Pinned under Navbar while scrolling) */}
          <div className="sticky top-12 sm:top-[52px] lg:top-14 z-30 mt-2.5 sm:mt-3 bg-white/95 dark:bg-black/95 backdrop-blur-xl rounded-xl p-2 sm:p-2.5 lg:p-3 border-2 border-[#84CC16]/80 shadow-[0_12px_30px_-8px_rgba(22,101,52,0.22)] dark:shadow-[0_12px_30px_-8px_rgba(0,0,0,0.9)] overflow-hidden">
            <div className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                {compressedResult ? (
                  <>
                    <p className="text-[11px] sm:text-xs font-bold uppercase tracking-wider text-[#65A30D] dark:text-[#84CC16] truncate">
                      {compressionLevel.toUpperCase()}
                      {compressedResult.savingsPercent > 0
                        ? ` · -${compressedResult.savingsPercent}%`
                        : ' · Optimized'}
                    </p>
                    <p className="text-xs sm:text-sm font-semibold text-[#166534] dark:text-white tabular-nums truncate">
                      {formatBytes(compressedResult.originalSize)} →{' '}
                      <span className="text-[#166534] dark:text-[#A3E635]">
                        {formatBytes(compressedResult.compressedSize)}
                      </span>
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
                      <span className="sm:hidden">{activeTool.shortTitle} Ready</span>
                      <span className="hidden sm:inline">{activeTool.title} Action Bar</span>
                    </p>
                    <p className="text-[11px] text-slate-600 dark:text-white/75 truncate">
                      {activeTool.acceptHint} below
                    </p>
                  </>
                )}
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 ml-auto">
                {previewPages.length > 1 && (
                  <div className="inline-flex items-center rounded-lg border border-[#A3E635]/60 dark:border-[#84CC16]/50 bg-[#F7FEE7] dark:bg-neutral-900 overflow-hidden shrink-0">
                    <button
                      type="button"
                      disabled={safePreviewIdx <= 0}
                      onClick={() => jumpToPreview(safePreviewIdx - 1)}
                      aria-label="Previous compressed page"
                      className="h-8 w-6 sm:h-9 sm:w-8 flex items-center justify-center text-[#166534] dark:text-[#A3E635] hover:bg-[#ECFCCB] dark:hover:bg-neutral-800 disabled:opacity-35 transition cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                    </button>
                    <span className="px-1.5 sm:px-2 text-[11px] sm:text-xs font-semibold text-[#166534] dark:text-white tabular-nums whitespace-nowrap">
                      {safePreviewIdx + 1}/{previewPages.length}
                    </span>
                    <button
                      type="button"
                      disabled={safePreviewIdx >= previewPages.length - 1}
                      onClick={() => jumpToPreview(safePreviewIdx + 1)}
                      aria-label="Next compressed page"
                      className="h-8 w-6 sm:h-9 sm:w-8 flex items-center justify-center text-[#166534] dark:text-[#A3E635] hover:bg-[#ECFCCB] dark:hover:bg-neutral-800 disabled:opacity-35 transition cursor-pointer"
                    >
                      <ChevronRight className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  disabled={!selectedFile || processing}
                  onClick={() => void handleCompress()}
                  className="px-2.5 sm:px-4 h-8 sm:h-9 rounded-lg sm:rounded-xl font-semibold text-[11px] sm:text-sm inline-flex items-center gap-1 sm:gap-1.5 whitespace-nowrap shrink-0 cursor-pointer border border-[#166534]/30 dark:border-[#84CC16]/60 bg-[#ECFCCB] dark:bg-neutral-900 text-[#166534] dark:text-[#A3E635] hover:bg-[#D9F99D] dark:hover:bg-neutral-800 transition disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  {processing ? (
                    <span className="inline-block w-3.5 h-3.5 rounded-full border-2 border-[#166534] dark:border-[#A3E635] border-t-transparent animate-spin" />
                  ) : (
                    <Minimize2 className="w-3.5 h-3.5 shrink-0" />
                  )}
                  <span className="sm:hidden">
                    {processing ? 'Working...' : 'Compress'}
                  </span>
                  <span className="hidden sm:inline">
                    {processing
                      ? 'Compressing...'
                      : `Compress (${compressionLevel.toUpperCase()})`}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={!compressedResult || downloading || processing}
                  onClick={() => void handleDownload()}
                  aria-label={
                    compressedResult
                      ? `Download ${compressedResult.filename}`
                      : `Download compressed ${activeTool.outputExt.replace('.', '')}`
                  }
                  title={
                    compressedResult
                      ? `Download ${compressedResult.filename}`
                      : 'Compress a file first to download'
                  }
                  className="btn-lime w-9 sm:w-auto sm:px-4 h-8 sm:h-9 rounded-lg sm:rounded-xl font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer shadow-md"
                >
                  {downloading ? (
                    <span className="inline-block w-4 h-4 rounded-full border-2 border-current border-t-transparent animate-spin" />
                  ) : (
                    <Download className="w-4 h-4 shrink-0" />
                  )}
                  <span className="hidden sm:inline">
                    {downloading
                      ? 'Downloading...'
                      : `Download ${compressedResult ? compressedResult.outputExt : activeTool.outputExt.replace('.', '')}`}
                  </span>
                </button>
              </div>
            </div>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={handleDrop}
            className={`mt-2.5 sm:mt-3.5 rounded-xl border-2 border-dashed p-3.5 sm:p-6 text-center transition ${
              dragActive
                ? 'border-[#166534] dark:border-[#A3E635] bg-[#ECFCCB] dark:bg-neutral-900'
                : 'border-[#84CC16] bg-[#F7FEE7]/75 dark:bg-black/80'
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
                disabled={processing}
                onClick={() => fileInputRef.current?.click()}
                className="w-full flex flex-col items-center justify-center gap-2 cursor-pointer py-1 sm:py-2"
              >
                <span className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl bg-white dark:bg-neutral-900 border border-[#A3E635] flex items-center justify-center text-[#166534] dark:text-[#A3E635] shadow-sm shrink-0">
                  <UploadCloud className="w-5 h-5 sm:w-6 sm:h-6" />
                </span>
                <div>
                  <p className="font-semibold text-xs sm:text-base text-[#166534] dark:text-white">
                    Click or drop your file to compress
                  </p>
                  <p className="text-[11px] sm:text-xs text-slate-600 dark:text-white/75 mt-0.5">
                    {activeTool.acceptHint} · High, Medium, or Low compression
                  </p>
                </div>
              </button>
            ) : (
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 sm:gap-3 text-left min-w-0 flex-1">
                  <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl bg-white dark:bg-neutral-900 border border-[#A3E635] flex items-center justify-center text-[#166534] dark:text-[#A3E635] shrink-0 shadow-xs">
                    <activeTool.icon className="w-4 h-4 sm:w-5 sm:h-5" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-semibold text-xs sm:text-sm text-[#166534] dark:text-white truncate">
                      {selectedFile.name}
                    </p>
                    <p className="text-[11px] text-slate-600 dark:text-white/75 tabular-nums truncate">
                      {formatBytes(selectedFile.size)}
                      {progressText ? ` · ${progressText}` : ''}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={processing}
                    onClick={() => fileInputRef.current?.click()}
                    className="px-2.5 sm:px-3 h-8 sm:h-9 rounded-lg bg-white dark:bg-neutral-900 border border-[#A3E635]/70 dark:border-[#84CC16]/50 text-[11px] sm:text-xs font-semibold text-[#166534] dark:text-[#A3E635] hover:bg-[#ECFCCB] dark:hover:bg-neutral-800 transition cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    Change
                  </button>
                  <button
                    type="button"
                    disabled={processing}
                    onClick={() => {
                      setSelectedFile(null);
                      resetState();
                    }}
                    aria-label="Remove selected file"
                    className="w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-white dark:bg-neutral-900 border border-slate-200 dark:border-neutral-700 text-slate-600 dark:text-white hover:bg-red-50 dark:hover:bg-red-950/60 hover:text-red-600 flex items-center justify-center transition disabled:opacity-50 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Scrollable Compressed Multi-Page Preview Stack */}
          {compressedResult && previewPages.length > 0 && (
            <div className="mt-3 sm:mt-4 space-y-3 sm:space-y-4 pop-in">
              {previewPages.map((pageUrl, idx) => (
                <div
                  key={`compressed-preview-${idx}`}
                  ref={(el) => {
                    previewRefs.current[idx] = el;
                  }}
                  className="rounded-xl border border-[#A3E635]/70 dark:border-[#84CC16]/40 bg-slate-100 dark:bg-black overflow-hidden shadow-sm"
                >
                  <div className="px-3 py-1.5 sm:px-3.5 sm:py-2 bg-[#F7FEE7] dark:bg-neutral-900 border-b border-[#A3E635]/40 dark:border-[#84CC16]/30 flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[#166534] dark:text-[#A3E635] tabular-nums whitespace-nowrap">
                      Page {idx + 1} / {previewPages.length}
                    </span>
                    <span className="text-[11px] font-medium text-slate-600 dark:text-white/75 tabular-nums truncate">
                      {compressedResult.filename}
                    </span>
                  </div>
                  <div className="p-2 sm:p-3 lg:p-4 flex items-center justify-center">
                    <img
                      src={pageUrl}
                      alt={`Compressed preview page ${idx + 1}`}
                      className="max-h-[380px] sm:max-h-[420px] lg:max-h-[460px] w-auto max-w-full object-contain rounded border border-slate-200 dark:border-neutral-800 bg-white shadow-md"
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
