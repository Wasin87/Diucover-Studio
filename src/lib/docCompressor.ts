import { jsPDF } from 'jspdf';
import JSZip from 'jszip';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { extractPptxSlidesWithMeta } from './pptxRenderer';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export type CompressionLevel = 'low' | 'medium' | 'high';

export interface CompressedResult {
  blob: Blob;
  filename: string;
  originalSize: number;
  compressedSize: number;
  savingsPercent: number;
  outputExt: string;
  previewPages?: string[];
}

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1] || '';
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function renderCompressedPdfPass(
  pdfDoc: pdfjsLib.PDFDocumentProxy,
  scale: number,
  jpegQuality: number,
  onPage?: (pageNum: number, totalPages: number) => void,
): Promise<{ blob: Blob; previewPages: string[] }> {
  const totalPages = pdfDoc.numPages;
  const previewPages: string[] = [];
  let pdfOut: jsPDF | null = null;

  for (let i = 1; i <= totalPages; i++) {
    onPage?.(i, totalPages);
    const page = await pdfDoc.getPage(i);
    const baseVp = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport, canvas }).promise;

    const imgData = canvas.toDataURL('image/jpeg', jpegQuality);
    previewPages.push(imgData);

    const wPt = baseVp.width;
    const hPt = baseVp.height;
    const orientation = wPt >= hPt ? 'landscape' : 'portrait';

    if (!pdfOut) {
      pdfOut = new jsPDF({
        unit: 'pt',
        format: [wPt, hPt],
        orientation,
        compress: true,
      });
    } else {
      pdfOut.addPage([wPt, hPt], orientation);
    }

    pdfOut.addImage(imgData, 'JPEG', 0, 0, wPt, hPt, undefined, 'FAST');
  }

  if (!pdfOut) {
    throw new Error('Could not process PDF pages.');
  }

  return {
    blob: pdfOut.output('blob'),
    previewPages,
  };
}

export async function compressPdfFile(
  file: File,
  level: CompressionLevel,
  onProgress?: (msg: string) => void,
): Promise<CompressedResult> {
  onProgress?.('Reading PDF file...');
  const arrayBuffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
  const pdfDoc = await loadingTask.promise;
  const totalPages = pdfDoc.numPages;

  if (totalPages === 0) {
    throw new Error('The selected PDF has no pages.');
  }

  const scale = level === 'high' ? 0.9 : level === 'medium' ? 1.25 : 1.6;
  const jpegQuality = level === 'high' ? 0.36 : level === 'medium' ? 0.62 : 0.84;

  onProgress?.(`Compressing ${totalPages} PDF pages (${level.toUpperCase()} mode)...`);

  let pass = await renderCompressedPdfPass(pdfDoc, scale, jpegQuality, (p, tot) => {
    onProgress?.(`Compressing page ${p} of ${tot}...`);
  });

  // For High compression mode, attempt an extra compact pass if file size didn't drop yet
  if (level === 'high' && pass.blob.size >= file.size) {
    onProgress?.('Applying deep optimization pass...');
    const deepPass = await renderCompressedPdfPass(pdfDoc, 0.76, 0.28);
    if (deepPass.blob.size < pass.blob.size) {
      pass = deepPass;
    }
  }

  const originalSize = file.size;
  const compressedSize = pass.blob.size;
  const savings =
    originalSize > 0
      ? Math.max(0, Math.round(((originalSize - compressedSize) / originalSize) * 1000) / 10)
      : 0;

  return {
    blob: pass.blob,
    filename: `${file.name.replace(/\.[^.]+$/, '')}_compressed_${level}.pdf`,
    originalSize,
    compressedSize,
    savingsPercent: savings,
    outputExt: 'PDF',
    previewPages: pass.previewPages,
  };
}

function loadImageFromBlob(blob: Blob): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const objUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objUrl);
      resolve(null);
    };
    img.src = objUrl;
  });
}

export async function compressPptxFile(
  file: File,
  level: CompressionLevel,
  onProgress?: (msg: string) => void,
): Promise<CompressedResult> {
  onProgress?.('Unpacking PPTX presentation...');
  const zip = new JSZip();
  const loadedZip = await zip.loadAsync(file);

  const jpegQuality = level === 'high' ? 0.42 : level === 'medium' ? 0.68 : 0.86;
  const maxDim = level === 'high' ? 760 : level === 'medium' ? 1280 : 1800;

  onProgress?.(`Optimizing slide media & packaging (${level.toUpperCase()} mode)...`);

  const mediaThumbs: string[] = [];
  const mediaFolder = loadedZip.folder('ppt/media');

  if (mediaFolder) {
    const mediaEntries: { fullPath: string; entry: JSZip.JSZipObject; ext: string }[] = [];
    mediaFolder.forEach((relPath, entry) => {
      if (entry.dir) return;
      const lower = relPath.toLowerCase();
      if (lower.endsWith('.png') || lower.endsWith('.jpeg') || lower.endsWith('.jpg')) {
        mediaEntries.push({
          fullPath: `ppt/media/${relPath}`,
          entry,
          ext: lower.endsWith('.png') ? 'png' : 'jpeg',
        });
      }
    });

    for (let idx = 0; idx < mediaEntries.length; idx++) {
      const { fullPath, entry, ext } = mediaEntries[idx];
      onProgress?.(`Compressing media ${idx + 1} of ${mediaEntries.length}...`);
      try {
        const origBytes = await entry.async('uint8array');
        const origBlob = new Blob([origBytes.slice()], {
          type: ext === 'png' ? 'image/png' : 'image/jpeg',
        });
        const img = await loadImageFromBlob(origBlob);
        if (!img || img.width <= 0 || img.height <= 0) continue;

        let w = img.width;
        let h = img.height;
        if (w > maxDim || h > maxDim) {
          if (w > h) {
            h = Math.max(1, Math.round((h * maxDim) / w));
            w = maxDim;
          } else {
            w = Math.max(1, Math.round((w * maxDim) / h));
            h = maxDim;
          }
        }

        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) continue;

        let hasTransparency = false;
        if (ext === 'png') {
          ctx.drawImage(img, 0, 0, w, h);
          const pixels = ctx.getImageData(0, 0, w, h).data;
          for (let p = 3; p < pixels.length; p += 16) {
            if (pixels[p] < 250) {
              hasTransparency = true;
              break;
            }
          }
        }

        let newBytes: Uint8Array;
        let thumbUrl: string;
        if (ext === 'png' || hasTransparency) {
          if (!hasTransparency) {
            ctx.drawImage(img, 0, 0, w, h);
          }
          thumbUrl = canvas.toDataURL('image/png');
          newBytes = dataUrlToUint8Array(thumbUrl);
        } else {
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          thumbUrl = canvas.toDataURL('image/jpeg', jpegQuality);
          newBytes = dataUrlToUint8Array(thumbUrl);
        }

        if (mediaThumbs.length < 8) {
          mediaThumbs.push(thumbUrl);
        }

        // Only replace the zip media file if our compressed payload actually reduces size
        if (newBytes.byteLength > 0 && newBytes.byteLength < origBytes.byteLength) {
          loadedZip.file(fullPath, newBytes);
        }
      } catch {
        // Leave unsupported media untouched
      }
    }
  }

  onProgress?.('Repackaging compressed PPTX...');
  const outFilename = `${file.name.replace(/\.[^.]+$/, '')}_compressed_${level}.pptx`;
  const blob = await loadedZip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: level === 'high' ? 9 : level === 'medium' ? 6 : 3 },
    mimeType:
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  });

  onProgress?.('Rendering compressed slide previews...');
  let previewPages: string[] = [];
  try {
    const compressedFile = new File([blob], outFilename, { type: blob.type });
    const rendered = await extractPptxSlidesWithMeta(compressedFile);
    previewPages = rendered.pages.map((p) => p.originalDataUrl);
  } catch {
    previewPages = mediaThumbs;
  }

  const originalSize = file.size;
  const compressedSize = blob.size;
  const savings =
    originalSize > 0
      ? Math.max(0, Math.round(((originalSize - compressedSize) / originalSize) * 1000) / 10)
      : 0;

  return {
    blob,
    filename: outFilename,
    originalSize,
    compressedSize,
    savingsPercent: savings,
    outputExt: 'PPTX',
    previewPages,
  };
}

