import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export type ScanMode = 'camscanner-clear' | 'bw-document' | 'sepia' | 'original';

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function dilateMax5x5(
  src: Uint8ClampedArray,
  w: number,
  h: number,
): Uint8ClampedArray {
  const dst = new Uint8ClampedArray(src.length);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - 2);
    const y1 = Math.min(h - 1, y + 2);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - 2);
      const x1 = Math.min(w - 1, x + 2);
      let maxR = 0;
      let maxG = 0;
      let maxB = 0;
      for (let ny = y0; ny <= y1; ny++) {
        const rowOffset = ny * w;
        for (let nx = x0; nx <= x1; nx++) {
          const idx = (rowOffset + nx) * 4;
          if (src[idx] > maxR) maxR = src[idx];
          if (src[idx + 1] > maxG) maxG = src[idx + 1];
          if (src[idx + 2] > maxB) maxB = src[idx + 2];
        }
      }
      const outIdx = (y * w + x) * 4;
      dst[outIdx] = maxR;
      dst[outIdx + 1] = maxG;
      dst[outIdx + 2] = maxB;
      dst[outIdx + 3] = 255;
    }
  }
  return dst;
}

function boxBlur3x3(
  src: Uint8ClampedArray,
  w: number,
  h: number,
): Uint8ClampedArray {
  const dst = new Uint8ClampedArray(src.length);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - 1);
    const y1 = Math.min(h - 1, y + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - 1);
      const x1 = Math.min(w - 1, x + 1);
      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      let count = 0;
      for (let ny = y0; ny <= y1; ny++) {
        const rowOffset = ny * w;
        for (let nx = x0; nx <= x1; nx++) {
          const idx = (rowOffset + nx) * 4;
          sumR += src[idx];
          sumG += src[idx + 1];
          sumB += src[idx + 2];
          count++;
        }
      }
      const outIdx = (y * w + x) * 4;
      dst[outIdx] = Math.round(sumR / count);
      dst[outIdx + 1] = Math.round(sumG / count);
      dst[outIdx + 2] = Math.round(sumB / count);
      dst[outIdx + 3] = 255;
    }
  }
  return dst;
}

function applyUnsharpMask(
  px: Uint8ClampedArray,
  w: number,
  h: number,
  amount = 0.42,
): void {
  const copy = new Uint8ClampedArray(px);
  for (let y = 1; y < h - 1; y++) {
    const row = y * w;
    for (let x = 1; x < w - 1; x++) {
      const idx = (row + x) * 4;
      const up = ((y - 1) * w + x) * 4;
      const dn = ((y + 1) * w + x) * 4;
      const lf = (row + x - 1) * 4;
      const rt = (row + x + 1) * 4;

      for (let c = 0; c < 3; c++) {
        const center = copy[idx + c];
        const blur =
          (center * 4 +
            copy[up + c] +
            copy[dn + c] +
            copy[lf + c] +
            copy[rt + c]) /
          8;
        const sharpened = center + (center - blur) * amount;
        px[idx + c] = Math.max(0, Math.min(255, Math.round(sharpened)));
      }
    }
  }
}

/**
 * Maps normalized luminance [0..255] to a CamScanner-style balanced paper & ink curve:
 * - Dark pen/printed text (<= 138) becomes deep, sharp, legible dark ink without losing thin strokes.
 * - Mid-tones (138..240) preserve ruled notebook lines and margins cleanly without blowing them out.
 * - Bright paper (>= 240) becomes clean bright white (#FFFFFF).
 */
function camScannerToneLum(lum: number): number {
  const inkPivot = 138;
  const paperHigh = 240;
  if (lum >= paperHigh) return 255;
  if (lum <= inkPivot) {
    return Math.pow(Math.max(0, lum) / inkPivot, 1.55) * 76;
  }
  const t = (lum - inkPivot) / (paperHigh - inkPivot);
  return 76 + Math.pow(t, 0.85) * (255 - 76);
}

export async function applyScanFilter(
  originalDataUrl: string,
  mode: ScanMode,
): Promise<string> {
  if (mode === 'original') {
    return originalDataUrl;
  }

  const img = await loadImage(originalDataUrl);
  const maxDim = 2200;
  const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));

  const mainCanvas = document.createElement('canvas');
  mainCanvas.width = w;
  mainCanvas.height = h;
  const mainCtx = mainCanvas.getContext('2d', { willReadFrequently: true });
  if (!mainCtx) return originalDataUrl;

  mainCtx.fillStyle = '#ffffff';
  mainCtx.fillRect(0, 0, w, h);
  mainCtx.drawImage(img, 0, 0, w, h);

  // Estimate smooth local paper illumination on downscaled map
  const bgScale = Math.min(1, 130 / Math.max(w, h));
  const sw = Math.max(8, Math.round(w * bgScale));
  const sh = Math.max(8, Math.round(h * bgScale));

  const smallCanvas = document.createElement('canvas');
  smallCanvas.width = sw;
  smallCanvas.height = sh;
  const smallCtx = smallCanvas.getContext('2d', { willReadFrequently: true });
  if (!smallCtx) return originalDataUrl;

  smallCtx.drawImage(mainCanvas, 0, 0, sw, sh);
  const smallImgData = smallCtx.getImageData(0, 0, sw, sh);
  const d1 = dilateMax5x5(smallImgData.data, sw, sh);
  const d2 = dilateMax5x5(d1, sw, sh);
  const smoothed = boxBlur3x3(d2, sw, sh);
  smallImgData.data.set(smoothed);
  smallCtx.putImageData(smallImgData, 0, 0);

  const bgCanvas = document.createElement('canvas');
  bgCanvas.width = w;
  bgCanvas.height = h;
  const bgCtx = bgCanvas.getContext('2d', { willReadFrequently: true });
  if (!bgCtx) return originalDataUrl;
  bgCtx.imageSmoothingEnabled = true;
  bgCtx.imageSmoothingQuality = 'high';
  bgCtx.drawImage(smallCanvas, 0, 0, w, h);

  const imgData = mainCtx.getImageData(0, 0, w, h);
  const bgData = bgCtx.getImageData(0, 0, w, h).data;
  const px = imgData.data;

  // Step 1: White-balance illumination normalization against local paper background
  for (let i = 0; i < px.length; i += 4) {
    const br = Math.max(bgData[i], 50);
    const bg = Math.max(bgData[i + 1], 50);
    const bb = Math.max(bgData[i + 2], 50);
    px[i] = Math.min(255, Math.round((px[i] / br) * 255));
    px[i + 1] = Math.min(255, Math.round((px[i + 1] / bg) * 255));
    px[i + 2] = Math.min(255, Math.round((px[i + 2] / bb) * 255));
    px[i + 3] = 255;
  }

  // Step 2: Gentle clarity sharpening so pen strokes and ruled margins stay sharp
  applyUnsharpMask(px, w, h, 0.42);

  // Step 3: CamScanner tone mapping
  if (mode === 'bw-document') {
    for (let i = 0; i < px.length; i += 4) {
      const lum = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
      const out = Math.max(0, Math.min(255, Math.round(camScannerToneLum(lum))));
      px[i] = out;
      px[i + 1] = out;
      px[i + 2] = out;
    }
  } else if (mode === 'sepia') {
    for (let i = 0; i < px.length; i += 4) {
      const lum = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
      const out = Math.max(0, Math.min(255, camScannerToneLum(lum)));
      // Classic warm sepia tint: warm cream paper (#FDF7EC) with rich dark sepia ink
      px[i] = Math.min(255, Math.round(out * 1.0));
      px[i + 1] = Math.min(255, Math.round(out * 0.94));
      px[i + 2] = Math.min(255, Math.round(out * 0.82));
    }
  } else {
    // camscanner-clear: bright white paper, crisp dark text, preserved colored margins & ruled lines
    for (let i = 0; i < px.length; i += 4) {
      const r = px[i];
      const g = px[i + 1];
      const b = px[i + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;

      if (lum >= 240) {
        px[i] = 255;
        px[i + 1] = 255;
        px[i + 2] = 255;
      } else {
        const targetLum = camScannerToneLum(lum);
        const lumRatio = targetLum / Math.max(lum, 1);

        let nr = r * lumRatio;
        let ng = g * lumRatio;
        let nb = b * lumRatio;

        // Mildly boost chroma so red/pink notebook margins & blue ink remain vivid
        const avg = (nr + ng + nb) / 3;
        const maxDiff = Math.max(Math.abs(nr - avg), Math.abs(ng - avg), Math.abs(nb - avg));
        if (maxDiff > 12) {
          const sat = 1.24;
          nr = avg + (nr - avg) * sat;
          ng = avg + (ng - avg) * sat;
          nb = avg + (nb - avg) * sat;
        }

        px[i] = Math.max(0, Math.min(255, Math.round(nr)));
        px[i + 1] = Math.max(0, Math.min(255, Math.round(ng)));
        px[i + 2] = Math.max(0, Math.min(255, Math.round(nb)));
      }
    }
  }

  mainCtx.putImageData(imgData, 0, 0);
  return mainCanvas.toDataURL('image/jpeg', 0.93);
}

export async function extractPdfPagesAsImages(
  file: File,
): Promise<{ name: string; originalDataUrl: string }[]> {
  const buffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
  const pages: { name: string; originalDataUrl: string }[] = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const baseViewport = page.getViewport({ scale: 1 });
    const targetWidth = 1588;
    const scale = Math.min(3, Math.max(1.5, targetWidth / baseViewport.width));
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({
      canvasContext: ctx,
      viewport,
      canvas,
    }).promise;

    pages.push({
      name: `${file.name} (Page ${pageNum})`,
      originalDataUrl: canvas.toDataURL('image/jpeg', 0.94),
    });
  }

  return pages;
}
