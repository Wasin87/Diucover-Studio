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
import { type ScanMode, applyScanFilter } from '../lib/docScanner';
import { exportAsDocx, exportAsImage, exportAsPdf } from '../lib/exporters';
import { splitRichHtmlPages } from '../lib/richTextUtils';
import { applyPageSeo } from '../lib/seo';

const PREVIEW_SCAN_MODES: { id: ScanMode; label: string }[] = [
  { id: 'camscanner-clear', label: 'CamScanner Clear' },
  { id: 'bw-document', label: 'B&W' },
  { id: 'sepia', label: 'Sepia' },
  { id: 'original', label: 'Original' },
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
    <div className="min-h-screen pt-12 sm:pt-14 pb-24 md:pb-12 overflow-x-hidden">
      <Navbar />

      <header className="px-3 sm:px-6 md:px-10 pt-3 sm:pt-6 pb-2">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-2 sm:gap-3">
          <Link
            to="/form"
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-[#166534] bg-white/80 hover:bg-white px-3 py-1.5 sm:py-2 rounded-lg border border-[#A3E635]/50 transition shrink-0"
          >
            <span aria-hidden="true">←</span> Back to Form
          </Link>
          <Link
            to="/"
            className="inline-flex items-center gap-1 text-xs sm:text-sm font-semibold text-[#65A30D] hover:text-[#166534] transition shrink-0"
          >
            Home
          </Link>
        </div>
      </header>

      <section className="px-3 sm:px-6 md:px-10 mt-2 sm:mt-4">
        <div className="max-w-5xl mx-auto">
          <h1 className="font-display text-xl sm:text-3xl text-[#166534] mb-1">
            Your document
          </h1>
          <p className="text-xs sm:text-sm text-gray-600 mb-3 sm:mb-5">
            Total mark: <strong>{TOTAL_MARKS[generated.type]}</strong> · Pages:{' '}
            <strong>{1 + generated.images.length + textPages.length}</strong> (1 cover +{' '}
            {generated.images.length} page{generated.images.length === 1 ? '' : 's'} +{' '}
            {textPages.length} text)
          </p>

          <div className="sticky top-14 sm:top-16 z-30 bg-white/90 backdrop-blur-md rounded-2xl p-2.5 sm:p-3 mb-4 sm:mb-5 border border-[#A3E635]/40 shadow-sm">
            <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2 sm:gap-3 sm:justify-start">
              {actions.map((action) => (
                <button
                  key={action.label}
                  onClick={() => void runExport(action.label, action.fn)}
                  disabled={busyLabel !== null || switchingScan || action.disabled}
                  title={action.disabled ? action.tip : `Download ${action.label}`}
                  className="px-3 sm:px-5 py-2 rounded-xl sm:rounded-full text-white font-semibold text-xs sm:text-sm flex items-center gap-1.5 sm:gap-2 transition active:scale-95 hover:scale-[1.02] shadow-md disabled:opacity-50 disabled:cursor-not-allowed justify-center"
                  style={{ background: action.color }}
                >
                  {busyLabel === action.label ? (
                    <span className="inline-block w-4 h-4 rounded-full border-2 border-white border-t-transparent animate-spin" />
                  ) : (
                    <span>{action.icon}</span>
                  )}
                  <span className="whitespace-nowrap">Download {action.label}</span>
                </button>
              ))}
            </div>

            {generated.images.length > 0 && (
              <div className="mt-2.5 pt-2 border-t border-[#A3E635]/30 flex flex-wrap items-center gap-1.5 sm:gap-2">
                <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-[#65A30D]">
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
                      className={`px-2.5 py-1 rounded-full text-[11px] sm:text-xs font-semibold transition border ${
                        active
                          ? 'bg-[#166534] text-white border-[#166534]'
                          : 'bg-white text-[#166534] border-[#A3E635] hover:bg-[#ECFCCB]'
                      }`}
                    >
                      {m.label}
                    </button>
                  );
                })}
              </div>
            )}

            {hasExtraPages && (
              <p className="mt-2 text-[11px] sm:text-xs text-gray-500 text-center sm:text-left">
                PNG &amp; JPG export the cover page only. Use PDF or DOCX for full document with
                images and text.
              </p>
            )}
          </div>

          <div className="overflow-hidden flex justify-center bg-[#F7FEE7] rounded-2xl p-2 sm:p-6 md:p-8 border border-[#A3E635]/40">
            <div className="a4-wrap shrink-0 flex flex-col items-center gap-6" style={{ width: 794 }}>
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
