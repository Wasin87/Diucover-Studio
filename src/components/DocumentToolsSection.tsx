import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  FileText,
  FileType2,
  Presentation,
  RotateCcw,
  UploadCloud,
  X,
} from 'lucide-react';
import { type ChangeEvent, type DragEvent, useRef, useState } from 'react';
import { toast } from 'sonner';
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
    subtitle: 'Convert PDF pages into editable PowerPoint slides',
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
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [converting, setConverting] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [progressText, setProgressText] = useState<string>('');
  const [dragActive, setDragActive] = useState(false);
  const [convertedResult, setConvertedResult] =
    useState<ConvertedDocumentResult | null>(null);
  const [activePreviewPage, setActivePreviewPage] = useState(0);
  const [previewViewMode, setPreviewViewMode] = useState<'visual' | 'text'>('visual');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activeTool =
    CONVERTER_TOOLS.find((t) => t.id === activeToolId) || CONVERTER_TOOLS[0];

  const resetConversionState = () => {
    setConvertedResult(null);
    setActivePreviewPage(0);
    setPreviewViewMode('visual');
    setProgressText('');
  };

  const handleSelectTool = (toolId: ConverterToolId) => {
    if (converting) return;
    setActiveToolId(toolId);
    setSelectedFile(null);
    resetConversionState();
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
    setPreviewViewMode('visual');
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
      setPreviewViewMode('visual');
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
      toast.success(`Downloaded ${convertedResult.filename}`);
    } catch (err) {
      console.error(err);
      toast.error('Failed to download file. Please try again.');
    } finally {
      setDownloading(false);
    }
  };

  const totalPreviewPages = convertedResult?.pages.length ?? 0;
  const safePageIdx = Math.min(
    Math.max(0, activePreviewPage),
    Math.max(0, totalPreviewPages - 1),
  );
  const currentPreviewPage = convertedResult?.pages[safePageIdx] ?? null;

  return (
    <section
      id="converters"
      aria-labelledby="featured-converters-heading"
      className="relative px-3 sm:px-6 md:px-10 mt-7 sm:mt-10"
    >
      <div className="max-w-5xl mx-auto">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-0.5 mb-2.5 sm:mb-4">
          <div>
            <p className="text-[10px] sm:text-[11px] tracking-[0.2em] text-[#65A30D] font-bold uppercase">
              Document Tools
            </p>
            <h2
              id="featured-converters-heading"
              className="font-display text-base sm:text-2xl text-[#166534] leading-snug"
            >
              Document Converter Tools
            </h2>
          </div>
          <p className="text-[11px] sm:text-xs text-slate-600">
            Preview converted pages before downloading.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 sm:gap-3">
          {CONVERTER_TOOLS.map((tool) => {
            const Icon = tool.icon;
            const isActive = activeToolId === tool.id;
            return (
              <button
                key={tool.id}
                type="button"
                onClick={() => handleSelectTool(tool.id)}
                className={`card-deep rounded-xl p-2 sm:p-4 text-left active:scale-[.98] flex flex-col justify-between transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#166534] cursor-pointer ${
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
                    className={`hidden sm:inline-flex items-center gap-1 text-[11px] font-semibold whitespace-nowrap ${
                      isActive ? 'text-black/80' : 'text-[#3f6212]'
                    }`}
                  >
                    {tool.formatLabel}
                  </span>
                </div>

                <div className="mt-2">
                  <h3
                    className={`font-display text-[11px] sm:text-base font-bold leading-tight truncate ${
                      isActive ? 'text-black' : 'text-[#166534]'
                    }`}
                  >
                    {tool.shortTitle}
                  </h3>
                  <p
                    className={`hidden sm:block text-xs mt-1 line-clamp-1 ${
                      isActive ? 'text-black/80' : 'text-[#3f6212]/90'
                    }`}
                  >
                    {tool.subtitle}
                  </p>
                </div>

                <div
                  className={`mt-1.5 sm:mt-2 pt-1.5 sm:pt-2 border-t flex items-center justify-between text-[10px] sm:text-[11px] font-semibold ${
                    isActive
                      ? 'border-black/15 text-black'
                      : 'border-[#65A30D]/20 text-[#166534]'
                  }`}
                >
                  <span className="truncate">{tool.outputExt}</span>
                  <ArrowRight className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" aria-hidden="true" />
                </div>
              </button>
            );
          })}
        </div>

        <div className="mt-3 sm:mt-4 glass rounded-2xl p-3.5 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#A3E635]/35">
            <div className="min-w-0">
              <h3 className="font-display text-base sm:text-lg font-bold text-[#166534] truncate">
                {activeTool.title} Converter
              </h3>
              <p className="text-xs text-slate-600">{activeTool.subtitle}</p>
            </div>
            <span className="text-xs font-semibold text-[#166534] whitespace-nowrap">
              {activeTool.formatLabel}
            </span>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={handleDrop}
            className={`mt-3 rounded-xl border border-dashed p-3.5 sm:p-5 text-center transition ${
              dragActive
                ? 'border-[#166534] bg-[#ECFCCB]'
                : 'border-[#84CC16]/70 bg-[#F7FEE7]/65'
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
                className="w-full flex flex-col sm:flex-row items-center justify-center gap-3 cursor-pointer py-1"
              >
                <span className="w-10 h-10 rounded-xl bg-white border border-[#A3E635] flex items-center justify-center text-[#166534] shrink-0">
                  <UploadCloud className="w-5 h-5" />
                </span>
                <div className="text-center sm:text-left">
                  <p className="font-semibold text-sm text-[#166534]">
                    Click or drop your file to convert
                  </p>
                  <p className="text-xs text-slate-600">
                    {activeTool.acceptHint} · Preview &amp; download as{' '}
                    <strong className="text-[#166534]">{activeTool.outputExt}</strong>
                  </p>
                </div>
              </button>
            ) : (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 text-left min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-white border border-[#A3E635] flex items-center justify-center text-[#166534] shrink-0">
                    <activeTool.icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-semibold text-xs sm:text-sm text-[#166534] truncate max-w-[220px] sm:max-w-md">
                      {selectedFile.name}
                    </p>
                    <p className="text-[11px] sm:text-xs text-slate-600 tabular-nums truncate">
                      {formatBytes(selectedFile.size)}
                      {progressText ? ` · ${progressText}` : ''}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={converting}
                    onClick={() => {
                      setSelectedFile(null);
                      resetConversionState();
                    }}
                    aria-label="Remove selected file"
                    className="w-9 h-9 rounded-lg bg-white border border-slate-200 text-slate-600 hover:bg-red-50 hover:text-red-600 flex items-center justify-center transition disabled:opacity-50 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>

                  {!convertedResult ? (
                    <button
                      type="button"
                      disabled={converting}
                      onClick={() => void handleConvert()}
                      className="btn-lime px-3.5 sm:px-4 h-9 rounded-lg font-semibold text-xs sm:text-sm inline-flex items-center gap-2 whitespace-nowrap disabled:opacity-60 cursor-pointer"
                    >
                      {converting ? (
                        <span className="inline-block w-4 h-4 rounded-full border-2 border-[#166534] border-t-transparent animate-spin" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                      <span>
                        {converting ? 'Converting...' : 'Convert & Preview'}
                      </span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={downloading}
                      onClick={() => void handleDownloadConverted()}
                      className="btn-lime px-3.5 sm:px-4 h-9 rounded-lg font-semibold text-xs sm:text-sm inline-flex items-center gap-2 whitespace-nowrap disabled:opacity-60 cursor-pointer"
                    >
                      <Download className="w-4 h-4" />
                      <span>
                        {downloading
                          ? 'Downloading...'
                          : `Download ${convertedResult.outputExt}`}
                      </span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Pre-Download Visual Preview Panel */}
          {convertedResult && currentPreviewPage && (
            <div className="mt-3.5 sm:mt-4 rounded-xl border border-[#A3E635]/60 bg-white/95 overflow-hidden shadow-sm">
              {/* Preview Top Bar */}
              <div className="px-3 sm:px-4 py-2.5 bg-[#F7FEE7]/90 border-b border-[#A3E635]/40 flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-bold text-[#166534] truncate">
                    {convertedResult.filename}
                  </p>
                  <p className="text-[11px] text-slate-600 tabular-nums">
                    {totalPreviewPages}{' '}
                    {totalPreviewPages === 1 ? 'page' : 'pages'} ·{' '}
                    {formatBytes(convertedResult.fileSizeBytes)}
                    {currentPreviewPage.ocrApplied ? ' · OCR scanned' : ''}
                    {currentPreviewPage.editableCount !== undefined &&
                      (currentPreviewPage.isScannedFallback
                        ? ' · Blank/image page'
                        : ` · ${currentPreviewPage.editableCount} editable blocks`)}
                    {currentPreviewPage.tableCount
                      ? ` · ${currentPreviewPage.tableCount} ${currentPreviewPage.tableCount === 1 ? 'table' : 'tables'}`
                      : ''}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                  {currentPreviewPage.extractedTextPreview && (
                    <div className="inline-flex rounded-lg border border-[#A3E635]/60 bg-white p-0.5 text-[11px] font-semibold">
                      <button
                        type="button"
                        onClick={() => setPreviewViewMode('visual')}
                        className={`px-2 py-1 rounded-md transition cursor-pointer ${
                          previewViewMode === 'visual'
                            ? 'bg-[#166534] text-white'
                            : 'text-[#166534] hover:bg-[#ECFCCB]'
                        }`}
                      >
                        Layout
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewViewMode('text')}
                        className={`px-2 py-1 rounded-md transition cursor-pointer ${
                          previewViewMode === 'text'
                            ? 'bg-[#166534] text-white'
                            : 'text-[#166534] hover:bg-[#ECFCCB]'
                        }`}
                      >
                        Editable Text
                      </button>
                    </div>
                  )}

                  <div className="inline-flex items-center rounded-lg border border-[#A3E635]/60 bg-white overflow-hidden">
                    <button
                      type="button"
                      disabled={safePageIdx <= 0}
                      onClick={() => setActivePreviewPage((p) => Math.max(0, p - 1))}
                      aria-label="Previous converted page"
                      className="h-8 w-8 flex items-center justify-center text-[#166534] hover:bg-[#ECFCCB] disabled:opacity-35 transition cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <span className="px-2 text-[11px] sm:text-xs font-semibold text-[#166534] tabular-nums whitespace-nowrap">
                      {safePageIdx + 1} / {totalPreviewPages}
                    </span>
                    <button
                      type="button"
                      disabled={safePageIdx >= totalPreviewPages - 1}
                      onClick={() =>
                        setActivePreviewPage((p) =>
                          Math.min(totalPreviewPages - 1, p + 1),
                        )
                      }
                      aria-label="Next converted page"
                      className="h-8 w-8 flex items-center justify-center text-[#166534] hover:bg-[#ECFCCB] disabled:opacity-35 transition cursor-pointer"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setSelectedFile(null);
                      resetConversionState();
                    }}
                    className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 text-xs font-medium inline-flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Convert another</span>
                  </button>
                </div>
              </div>

              {/* Active Page Preview Stage */}
              <div className="p-2.5 sm:p-4 bg-slate-100/80 flex items-center justify-center">
                {previewViewMode === 'text' &&
                currentPreviewPage.extractedTextPreview ? (
                  <div className="w-full max-w-2xl max-h-[360px] sm:max-h-[520px] overflow-y-auto rounded border border-slate-200 bg-white p-4 sm:p-6 shadow-md text-left">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#65A30D] mb-2">
                      Extracted Editable Word Content (Page{' '}
                      {currentPreviewPage.pageNumber})
                    </p>
                    <pre className="whitespace-pre-wrap break-words font-sans text-xs sm:text-sm leading-relaxed text-slate-800">
                      {currentPreviewPage.extractedTextPreview}
                    </pre>
                  </div>
                ) : (
                  <img
                    src={currentPreviewPage.previewDataUrl}
                    alt={`Preview of page ${currentPreviewPage.pageNumber} in ${convertedResult.filename}`}
                    className="max-h-[360px] sm:max-h-[520px] w-auto max-w-full object-contain rounded border border-slate-200 bg-white shadow-md"
                  />
                )}
              </div>

              {/* Multi-Page Thumbnail Strip + Footer Download Bar */}
              <div className="px-3 sm:px-4 py-2.5 bg-white border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                {totalPreviewPages > 1 ? (
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
                    {convertedResult.pages.map((page, idx) => {
                      const isCurrent = idx === safePageIdx;
                      return (
                        <button
                          key={page.pageNumber}
                          type="button"
                          onClick={() => setActivePreviewPage(idx)}
                          aria-label={`View page ${page.pageNumber}`}
                          className={`relative shrink-0 rounded-md overflow-hidden border transition cursor-pointer ${
                            isCurrent
                              ? 'border-[#65A30D] ring-2 ring-[#A3E635]'
                              : 'border-slate-200 opacity-75 hover:opacity-100'
                          }`}
                        >
                          <img
                            src={page.previewDataUrl}
                            alt={`Page ${page.pageNumber} thumbnail`}
                            className="h-11 sm:h-12 w-auto object-cover bg-white"
                          />
                          <span className="block text-[9px] font-bold text-center py-0.5 bg-slate-50 text-[#166534] tabular-nums">
                            {page.pageNumber}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-slate-600">
                    {currentPreviewPage.extractedTextPreview
                      ? 'Converted to editable Word paragraphs, tables & clean images.'
                      : `Preview matches the ${convertedResult.outputExt} layout ready for download.`}
                  </p>
                )}

                <button
                  type="button"
                  disabled={downloading}
                  onClick={() => void handleDownloadConverted()}
                  className="btn-lime px-4 h-9 rounded-lg font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-2 shrink-0 whitespace-nowrap cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>
                    {downloading
                      ? 'Downloading...'
                      : `Download ${convertedResult.outputExt}`}
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
