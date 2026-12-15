import { FilePlus2 } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import {
  CoverPage,
  ImageAttachmentPage,
  TOTAL_MARKS,
  TextAttachmentPage,
  resolveCoverTitle,
} from '../components/CoverPage';
import { MobileNav } from '../components/MobileNav';
import { Navbar } from '../components/Navbar';
import { DEFAULT_EXTRA_TEXT_STYLE, coverStore, useCoverStore } from '../lib/coverStore';
import { launchSuccessConfetti } from '../lib/confetti';
import { type ScanMode, applyScanFilter } from '../lib/docScanner';
import { exportAsDocx, exportAsImage, exportAsPdf } from '../lib/exporters';
import { splitRichHtmlPages } from '../lib/richTextUtils';
import { applyPageSeo } from '../lib/seo';

const PREVIEW_SCAN_MODES: { id: ScanMode; label: string }[] = [
  { id: 'original', label: 'Original' },
  { id: 'camscanner-clear', label: 'CamScanner Clear' },
  { id: 'bw-document', label: 'Black & White' },
  { id: 'sepia', label: 'Sepia' },
];

export function PreviewPage() {
  const { generated } = useCoverStore();
  const navigate = useNavigate();
  const [busyLabel, setBusyLabel] = useState<string | null>(null);
  const [switchingScan, setSwitchingScan] = useState(false);

  useEffect(() => {
    const label = generated ? resolveCoverTitle(generated) : 'Preview & Download';
    applyPageSeo({
      title: `${label} Preview — DIU Cover & Document Studio`,
      description: `Preview and download your Daffodil International University ${label} document as print-ready PDF, DOCX, PNG, or JPG.`,
      path: '/preview',
    });
  }, [generated]);

  useEffect(() => {
    if (!generated) {
      navigate('/form', { replace: true });
    }
  }, [generated, navigate]);

  const textPages = useMemo(
    () =>
      generated
        ? splitRichHtmlPages(
            generated.extraTextHtml || '',
            generated.extraText,
            generated.extraTextStyle || DEFAULT_EXTRA_TEXT_STYLE,
          )
        : [],
    [generated],
  );

  if (!generated) return null;

  const handlePreviewScanMode = async (mode: ScanMode) => {
    if (switchingScan || generated.scanMode === mode) return;
    setSwitchingScan(true);
    try {
      const updatedImages = await Promise.all(
        generated.images.map(async (img) => ({
          ...img,
          dataUrl:
            mode === 'original'
              ? img.originalDataUrl
              : await applyScanFilter(img.originalDataUrl, mode),
        })),
      );
      coverStore.setScanMode(mode);
      coverStore.replaceImages(updatedImages);
      coverStore.setGenerated({
        ...generated,
        scanMode: mode,
        images: updatedImages,
      });
    } catch {
      toast.error('Failed to update scan filter');
    } finally {
      setSwitchingScan(false);
    }
  };

  const runExport = async (label: string, fn: () => Promise<void>) => {
    if (busyLabel || switchingScan) return;
    setBusyLabel(label);
    const toastId = toast.loading(`Preparing ${label}...`);
    try {
      await fn();
      launchSuccessConfetti();
      toast.success(`${label} downloaded successfully!`, {
        id: toastId,
        description: 'Check your downloads or gallery.',
      });
    } catch (err) {
      console.error(err);
      toast.error(`Failed to download ${label}`, {
        id: toastId,
        description: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setBusyLabel(null);
    }
  };

  const hasExtraPages = generated.images.length > 0 || textPages.length > 0;
  const actions = [
    {
      label: 'PDF',
      color: '#84CC16',
      icon: '📄',
      fn: () => exportAsPdf(generated),
      disabled: false,
      tip: 'Download PDF',
    },
    {
      label: 'DOCX',
      color: '#166534',
      icon: '💾',
      fn: () => exportAsDocx(generated, textPages),
      disabled: false,
      tip: 'Download DOCX',
    },
    {
      label: 'PNG',
      color: '#65A30D',
      icon: '🖼️',
      fn: () => exportAsImage(generated, 'png'),
      disabled: hasExtraPages,
      tip: 'PNG/JPG exports the cover page only. Remove extra text/images to enable.',
    },
    {
      label: 'JPG',
      color: '#4D7C0F',
      icon: '📸',
      fn: () => exportAsImage(generated, 'jpg'),
      disabled: hasExtraPages,
      tip: 'PNG/JPG exports the cover page only. Remove extra text/images to enable.',
    },
  ];

  return (
    <div className="min-h-screen pt-12 sm:pt-[52px] lg:pt-14 pb-20 md:pb-10 overflow-x-clip">
      <Navbar />

      <header className="px-3 sm:px-5 lg:px-8 pt-2.5 sm:pt-4 pb-1.5">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-2 sm:gap-3">
          <Link
            to="/form"
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-[#166534] dark:text-[#A3E635] bg-white/80 dark:bg-neutral-900 hover:bg-white dark:hover:bg-neutral-800 px-2.5 sm:px-3 py-1.5 rounded-lg border border-[#A3E635]/50 dark:border-[#84CC16]/50 transition shrink-0"
          >
            <span aria-hidden="true">←</span> Back to Form
          </Link>
          <Link
            to="/"
            className="inline-flex items-center gap-1 text-xs sm:text-sm font-semibold text-[#65A30D] dark:text-[#84CC16] hover:text-[#166534] dark:hover:text-[#A3E635] transition shrink-0"
          >
            Home
          </Link>
        </div>
      </header>

      <section className="px-3 sm:px-5 lg:px-8 mt-1.5 sm:mt-3">
        <div className="max-w-6xl mx-auto">
          <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1 mb-2.5 sm:mb-4">
            <h1 className="font-display text-lg sm:text-2xl lg:text-3xl text-[#166534] dark:text-[#A3E635]">
              Your document
            </h1>
            <p className="text-[11px] sm:text-xs lg:text-sm text-gray-600 dark:text-white/85 tabular-nums">
              Total mark: <strong>{TOTAL_MARKS[generated.type]}</strong> · Pages:{' '}
              <strong>{1 + generated.images.length + textPages.length}</strong> (1 cover +{' '}
              {generated.images.length} page{generated.images.length === 1 ? '' : 's'} +{' '}
              {textPages.length} text)
            </p>
          </div>

          <div className="sticky top-12 sm:top-[52px] lg:top-14 z-40 bg-white/95 dark:bg-black/95 backdrop-blur-xl rounded-xl sm:rounded-2xl p-2 sm:p-2.5 lg:p-3 mb-3.5 sm:mb-5 border-2 border-[#84CC16]/80 shadow-[0_12px_32px_-8px_rgba(22,101,52,0.22)] dark:shadow-[0_12px_32px_-8px_rgba(0,0,0,0.85)]">
            <div className="grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center gap-1.5 sm:gap-2 sm:justify-start">
              {actions.map((action) => (
                <button
                  key={action.label}
                  onClick={() => void runExport(action.label, action.fn)}
                  disabled={busyLabel !== null || switchingScan || action.disabled}
                  title={action.disabled ? action.tip : `Download ${action.label}`}
                  className="px-2 sm:px-3.5 lg:px-4 py-1.5 sm:py-2 rounded-lg sm:rounded-full text-white font-semibold text-[11px] sm:text-xs lg:text-sm flex items-center gap-1 sm:gap-1.5 transition active:scale-95 hover:scale-[1.02] shadow-md disabled:opacity-50 disabled:cursor-not-allowed justify-center cursor-pointer"
                  style={{ background: action.color }}
                >
                  {busyLabel === action.label ? (
                    <span className="inline-block w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-full border-2 border-white border-t-transparent animate-spin" />
                  ) : (
                    <span>{action.icon}</span>
                  )}
                  <span className="whitespace-nowrap">Download {action.label}</span>
                </button>
              ))}

              <button
                type="button"
                onClick={() =>
                  navigate('/form#additional', {
                    state: { openAdditional: true },
                  })
                }
                title="Add or merge PDF, PPTX slides, images, or extra text with this cover page"
                className="col-span-2 sm:col-auto px-2.5 sm:px-3.5 lg:px-4 py-1.5 sm:py-2 rounded-lg sm:rounded-full font-semibold text-[11px] sm:text-xs lg:text-sm flex items-center justify-center gap-1.5 transition active:scale-95 hover:scale-[1.02] bg-[#ECFCCB] dark:bg-neutral-900 hover:bg-[#D9F99D] dark:hover:bg-neutral-800 text-[#166534] dark:text-[#A3E635] border border-[#84CC16] shadow-sm whitespace-nowrap cursor-pointer"
              >
                <FilePlus2 className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                <span>Additional</span>
              </button>
            </div>

            {generated.images.length > 0 && (
              <div className="mt-2 pt-2 border-t border-[#A3E635]/30 dark:border-[#84CC16]/30 flex flex-wrap items-center gap-1 sm:gap-1.5">
                <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-[#65A30D] dark:text-[#84CC16]">
                  Scan Style:
                </span>
                {PREVIEW_SCAN_MODES.map((m) => {
                  const active = generated.scanMode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      disabled={switchingScan}
                      onClick={() => void handlePreviewScanMode(m.id)}
                      className={`px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-full text-[10px] sm:text-xs font-semibold transition border cursor-pointer ${
                        active
                          ? 'bg-[#166534] dark:bg-[#84CC16] text-white dark:text-black border-[#166534] dark:border-[#84CC16]'
                          : 'bg-white dark:bg-neutral-900 text-[#166534] dark:text-[#A3E635] border-[#A3E635] dark:border-[#84CC16]/50 hover:bg-[#ECFCCB] dark:hover:bg-neutral-800'
                      }`}
                    >
                      {m.label}
                    </button>
                  );
                })}
              </div>
            )}

            {hasExtraPages && (
              <p className="mt-1.5 text-[10px] sm:text-xs text-gray-500 dark:text-white/75 text-center sm:text-left">
                PNG &amp; JPG export the cover page only. Use PDF or DOCX for full document with
                images and text.
              </p>
            )}
          </div>

          <div className="overflow-hidden flex justify-center bg-[#F7FEE7] dark:bg-neutral-950 rounded-2xl p-2 sm:p-4 lg:p-6 border border-[#A3E635]/40 dark:border-[#84CC16]/40">
            <div className="a4-wrap shrink-0 flex flex-col items-center gap-5 sm:gap-6" style={{ width: 794 }}>
              <CoverPage data={generated} />
              {generated.images.map((img, index) => (
                <ImageAttachmentPage
                  key={img.id}
                  src={img.dataUrl}
                  index={index}
                  pageNumber={index + 2}
                />
              ))}
              {textPages.map((content, index) => (
                <TextAttachmentPage
                  key={`text-${index}`}
                  content={content}
                  isHtml
                  docStyle={generated.extraTextStyle || DEFAULT_EXTRA_TEXT_STYLE}
                  pageNumber={generated.images.length + index + 2}
                />
              ))}
            </div>
          </div>
        </div>
      </section>

      <MobileNav current="preview" />
    </div>
  );
}
