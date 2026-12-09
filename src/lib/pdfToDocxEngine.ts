import {
  AlignmentType,
  BorderStyle,
  Document,
  HeightRule,
  ImageRun,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TabStopType,
  TextRun,
  VerticalAlignTable,
  WidthType,
} from 'docx';
import * as pdfjsLib from 'pdfjs-dist';
import { createWorker, OEM, PSM, type Worker as TesseractWorker } from 'tesseract.js';
import type { ConvertedDocumentResult, ConvertedPreviewPage } from './docConverters';

const PX_PER_POINT = 96 / 72;
const DXA_PER_POINT = 20;

const DRAW_OP_MOVE_TO = 0;
const DRAW_OP_LINE_TO = 1;
const DRAW_OP_CURVE_TO = 2;
const DRAW_OP_QUADRATIC_TO = 3;
const DRAW_OP_CLOSE_PATH = 4;

interface PdfTextSeg {
  str: string;
  xPt: number;
  yTopPt: number;
  wPt: number;
  hPt: number;
  baselinePt: number;
  fontPt: number;
  bold: boolean;
  italic: boolean;
  fontFamily: string;
  colorHex: string;
  fromOcr?: boolean;
}

interface RuleLine {
  orientation: 'h' | 'v';
  x0Pt: number;
  y0Pt: number;
  x1Pt: number;
  y1Pt: number;
  thicknessPt: number;
  colorHex: string;
}

interface RawImageRegion {
  xPt: number;
  yTopPt: number;
  wPt: number;
  hPt: number;
  textContained?: boolean;
}

interface CroppedGraphic {
  xPt: number;
  yTopPt: number;
  wPt: number;
  hPt: number;
  dataUrl: string;
}

interface DetectedTable {
  x0Pt: number;
  y0Pt: number;
  x1Pt: number;
  y1Pt: number;
  table: Table;
  plainTextSummary: string;
}

interface RowSpanSegment {
  xPt: number;
  yTopPt: number;
  wPt: number;
  hPt: number;
  baselinePt: number;
  fontPt: number;
  runs: PdfTextSeg[];
  text: string;
}

interface RowLine {
  yTopPt: number;
  bottomPt: number;
  baselinePt: number;
  fontPt: number;
  spans: RowSpanSegment[];
}

function stripExtension(filename: string): string {
  return filename.replace(/\.[^.]+$/, '') || 'document';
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

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    clamp(r).toString(16).padStart(2, '0') +
    clamp(g).toString(16).padStart(2, '0') +
    clamp(b).toString(16).padStart(2, '0')
  ).toUpperCase();
}

function colorDist(
  r1: number,
  g1: number,
  b1: number,
  r2: number,
  g2: number,
  b2: number,
): number {
  return Math.hypot(r1 - r2, g1 - g2, b1 - b2);
}

function normalizePdfFontFamily(fontDescriptor: string): string {
  const lower = fontDescriptor.toLowerCase();
  if (/times|serif|garamond|georgia|cambria|palatino|roman/.test(lower)) {
    return 'Times New Roman';
  }
  if (/courier|mono|consolas|menlo|code/.test(lower)) {
    return 'Courier New';
  }
  if (/calibri/.test(lower)) {
    return 'Calibri';
  }
  return 'Arial';
}

function sampleInkColorHex(
  data: Uint8ClampedArray,
  canvasW: number,
  canvasH: number,
  box: { x0: number; y0: number; x1: number; y1: number },
): string {
  const x0 = Math.max(0, Math.min(canvasW - 1, Math.floor(box.x0)));
  const y0 = Math.max(0, Math.min(canvasH - 1, Math.floor(box.y0)));
  const x1 = Math.max(x0 + 1, Math.min(canvasW - 1, Math.ceil(box.x1)));
  const y1 = Math.max(y0 + 1, Math.min(canvasH - 1, Math.ceil(box.y1)));

  const ringR: number[] = [];
  const ringG: number[] = [];
  const ringB: number[] = [];
  const pad = 2;
  const rx0 = Math.max(0, x0 - pad);
  const rx1 = Math.min(canvasW - 1, x1 + pad);
  const ry0 = Math.max(0, y0 - pad);
  const ry1 = Math.min(canvasH - 1, y1 + pad);

  const pushSample = (px: number, py: number) => {
    const idx = (py * canvasW + px) * 4;
    ringR.push(data[idx]);
    ringG.push(data[idx + 1]);
    ringB.push(data[idx + 2]);
  };

  for (let x = rx0; x <= rx1; x += 2) {
    pushSample(x, ry0);
    pushSample(x, ry1);
  }
  for (let y = ry0; y <= ry1; y += 2) {
    pushSample(rx0, y);
    pushSample(rx1, y);
  }

  ringR.sort((a, b) => a - b);
  ringG.sort((a, b) => a - b);
  ringB.sort((a, b) => a - b);
  const mid = Math.floor(ringR.length / 2);
  const bgR = ringR[mid] ?? 255;
  const bgG = ringG[mid] ?? 255;
  const bgB = ringB[mid] ?? 255;

  const strongPixels: { r: number; g: number; b: number; d: number }[] = [];
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const idx = (y * canvasW + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const d = colorDist(r, g, b, bgR, bgG, bgB);
      if (d > 26) {
        strongPixels.push({ r, g, b, d });
      }
    }
  }

  if (strongPixels.length > 0) {
    strongPixels.sort((a, b) => b.d - a.d);
    const takeCount = Math.max(
      1,
      Math.min(strongPixels.length, Math.ceil(strongPixels.length * 0.25)),
    );
    let sr = 0;
    let sg = 0;
    let sb = 0;
    for (let k = 0; k < takeCount; k++) {
      sr += strongPixels[k].r;
      sg += strongPixels[k].g;
      sb += strongPixels[k].b;
    }
    const avgR = sr / takeCount;
    const avgG = sg / takeCount;
    const avgB = sb / takeCount;
    // Normalize near-black ink to pure 000000 for crisp Word typography
    if (avgR < 45 && avgG < 45 && avgB < 45) return '000000';
    return rgbToHex(avgR, avgG, avgB);
  }

  const bgLum = 0.299 * bgR + 0.587 * bgG + 0.114 * bgB;
  return bgLum < 120 ? 'FFFFFF' : '000000';
}

function estimateWordBoldness(
  data: Uint8ClampedArray,
  canvasW: number,
  canvasH: number,
  box: { x0: number; y0: number; x1: number; y1: number },
): number {
  const x0 = Math.max(0, Math.min(canvasW - 1, Math.floor(box.x0)));
  const y0 = Math.max(0, Math.min(canvasH - 1, Math.floor(box.y0)));
  const x1 = Math.max(x0 + 1, Math.min(canvasW - 1, Math.ceil(box.x1)));
  const y1 = Math.max(y0 + 1, Math.min(canvasH - 1, Math.ceil(box.y1)));
  let total = 0;
  let dark = 0;
  let runDarkSum = 0;
  let runCount = 0;

  for (let y = y0; y <= y1; y++) {
    let run = 0;
    for (let x = x0; x <= x1; x++) {
      const idx = (y * canvasW + x) * 4;
      const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
      total++;
      if (lum < 155) {
        dark++;
        run++;
      } else if (run > 0) {
        runDarkSum += run;
        runCount++;
        run = 0;
      }
    }
    if (run > 0) {
      runDarkSum += run;
      runCount++;
    }
  }

  const density = total > 0 ? dark / total : 0;
  const avgRun = runCount > 0 ? runDarkSum / runCount : 0;
  return density * 0.6 + Math.min(1, avgRun / 8) * 0.4;
}

function extractPdfVectorOps(
  opList: { fnArray: number[]; argsArray: unknown[] },
  viewportTransform: number[],
  scaleFactor: number,
  pageWpt: number,
  pageHpt: number,
): { vectorLines: RuleLine[]; imageRegions: RawImageRegion[] } {
  const { OPS, Util } = pdfjsLib;
  const vectorLines: RuleLine[] = [];
  const imageRegions: RawImageRegion[] = [];

  const ctmStack: number[][] = [];
  let ctm = [...viewportTransform];

  const pushRuleLine = (
    x0Px: number,
    y0Px: number,
    x1Px: number,
    y1Px: number,
    thicknessPx = 1.5,
  ) => {
    const x0Pt = x0Px / scaleFactor;
    const y0Pt = y0Px / scaleFactor;
    const x1Pt = x1Px / scaleFactor;
    const y1Pt = y1Px / scaleFactor;
    const thicknessPt = Math.max(0.5, thicknessPx / scaleFactor);
    const dx = Math.abs(x1Pt - x0Pt);
    const dy = Math.abs(y1Pt - y0Pt);

    if (dy <= 2 && dx >= 24) {
      vectorLines.push({
        orientation: 'h',
        x0Pt: Math.min(x0Pt, x1Pt),
        y0Pt: (y0Pt + y1Pt) / 2,
        x1Pt: Math.max(x0Pt, x1Pt),
        y1Pt: (y0Pt + y1Pt) / 2,
        thicknessPt,
        colorHex: '000000',
      });
    } else if (dx <= 2 && dy >= 14) {
      vectorLines.push({
        orientation: 'v',
        x0Pt: (x0Pt + x1Pt) / 2,
        y0Pt: Math.min(y0Pt, y1Pt),
        x1Pt: (x0Pt + x1Pt) / 2,
        y1Pt: Math.max(y0Pt, y1Pt),
        thicknessPt,
        colorHex: '000000',
      });
    }
  };

  const applyMatrix = (pt: [number, number], m: number[]): [number, number] => [
    m[0] * pt[0] + m[2] * pt[1] + m[4],
    m[1] * pt[0] + m[3] * pt[1] + m[5],
  ];

  for (let i = 0; i < opList.fnArray.length; i++) {
    const fn = opList.fnArray[i];
    const args = opList.argsArray[i] as unknown[];

    if (fn === OPS.save) {
      ctmStack.push([...ctm]);
    } else if (fn === OPS.restore) {
      ctm = ctmStack.pop() || [...viewportTransform];
    } else if (fn === OPS.transform && Array.isArray(args) && args.length >= 6) {
      ctm = Util.transform(ctm, args as number[]);
    } else if (
      (fn === OPS.paintImageXObject || fn === OPS.paintInlineImageXObject) &&
      args
    ) {
      const p00 = applyMatrix([0, 0], ctm);
      const p10 = applyMatrix([1, 0], ctm);
      const p01 = applyMatrix([0, 1], ctm);
      const p11 = applyMatrix([1, 1], ctm);
      const xs = [p00[0], p10[0], p01[0], p11[0]].map((v) => v / scaleFactor);
      const ys = [p00[1], p10[1], p01[1], p11[1]].map((v) => v / scaleFactor);
      const xPt = Math.max(0, Math.min(...xs));
      const yTopPt = Math.max(0, Math.min(...ys));
      const maxX = Math.min(pageWpt, Math.max(...xs));
      const maxY = Math.min(pageHpt, Math.max(...ys));
      const wPt = maxX - xPt;
      const hPt = maxY - yTopPt;
      if (wPt >= 16 && hPt >= 16) {
        imageRegions.push({ xPt, yTopPt, wPt, hPt });
      }
    } else if (fn === OPS.constructPath && Array.isArray(args) && args.length >= 2) {
      const subOp = args[0] as number;
      const dataArr = args[1] as number[][] | undefined;
      const opsSeq = Array.isArray(dataArr) && Array.isArray(dataArr[0]) ? dataArr[0] : [];
      if (!opsSeq.length) continue;

      const isFillOnly = subOp === OPS.fill || subOp === OPS.eoFill;
      let curX = 0;
      let curY = 0;
      let startX = 0;
      let startY = 0;
      let polyPts: [number, number][] = [];

      const flushPolyAsRectOrLines = () => {
        if (polyPts.length === 4 || polyPts.length === 5) {
          const xs = polyPts.map((p) => p[0]);
          const ys = polyPts.map((p) => p[1]);
          const minX = Math.min(...xs);
          const maxX = Math.max(...xs);
          const minY = Math.min(...ys);
          const maxY = Math.max(...ys);
          const w = maxX - minX;
          const h = maxY - minY;
          if (isFillOnly) {
            // Thin filled rect acts as a rule line
            if (h <= 4 * scaleFactor && w >= 24 * scaleFactor) {
              pushRuleLine(minX, (minY + maxY) / 2, maxX, (minY + maxY) / 2, h);
            } else if (w <= 4 * scaleFactor && h >= 14 * scaleFactor) {
              pushRuleLine((minX + maxX) / 2, minY, (minX + maxX) / 2, maxY, w);
            }
          }
        }
        polyPts = [];
      };

      for (let k = 0; k < opsSeq.length; ) {
        const dOp = opsSeq[k++];
        if (dOp === DRAW_OP_MOVE_TO) {
          flushPolyAsRectOrLines();
          const pt = applyMatrix([opsSeq[k++], opsSeq[k++]], ctm);
          curX = pt[0];
          curY = pt[1];
          startX = curX;
          startY = curY;
          polyPts.push([curX, curY]);
        } else if (dOp === DRAW_OP_LINE_TO) {
          const pt = applyMatrix([opsSeq[k++], opsSeq[k++]], ctm);
          if (!isFillOnly) {
            pushRuleLine(curX, curY, pt[0], pt[1]);
          }
          curX = pt[0];
          curY = pt[1];
          polyPts.push([curX, curY]);
        } else if (dOp === DRAW_OP_CURVE_TO) {
          k += 4;
          const pt = applyMatrix([opsSeq[k++], opsSeq[k++]], ctm);
          curX = pt[0];
          curY = pt[1];
          polyPts = [];
        } else if (dOp === DRAW_OP_QUADRATIC_TO) {
          k += 2;
          const pt = applyMatrix([opsSeq[k++], opsSeq[k++]], ctm);
          curX = pt[0];
          curY = pt[1];
          polyPts = [];
        } else if (dOp === DRAW_OP_CLOSE_PATH) {
          if (!isFillOnly) {
            pushRuleLine(curX, curY, startX, startY);
          }
          flushPolyAsRectOrLines();
          curX = startX;
          curY = startY;
        } else {
          break;
        }
      }
      flushPolyAsRectOrLines();
    }
  }

  return { vectorLines, imageRegions };
}

function detectCanvasRuleLines(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  scaleFactor: number,
): RuleLine[] {
  const lines: RuleLine[] = [];
  const minHorizPx = Math.round(32 * scaleFactor);
  const minVertPx = Math.round(16 * scaleFactor);
  const maxThicknessPx = Math.max(4, Math.round(5.5 * scaleFactor));

  const isDarkAt = (x: number, y: number): boolean => {
    const idx = (y * width + x) * 4;
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    return lum < 165;
  };

  // Horizontal scan
  const rawHoriz: { y: number; x0: number; x1: number }[] = [];
  for (let y = 2; y < height - 2; y++) {
    let runStart = -1;
    let gap = 0;
    for (let x = 0; x < width; x++) {
      if (isDarkAt(x, y)) {
        if (runStart === -1) runStart = x;
        gap = 0;
      } else if (runStart !== -1) {
        gap++;
        if (gap > 2) {
          const runEnd = x - gap;
          if (runEnd - runStart + 1 >= minHorizPx) {
            rawHoriz.push({ y, x0: runStart, x1: runEnd });
          }
          runStart = -1;
          gap = 0;
        }
      }
    }
    if (runStart !== -1) {
      const runEnd = width - 1 - gap;
      if (runEnd - runStart + 1 >= minHorizPx) {
        rawHoriz.push({ y, x0: runStart, x1: runEnd });
      }
    }
  }

  // Merge adjacent Y scanlines of the same horizontal rule; reject thick filled bars
  const horizUsed = new Array<boolean>(rawHoriz.length).fill(false);
  for (let i = 0; i < rawHoriz.length; i++) {
    if (horizUsed[i]) continue;
    horizUsed[i] = true;
    const base = rawHoriz[i];
    let minY = base.y;
    let maxY = base.y;
    let x0 = base.x0;
    let x1 = base.x1;

    for (let j = i + 1; j < rawHoriz.length; j++) {
      if (horizUsed[j]) continue;
      const c = rawHoriz[j];
      if (c.y > maxY + 2) break;
      const overlap = Math.min(x1, c.x1) - Math.max(x0, c.x0);
      if (overlap >= minHorizPx * 0.65) {
        horizUsed[j] = true;
        maxY = Math.max(maxY, c.y);
        x0 = Math.min(x0, c.x0);
        x1 = Math.max(x1, c.x1);
      }
    }

    const thick = maxY - minY + 1;
    if (thick <= maxThicknessPx) {
      const midY = Math.round((minY + maxY) / 2);
      const midX = Math.round((x0 + x1) / 2);
      const idx = (midY * width + midX) * 4;
      lines.push({
        orientation: 'h',
        x0Pt: x0 / scaleFactor,
        y0Pt: (minY + maxY) / 2 / scaleFactor,
        x1Pt: x1 / scaleFactor,
        y1Pt: (minY + maxY) / 2 / scaleFactor,
        thicknessPt: Math.max(0.5, thick / scaleFactor),
        colorHex: rgbToHex(data[idx], data[idx + 1], data[idx + 2]),
      });
    }
  }

  // Vertical scan
  const rawVert: { x: number; y0: number; y1: number }[] = [];
  for (let x = 2; x < width - 2; x++) {
    let runStart = -1;
    let gap = 0;
    for (let y = 0; y < height; y++) {
      if (isDarkAt(x, y)) {
        if (runStart === -1) runStart = y;
        gap = 0;
      } else if (runStart !== -1) {
        gap++;
        if (gap > 2) {
          const runEnd = y - gap;
          if (runEnd - runStart + 1 >= minVertPx) {
            rawVert.push({ x, y0: runStart, y1: runEnd });
          }
          runStart = -1;
          gap = 0;
        }
      }
    }
    if (runStart !== -1) {
      const runEnd = height - 1 - gap;
      if (runEnd - runStart + 1 >= minVertPx) {
        rawVert.push({ x, y0: runStart, y1: runEnd });
      }
    }
  }

  const vertUsed = new Array<boolean>(rawVert.length).fill(false);
  for (let i = 0; i < rawVert.length; i++) {
    if (vertUsed[i]) continue;
    vertUsed[i] = true;
    const base = rawVert[i];
    let minX = base.x;
    let maxX = base.x;
    let y0 = base.y0;
    let y1 = base.y1;

    for (let j = i + 1; j < rawVert.length; j++) {
      if (vertUsed[j]) continue;
      const c = rawVert[j];
      if (c.x > maxX + 2) break;
      const overlap = Math.min(y1, c.y1) - Math.max(y0, c.y0);
      if (overlap >= minVertPx * 0.65) {
        vertUsed[j] = true;
        maxX = Math.max(maxX, c.x);
        y0 = Math.min(y0, c.y0);
        y1 = Math.max(y1, c.y1);
      }
    }

    const thick = maxX - minX + 1;
    if (thick <= maxThicknessPx) {
      const midX = Math.round((minX + maxX) / 2);
      const midY = Math.round((y0 + y1) / 2);
      const idx = (midY * width + midX) * 4;
      lines.push({
        orientation: 'v',
        x0Pt: (minX + maxX) / 2 / scaleFactor,
        y0Pt: y0 / scaleFactor,
        x1Pt: (minX + maxX) / 2 / scaleFactor,
        y1Pt: y1 / scaleFactor,
        thicknessPt: Math.max(0.5, thick / scaleFactor),
        colorHex: rgbToHex(data[idx], data[idx + 1], data[idx + 2]),
      });
    }
  }

  return lines;
}

function mergeRuleLines(allLines: RuleLine[]): RuleLine[] {
  const horiz = allLines.filter((l) => l.orientation === 'h');
  const vert = allLines.filter((l) => l.orientation === 'v');
  const out: RuleLine[] = [];

  horiz.sort((a, b) => a.y0Pt - b.y0Pt || a.x0Pt - b.x0Pt);
  for (const l of horiz) {
    const existing = out.find(
      (e) =>
        e.orientation === 'h' &&
        Math.abs(e.y0Pt - l.y0Pt) <= 2.8 &&
        Math.min(e.x1Pt, l.x1Pt) >= Math.max(e.x0Pt, l.x0Pt) - 4,
    );
    if (existing) {
      existing.x0Pt = Math.min(existing.x0Pt, l.x0Pt);
      existing.x1Pt = Math.max(existing.x1Pt, l.x1Pt);
      existing.y0Pt = (existing.y0Pt + l.y0Pt) / 2;
      existing.y1Pt = existing.y0Pt;
    } else {
      out.push({ ...l });
    }
  }

  vert.sort((a, b) => a.x0Pt - b.x0Pt || a.y0Pt - b.y0Pt);
  for (const l of vert) {
    const existing = out.find(
      (e) =>
        e.orientation === 'v' &&
        Math.abs(e.x0Pt - l.x0Pt) <= 2.8 &&
        Math.min(e.y1Pt, l.y1Pt) >= Math.max(e.y0Pt, l.y0Pt) - 4,
    );
    if (existing) {
      existing.y0Pt = Math.min(existing.y0Pt, l.y0Pt);
      existing.y1Pt = Math.max(existing.y1Pt, l.y1Pt);
      existing.x0Pt = (existing.x0Pt + l.x0Pt) / 2;
      existing.x1Pt = existing.x0Pt;
    } else {
      out.push({ ...l });
    }
  }

  return out;
}

function detectLockedLogoRegions(
  origData: Uint8ClampedArray,
  canvasW: number,
  canvasH: number,
  scaleFactor: number,
  ruleLines: RuleLine[],
  pageWpt: number,
  pageHpt: number,
): CroppedGraphic[] {
  const step = 4;
  const gw = Math.ceil(canvasW / step);
  const gh = Math.ceil(canvasH / step);
  const colorGrid = new Uint8Array(gw * gh);
  const inkGrid = new Uint8Array(gw * gh);

  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      let hasColor = false;
      let hasInk = false;
      const yEnd = Math.min(canvasH, (gy + 1) * step);
      const xEnd = Math.min(canvasW, (gx + 1) * step);
      for (let y = gy * step; y < yEnd; y++) {
        for (let x = gx * step; x < xEnd; x++) {
          const idx = (y * canvasW + x) * 4;
          const r = origData[idx];
          const g = origData[idx + 1];
          const b = origData[idx + 2];
          if (r < 236 || g < 236 || b < 236) {
            hasInk = true;
            const sat = Math.max(r, g, b) - Math.min(r, g, b);
            if (sat > 30) {
              hasColor = true;
              break;
            }
          }
        }
        if (hasColor) break;
      }
      if (hasColor) colorGrid[gy * gw + gx] = 1;
      if (hasInk) inkGrid[gy * gw + gx] = 1;
    }
  }

  // Clear rule lines so colored table borders never trigger logo lock
  for (const l of ruleLines) {
    const gx0 = Math.max(0, Math.floor(((l.x0Pt - 3) * scaleFactor) / step));
    const gy0 = Math.max(0, Math.floor(((l.y0Pt - 3) * scaleFactor) / step));
    const gx1 = Math.min(gw - 1, Math.ceil(((l.x1Pt + 3) * scaleFactor) / step));
    const gy1 = Math.min(gh - 1, Math.ceil(((l.y1Pt + 3) * scaleFactor) / step));
    for (let gy = gy0; gy <= gy1; gy++) {
      for (let gx = gx0; gx <= gx1; gx++) {
        colorGrid[gy * gw + gx] = 0;
        inkGrid[gy * gw + gx] = 0;
      }
    }
  }

  // Dilate colorful pixels slightly to merge crest + colored wordmark parts in the same logo
  const dilatedColor = new Uint8Array(gw * gh);
  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      if (!colorGrid[gy * gw + gx]) continue;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = gy + dy;
        if (ny < 0 || ny >= gh) continue;
        for (let dx = -3; dx <= 3; dx++) {
          const nx = gx + dx;
          if (nx < 0 || nx >= gw) continue;
          dilatedColor[ny * gw + nx] = 1;
        }
      }
    }
  }

  const visited = new Uint8Array(gw * gh);
  const logos: CroppedGraphic[] = [];

  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      const start = gy * gw + gx;
      if (!dilatedColor[start] || visited[start]) continue;
      visited[start] = 1;
      const queue = [start];
      let minGx = gx;
      let maxGx = gx;
      let minGy = gy;
      let maxGy = gy;
      let realColorCells = 0;

      while (queue.length) {
        const cur = queue.pop()!;
        const cx = cur % gw;
        const cy = Math.floor(cur / gw);
        if (colorGrid[cur]) realColorCells++;
        minGx = Math.min(minGx, cx);
        maxGx = Math.max(maxGx, cx);
        minGy = Math.min(minGy, cy);
        maxGy = Math.max(maxGy, cy);

        for (const nIdx of [cur - 1, cur + 1, cur - gw, cur + gw]) {
          if (nIdx < 0 || nIdx >= gw * gh || visited[nIdx] || !dilatedColor[nIdx]) continue;
          const nx = nIdx % gw;
          if (Math.abs(nx - cx) > 1) continue;
          visited[nIdx] = 1;
          queue.push(nIdx);
        }
      }

      if (realColorCells < 16) continue;

      // Expand horizontally ONLY inside the strict vertical band [minGy..maxGy] to include
      // adjacent monochrome/gray sub-wordmarks (like "International" in DIU logo)
      // while NEVER expanding downward past the white gap!
      const bandTop = minGy;
      const bandBot = maxGy;
      let expandLeft = minGx;
      let expandRight = maxGx;
      let emptyCols = 0;
      for (let x = minGx - 1; x >= 0 && emptyCols < 4; x--) {
        let colInk = false;
        for (let y = bandTop; y <= bandBot; y++) {
          if (inkGrid[y * gw + x]) {
            colInk = true;
            break;
          }
        }
        if (colInk) {
          expandLeft = x;
          emptyCols = 0;
        } else {
          emptyCols++;
        }
      }
      emptyCols = 0;
      for (let x = maxGx + 1; x < gw && emptyCols < 4; x++) {
        let colInk = false;
        for (let y = bandTop; y <= bandBot; y++) {
          if (inkGrid[y * gw + x]) {
            colInk = true;
            break;
          }
        }
        if (colInk) {
          expandRight = x;
          emptyCols = 0;
        } else {
          emptyCols++;
        }
      }

      const x0Px = Math.max(0, expandLeft * step);
      const y0Px = Math.max(0, bandTop * step);
      const x1Px = Math.min(canvasW - 1, (expandRight + 1) * step);
      const y1Px = Math.min(canvasH - 1, (bandBot + 1) * step);
      const wPt = (x1Px - x0Px) / scaleFactor;
      const hPt = (y1Px - y0Px) / scaleFactor;

      if (wPt < 24 || hPt < 20 || wPt > pageWpt * 0.85 || hPt > pageHpt * 0.45) {
        continue;
      }

      const cropped = cropGraphicDataUrl(origData, canvasW, canvasH, {
        x0: x0Px,
        y0: y0Px,
        x1: x1Px,
        y1: y1Px,
      });
      if (cropped) {
        logos.push({
          xPt: cropped.x0 / scaleFactor,
          yTopPt: cropped.y0 / scaleFactor,
          wPt: (cropped.x1 - cropped.x0 + 1) / scaleFactor,
          hPt: (cropped.y1 - cropped.y0 + 1) / scaleFactor,
          dataUrl: cropped.dataUrl,
        });
      }
    }
  }

  return logos;
}

function createCleanedOcrCanvas(
  origData: Uint8ClampedArray,
  width: number,
  height: number,
  ruleLines: RuleLine[],
  scaleFactor: number,
  clipBoxPx?: { x0: number; y0: number; w: number; h: number },
  upscale = 1,
  maskLogos?: CroppedGraphic[],
  extraPadPx = 0,
): HTMLCanvasElement {
  const srcX = clipBoxPx ? Math.max(0, Math.floor(clipBoxPx.x0)) : 0;
  const srcY = clipBoxPx ? Math.max(0, Math.floor(clipBoxPx.y0)) : 0;
  const srcW = clipBoxPx
    ? Math.max(1, Math.min(width - srcX, Math.ceil(clipBoxPx.w)))
    : width;
  const srcH = clipBoxPx
    ? Math.max(1, Math.min(height - srcY, Math.ceil(clipBoxPx.h)))
    : height;

  const tmpCanvas = document.createElement('canvas');
  tmpCanvas.width = srcW;
  tmpCanvas.height = srcH;
  const tmpCtx = tmpCanvas.getContext('2d');
  if (!tmpCtx) return tmpCanvas;

  const tmpImg = tmpCtx.createImageData(srcW, srcH);
  for (let y = 0; y < srcH; y++) {
    for (let x = 0; x < srcW; x++) {
      const sIdx = ((srcY + y) * width + (srcX + x)) * 4;
      const dIdx = (y * srcW + x) * 4;
      const lum =
        0.299 * origData[sIdx] +
        0.587 * origData[sIdx + 1] +
        0.114 * origData[sIdx + 2];
      // Crisp contrast boost for OCR accuracy
      const c = Math.max(0, Math.min(255, Math.round((lum - 24) * 1.16)));
      tmpImg.data[dIdx] = c;
      tmpImg.data[dIdx + 1] = c;
      tmpImg.data[dIdx + 2] = c;
      tmpImg.data[dIdx + 3] = 255;
    }
  }
  tmpCtx.putImageData(tmpImg, 0, 0);

  // Mask locked colorful logos so OCR does not shred logo wordmarks or skip adjacent headings
  if (maskLogos?.length) {
    tmpCtx.fillStyle = '#FFFFFF';
    for (const lg of maskLogos) {
      tmpCtx.fillRect(
        lg.xPt * scaleFactor - srcX - 2,
        lg.yTopPt * scaleFactor - srcY - 2,
        lg.wPt * scaleFactor + 4,
        lg.hPt * scaleFactor + 4,
      );
    }
  }

  // Erase long table border lines on OCR copy so Tesseract reads tight table cells without '|' artifacts
  tmpCtx.strokeStyle = '#FFFFFF';
  for (const line of ruleLines) {
    const padPx = Math.max(2, Math.ceil(line.thicknessPt * scaleFactor) + 2);
    tmpCtx.lineWidth = padPx;
    tmpCtx.beginPath();
    tmpCtx.moveTo(line.x0Pt * scaleFactor - srcX, line.y0Pt * scaleFactor - srcY);
    tmpCtx.lineTo(line.x1Pt * scaleFactor - srcX, line.y1Pt * scaleFactor - srcY);
    tmpCtx.stroke();
  }

  if (upscale <= 1.05 && extraPadPx <= 0) return tmpCanvas;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = Math.round((srcW + extraPadPx * 2) * upscale);
  outCanvas.height = Math.round((srcH + extraPadPx * 2) * upscale);
  const outCtx = outCanvas.getContext('2d');
  if (outCtx) {
    outCtx.fillStyle = '#FFFFFF';
    outCtx.fillRect(0, 0, outCanvas.width, outCanvas.height);
    outCtx.imageSmoothingEnabled = true;
    outCtx.imageSmoothingQuality = 'high';
    outCtx.drawImage(
      tmpCanvas,
      extraPadPx * upscale,
      extraPadPx * upscale,
      srcW * upscale,
      srcH * upscale,
    );
  }
  return outCanvas;
}

async function recognizeSegmentsViaOcr(
  worker: TesseractWorker,
  origData: Uint8ClampedArray,
  canvasW: number,
  canvasH: number,
  scaleFactor: number,
  ruleLines: RuleLine[],
  regionPx?: { x0: number; y0: number; w: number; h: number },
  maskLogos?: CroppedGraphic[],
  psmMode?: PSM,
): Promise<{ segments: PdfTextSeg[]; avgConfidence: number }> {
  const upscale = regionPx && regionPx.w < 900 ? 2 : 1;
  const extraPadPx = psmMode ? 12 : 0;
  const ocrCanvas = createCleanedOcrCanvas(
    origData,
    canvasW,
    canvasH,
    ruleLines,
    scaleFactor,
    regionPx,
    upscale,
    maskLogos,
    extraPadPx,
  );

  const offsetX = (regionPx ? regionPx.x0 : 0) - extraPadPx;
  const offsetY = (regionPx ? regionPx.y0 : 0) - extraPadPx;

  if (psmMode) {
    await worker.setParameters({ tessedit_pageseg_mode: psmMode });
  }
  const res = await worker.recognize(ocrCanvas, undefined, { blocks: true });
  if (psmMode) {
    await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO });
  }
  const rawWords: {
    text: string;
    conf: number;
    x0Px: number;
    y0Px: number;
    x1Px: number;
    y1Px: number;
    baselineYPx: number;
    lineFontPt: number;
    boldScore: number;
    colorHex: string;
  }[] = [];

  const blocks = res.data.blocks || [];
  for (const block of blocks) {
    for (const para of block.paragraphs || []) {
      for (const line of para.lines || []) {
        const lineH = Math.max(8, (line.bbox.y1 - line.bbox.y0) / upscale);
        const lineFontPt = Math.max(7.5, Math.min(44, (lineH / scaleFactor) * 0.78));
        const lineBasePx =
          offsetY +
          ((line.baseline?.y0 && line.baseline?.y1
            ? (line.baseline.y0 + line.baseline.y1) / 2
            : line.bbox.y1 - lineH * 0.18 * upscale) /
            upscale);

        for (const w of line.words || []) {
          const clean = (w.text || '').trim();
          if (!clean) continue;
          if (w.confidence < 35) continue;
          // Drop single stray pipe/underscore noise along borders
          if (/^[|_~`]+$/.test(clean)) continue;

          const x0Px = offsetX + w.bbox.x0 / upscale;
          const y0Px = offsetY + w.bbox.y0 / upscale;
          const x1Px = offsetX + w.bbox.x1 / upscale;
          const y1Px = offsetY + w.bbox.y1 / upscale;
          if (x1Px <= x0Px + 1 || y1Px <= y0Px + 1) continue;

          const colorHex = sampleInkColorHex(origData, canvasW, canvasH, {
            x0: x0Px,
            y0: y0Px,
            x1: x1Px,
            y1: y1Px,
          });
          const boldScore = estimateWordBoldness(origData, canvasW, canvasH, {
            x0: x0Px,
            y0: y0Px,
            x1: x1Px,
            y1: y1Px,
          });

          rawWords.push({
            text: clean,
            conf: w.confidence,
            x0Px,
            y0Px,
            x1Px,
            y1Px,
            baselineYPx: Math.max(y0Px + 4, Math.min(y1Px, lineBasePx)),
            lineFontPt,
            boldScore,
            colorHex,
          });
        }
      }
    }
  }

  if (!rawWords.length) {
    return { segments: [], avgConfidence: 0 };
  }

  // Median boldness threshold to cleanly detect bold headings & labels on scanned pages
  const sortedScores = [...rawWords].map((w) => w.boldScore).sort((a, b) => a - b);
  const medianBold = sortedScores[Math.floor(sortedScores.length * 0.5)] || 0.25;
  const boldCutoff = Math.max(0.32, medianBold * 1.24);

  const avgConfidence =
    rawWords.reduce((s, w) => s + w.conf, 0) / rawWords.length;

  const segments: PdfTextSeg[] = rawWords.map((w) => ({
    str: w.text,
    xPt: w.x0Px / scaleFactor,
    yTopPt: w.y0Px / scaleFactor,
    wPt: (w.x1Px - w.x0Px) / scaleFactor,
    hPt: (w.y1Px - w.y0Px) / scaleFactor,
    baselinePt: w.baselineYPx / scaleFactor,
    fontPt: Math.round(w.lineFontPt * 2) / 2,
    bold: w.boldScore >= boldCutoff || w.lineFontPt >= 15.5,
    italic: false,
    fontFamily: 'Times New Roman',
    colorHex: w.colorHex,
    fromOcr: true,
  }));

  return { segments, avgConfidence };
}

function clusterSortedValues(vals: number[], tolerance = 5): number[] {
  if (!vals.length) return [];
  const sorted = [...vals].sort((a, b) => a - b);
  const clusters: number[][] = [[sorted[0]]];
  for (let i = 1; i < sorted.length; i++) {
    const last = clusters[clusters.length - 1];
    if (sorted[i] - last[last.length - 1] <= tolerance) {
      last.push(sorted[i]);
    } else {
      clusters.push([sorted[i]]);
    }
  }
  return clusters.map((c) => c.reduce((s, v) => s + v, 0) / c.length);
}

function sampleCellFillHex(
  data: Uint8ClampedArray,
  canvasW: number,
  canvasH: number,
  cellBoxPx: { x0: number; y0: number; x1: number; y1: number },
): string | undefined {
  const x0 = Math.max(0, Math.min(canvasW - 1, Math.floor(cellBoxPx.x0 + 4)));
  const x1 = Math.max(x0, Math.min(canvasW - 1, Math.ceil(cellBoxPx.x1 - 4)));
  const y0 = Math.max(0, Math.min(canvasH - 1, Math.floor(cellBoxPx.y0 + 4)));
  const y1 = Math.max(y0, Math.min(canvasH - 1, Math.ceil(cellBoxPx.y1 - 4)));
  if (x1 <= x0 + 4 || y1 <= y0 + 4) return undefined;

  const rs: number[] = [];
  const gs: number[] = [];
  const bs: number[] = [];
  const stepX = Math.max(2, Math.floor((x1 - x0) / 14));
  const stepY = Math.max(2, Math.floor((y1 - y0) / 8));

  for (let y = y0; y <= y1; y += stepY) {
    for (let x = x0; x <= x1; x += stepX) {
      const idx = (y * canvasW + x) * 4;
      rs.push(data[idx]);
      gs.push(data[idx + 1]);
      bs.push(data[idx + 2]);
    }
  }
  if (!rs.length) return undefined;
  rs.sort((a, b) => a - b);
  gs.sort((a, b) => a - b);
  bs.sort((a, b) => a - b);
  // Use 75th percentile (background color brighter than dark text pixels)
  const idx75 = Math.min(rs.length - 1, Math.floor(rs.length * 0.78));
  const r = rs[idx75];
  const g = gs[idx75];
  const b = bs[idx75];
  if (r > 243 && g > 243 && b > 243) return undefined;
  return rgbToHex(r, g, b);
}

function buildTextRunsFromSegs(segs: PdfTextSeg[]): TextRun[] {
  const runs: TextRun[] = [];
  const ordered = [...segs].sort((a, b) => a.xPt - b.xPt);

  for (let i = 0; i < ordered.length; i++) {
    const seg = ordered[i];
    if (i > 0) {
      const prev = ordered[i - 1];
      const gapPt = seg.xPt - (prev.xPt + prev.wPt);
      if (gapPt > seg.fontPt * 0.14 && !prev.str.endsWith(' ') && !seg.str.startsWith(' ')) {
        runs.push(
          new TextRun({
            text: ' ',
            size: Math.max(14, Math.round(seg.fontPt * 2)),
            font: seg.fontFamily,
            color: seg.colorHex,
          }),
        );
      }
    }
    runs.push(
      new TextRun({
        text: seg.str,
        bold: seg.bold,
        italics: seg.italic,
        size: Math.max(14, Math.round(seg.fontPt * 2)),
        font: seg.fontFamily,
        color: seg.colorHex,
      }),
    );
  }
  return runs;
}

function buildRowsFromSegments(segs: PdfTextSeg[]): RowLine[] {
  if (!segs.length) return [];
  const sorted = [...segs].sort((a, b) => a.baselinePt - b.baselinePt || a.xPt - b.xPt);
  const groups: PdfTextSeg[][] = [];

  for (const item of sorted) {
    const last = groups[groups.length - 1];
    if (
      last &&
      Math.abs(item.baselinePt - last[0].baselinePt) <=
        Math.max(3.5, Math.min(item.fontPt, last[0].fontPt) * 0.48)
    ) {
      last.push(item);
    } else {
      groups.push([item]);
    }
  }

  return groups.map((row) => {
    row.sort((a, b) => a.xPt - b.xPt);
    const spans: RowSpanSegment[] = [];
    let cur: PdfTextSeg[] = [];

    const flushSpan = () => {
      if (!cur.length) return;
      const xPt = cur[0].xPt;
      const maxX = Math.max(...cur.map((r) => r.xPt + r.wPt));
      const yTopPt = Math.min(...cur.map((r) => r.yTopPt));
      const maxY = Math.max(...cur.map((r) => r.yTopPt + r.hPt));
      const avgFont = cur.reduce((s, r) => s + r.fontPt, 0) / cur.length;
      spans.push({
        xPt,
        yTopPt,
        wPt: Math.max(4, maxX - xPt),
        hPt: Math.max(8, maxY - yTopPt),
        baselinePt: cur[0].baselinePt,
        fontPt: avgFont,
        runs: cur,
        text: cur.map((r) => r.str).join(' '),
      });
      cur = [];
    };

    for (const seg of row) {
      if (!cur.length) {
        cur.push(seg);
        continue;
      }
      const prev = cur[cur.length - 1];
      const gap = seg.xPt - (prev.xPt + prev.wPt);
      const maxWordGap = Math.max(14, Math.max(prev.fontPt, seg.fontPt) * 1.85);
      if (gap > maxWordGap) {
        flushSpan();
      }
      cur.push(seg);
    }
    flushSpan();

    const yTopPt = Math.min(...spans.map((s) => s.yTopPt));
    const bottomPt = Math.max(...spans.map((s) => s.yTopPt + s.hPt));
    const baselinePt = spans[0].baselinePt;
    const fontPt = spans.reduce((s, sp) => s + sp.fontPt, 0) / spans.length;

    return { yTopPt, bottomPt, baselinePt, fontPt, spans };
  });
}

function buildParagraphsInsideBox(
  segs: PdfTextSeg[],
  boxX0Pt: number,
  boxX1Pt: number,
): { paragraphs: Paragraph[]; plainText: string } {
  if (!segs.length) {
    return { paragraphs: [new Paragraph({ children: [] })], plainText: '' };
  }
  const rows = buildRowsFromSegments(segs);
  const boxW = Math.max(10, boxX1Pt - boxX0Pt);
  const boxCenter = (boxX0Pt + boxX1Pt) / 2;
  const paragraphs: Paragraph[] = [];
  const textLines: string[] = [];

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    const gapBeforePt = i === 0 ? 0 : Math.max(0, row.yTopPt - rows[i - 1].bottomPt);

    if (row.spans.length === 1) {
      const sp = row.spans[0];
      const spCenter = sp.xPt + sp.wPt / 2;
      const isCentered =
        Math.abs(spCenter - boxCenter) <= Math.max(7, boxW * 0.08) &&
        sp.wPt < boxW * 0.82 &&
        sp.xPt - boxX0Pt > 6;
      const isRight =
        !isCentered &&
        Math.abs(sp.xPt + sp.wPt - boxX1Pt) <= 8 &&
        sp.xPt - boxX0Pt > boxW * 0.35;

      paragraphs.push(
        new Paragraph({
          alignment: isCentered
            ? AlignmentType.CENTER
            : isRight
              ? AlignmentType.RIGHT
              : AlignmentType.LEFT,
          spacing: {
            before: Math.round(Math.min(10, gapBeforePt) * DXA_PER_POINT),
            after: 20,
            line: Math.max(200, Math.round(row.fontPt * 23)),
          },
          children: buildTextRunsFromSegs(sp.runs),
        }),
      );
      textLines.push(sp.text);
    } else {
      const tabStops = row.spans.slice(1).map((sp) => ({
        type: TabStopType.LEFT,
        position: Math.max(120, Math.round((sp.xPt - boxX0Pt - 4) * DXA_PER_POINT)),
      }));
      const children: TextRun[] = [];
      row.spans.forEach((sp, idx) => {
        if (idx > 0) children.push(new TextRun({ text: '\t' }));
        children.push(...buildTextRunsFromSegs(sp.runs));
      });
      paragraphs.push(
        new Paragraph({
          tabStops,
          spacing: {
            before: Math.round(Math.min(10, gapBeforePt) * DXA_PER_POINT),
            after: 20,
            line: Math.max(200, Math.round(row.fontPt * 23)),
          },
          children,
        }),
      );
      textLines.push(row.spans.map((s) => s.text).join('  |  '));
    }
  }

  return { paragraphs, plainText: textLines.join('\n') };
}

function detectAndExtractTables(
  ruleLines: RuleLine[],
  allSegments: PdfTextSeg[],
  origData: Uint8ClampedArray,
  canvasW: number,
  canvasH: number,
  scaleFactor: number,
): { tables: DetectedTable[]; remainingSegments: PdfTextSeg[]; tableBoxes: { x0Pt: number; y0Pt: number; x1Pt: number; y1Pt: number }[] } {
  const horiz = ruleLines.filter((l) => l.orientation === 'h');
  const vert = ruleLines.filter((l) => l.orientation === 'v');

  // Connected component grouping of intersecting H and V lines
  const lines = [...horiz, ...vert];
  const n = lines.length;
  const visited = new Array<boolean>(n).fill(false);
  const clusters: RuleLine[][] = [];

  const intersectsOrNear = (a: RuleLine, b: RuleLine): boolean => {
    const tol = 8;
    return (
      a.x1Pt + tol >= b.x0Pt &&
      b.x1Pt + tol >= a.x0Pt &&
      a.y1Pt + tol >= b.y0Pt &&
      b.y1Pt + tol >= a.y0Pt
    );
  };

  for (let i = 0; i < n; i++) {
    if (visited[i]) continue;
    visited[i] = true;
    const queue = [i];
    const cluster: RuleLine[] = [];
    while (queue.length) {
      const idx = queue.pop()!;
      const cur = lines[idx];
      cluster.push(cur);
      for (let j = 0; j < n; j++) {
        if (!visited[j] && intersectsOrNear(cur, lines[j])) {
          visited[j] = true;
          queue.push(j);
        }
      }
    }
    const hCount = cluster.filter((l) => l.orientation === 'h').length;
    const vCount = cluster.filter((l) => l.orientation === 'v').length;
    if (hCount >= 2 && vCount >= 2) {
      clusters.push(cluster);
    }
  }

  const tables: DetectedTable[] = [];
  const consumedSegSet = new Set<PdfTextSeg>();
  const tableBoxes: { x0Pt: number; y0Pt: number; x1Pt: number; y1Pt: number }[] = [];

  for (const cluster of clusters) {
    const cHoriz = cluster.filter((l) => l.orientation === 'h');
    const cVert = cluster.filter((l) => l.orientation === 'v');

    const rowYs = clusterSortedValues(
      cHoriz.map((l) => l.y0Pt),
      5.5,
    );
    const colXs = clusterSortedValues(
      cVert.map((l) => l.x0Pt),
      5.5,
    );

    if (rowYs.length < 2 || colXs.length < 2) continue;

    const x0Pt = colXs[0];
    const x1Pt = colXs[colXs.length - 1];
    const y0Pt = rowYs[0];
    const y1Pt = rowYs[rowYs.length - 1];

    if (x1Pt - x0Pt < 60 || y1Pt - y0Pt < 20) continue;

    const segsInBox = allSegments.filter((s) => {
      if (consumedSegSet.has(s)) return false;
      const cx = s.xPt + s.wPt / 2;
      const cy = s.baselinePt - s.fontPt * 0.3;
      return cx >= x0Pt - 4 && cx <= x1Pt + 4 && cy >= y0Pt - 4 && cy <= y1Pt + 4;
    });

    // Skip empty decorative page frame boxes with zero table rows/text
    if (!segsInBox.length) continue;
    // If there is only 1 giant cell (border frame around entire page!), do not trap entire page as a 1x1 Table!
    if (rowYs.length === 2 && colXs.length === 2 && y1Pt - y0Pt > 350) continue;

    const numRows = rowYs.length - 1;
    const numCols = colXs.length - 1;

    const hasVerticalWall = (colBoundaryIdx: number, rowIdx: number): boolean => {
      const targetX = colXs[colBoundaryIdx];
      const ry0 = rowYs[rowIdx];
      const ry1 = rowYs[rowIdx + 1];
      const cellH = Math.max(1, ry1 - ry0);
      return cVert.some((v) => {
        if (Math.abs(v.x0Pt - targetX) > 6) return false;
        const overlap = Math.min(ry1, v.y1Pt) - Math.max(ry0, v.y0Pt);
        return overlap >= cellH * 0.52;
      });
    };

    const hasHorizontalWall = (rowBoundaryIdx: number, colIdx: number): boolean => {
      const targetY = rowYs[rowBoundaryIdx];
      const cx0 = colXs[colIdx];
      const cx1 = colXs[colIdx + 1];
      const cellW = Math.max(1, cx1 - cx0);
      return cHoriz.some((h) => {
        if (Math.abs(h.y0Pt - targetY) > 6) return false;
        const overlap = Math.min(cx1, h.x1Pt) - Math.max(cx0, h.x0Pt);
        return overlap >= cellW * 0.52;
      });
    };

    const colWidthsDxa = [];
    for (let c = 0; c < numCols; c++) {
      colWidthsDxa.push(Math.max(240, Math.round((colXs[c + 1] - colXs[c]) * DXA_PER_POINT)));
    }
    const totalWidthDxa = colWidthsDxa.reduce((a, b) => a + b, 0);

    const borderColor = cHoriz[0]?.colorHex || '000000';
    const borderSize = Math.max(4, Math.round((cHoriz[0]?.thicknessPt || 0.75) * 6));
    const solidBorder = { style: BorderStyle.SINGLE, size: borderSize, color: borderColor };
    const noBorder = { style: BorderStyle.NONE, size: 0, color: 'auto' };

    const cellCovered = Array.from({ length: numRows }, () =>
      new Array<boolean>(numCols).fill(false),
    );
    const tableRows: TableRow[] = [];
    const tableTextRows: string[] = [];

    for (let r = 0; r < numRows; r++) {
      const rowCells: TableCell[] = [];
      const rowTextParts: string[] = [];
      const rowHeightDxa = Math.max(
        260,
        Math.round((rowYs[r + 1] - rowYs[r]) * DXA_PER_POINT),
      );

      for (let c = 0; c < numCols; c++) {
        if (cellCovered[r][c]) continue;

        let cSpan = 1;
        while (c + cSpan < numCols && !hasVerticalWall(c + cSpan, r)) {
          cSpan++;
        }

        let rSpan = 1;
        while (r + rSpan < numRows) {
          let allOpen = true;
          for (let cc = c; cc < c + cSpan; cc++) {
            if (hasHorizontalWall(r + rSpan, cc)) {
              allOpen = false;
              break;
            }
          }
          if (!allOpen) break;
          rSpan++;
        }

        for (let rr = r; rr < r + rSpan; rr++) {
          for (let cc = c; cc < c + cSpan; cc++) {
            cellCovered[rr][cc] = true;
          }
        }

        const cellX0 = colXs[c];
        const cellX1 = colXs[c + cSpan];
        const cellY0 = rowYs[r];
        const cellY1 = rowYs[r + rSpan];

        const cellSegs = segsInBox.filter((s) => {
          const cx = s.xPt + s.wPt / 2;
          const cy = s.baselinePt - s.fontPt * 0.3;
          return cx >= cellX0 - 3 && cx <= cellX1 + 3 && cy >= cellY0 - 3 && cy <= cellY1 + 3;
        });
        cellSegs.forEach((s) => consumedSegSet.add(s));

        const { paragraphs, plainText } = buildParagraphsInsideBox(
          cellSegs,
          cellX0,
          cellX1,
        );
        if (plainText.trim()) rowTextParts.push(plainText.replace(/\n/g, ' '));

        const fillHex = sampleCellFillHex(origData, canvasW, canvasH, {
          x0: cellX0 * scaleFactor,
          y0: cellY0 * scaleFactor,
          x1: cellX1 * scaleFactor,
          y1: cellY1 * scaleFactor,
        });

        const hasTop = hasHorizontalWall(r, c);
        const hasBottom = hasHorizontalWall(r + rSpan, c);
        const hasLeft = hasVerticalWall(c, r);
        const hasRight = hasVerticalWall(c + cSpan, r);

        const cellWidthDxa = colWidthsDxa
          .slice(c, c + cSpan)
          .reduce((a, b) => a + b, 0);

        rowCells.push(
          new TableCell({
            width: { size: cellWidthDxa, type: WidthType.DXA },
            columnSpan: cSpan > 1 ? cSpan : undefined,
            rowSpan: rSpan > 1 ? rSpan : undefined,
            verticalAlign: VerticalAlignTable.CENTER,
            margins: { top: 45, bottom: 45, left: 85, right: 85 },
            borders: {
              top: hasTop ? solidBorder : noBorder,
              bottom: hasBottom ? solidBorder : noBorder,
              left: hasLeft ? solidBorder : noBorder,
              right: hasRight ? solidBorder : noBorder,
            },
            shading: fillHex
              ? { type: ShadingType.CLEAR, fill: fillHex, color: 'auto' }
              : undefined,
            children: paragraphs,
          }),
        );
      }

      if (rowTextParts.length) tableTextRows.push(rowTextParts.join(' | '));
      tableRows.push(
        new TableRow({
          height: { value: rowHeightDxa, rule: HeightRule.ATLEAST },
          children: rowCells,
        }),
      );
    }

    // Center table if positioned near page center, otherwise indent from left edge
    tables.push({
      x0Pt,
      y0Pt,
      x1Pt,
      y1Pt,
      table: new Table({
        width: { size: totalWidthDxa, type: WidthType.DXA },
        columnWidths: colWidthsDxa,
        alignment: AlignmentType.CENTER,
        rows: tableRows,
      }),
      plainTextSummary: tableTextRows.join('\n'),
    });
    tableBoxes.push({ x0Pt, y0Pt, x1Pt, y1Pt });
  }

  const remainingSegments = allSegments.filter((s) => !consumedSegSet.has(s));
  return { tables, remainingSegments, tableBoxes };
}

function cropGraphicDataUrl(
  origData: Uint8ClampedArray,
  canvasW: number,
  canvasH: number,
  boxPx: { x0: number; y0: number; x1: number; y1: number },
  excludeBoxesPx: { x0: number; y0: number; x1: number; y1: number }[] = [],
): { dataUrl: string; x0: number; y0: number; x1: number; y1: number } | null {
  const bx0 = Math.max(0, Math.floor(boxPx.x0));
  const by0 = Math.max(0, Math.floor(boxPx.y0));
  const bx1 = Math.min(canvasW - 1, Math.ceil(boxPx.x1));
  const by1 = Math.min(canvasH - 1, Math.ceil(boxPx.y1));
  const bw = bx1 - bx0 + 1;
  const bh = by1 - by0 + 1;
  if (bw < 8 || bh < 8) return null;

  // Mask excluded text/table boxes to white on a temporary copy, then find tight remaining ink bounds
  const buf = new Uint8ClampedArray(bw * bh * 4);
  for (let y = 0; y < bh; y++) {
    for (let x = 0; x < bw; x++) {
      const sIdx = ((by0 + y) * canvasW + (bx0 + x)) * 4;
      const dIdx = (y * bw + x) * 4;
      buf[dIdx] = origData[sIdx];
      buf[dIdx + 1] = origData[sIdx + 1];
      buf[dIdx + 2] = origData[sIdx + 2];
      buf[dIdx + 3] = 255;
    }
  }

  for (const ex of excludeBoxesPx) {
    const ex0 = Math.max(0, Math.floor(ex.x0) - bx0);
    const ey0 = Math.max(0, Math.floor(ex.y0) - by0);
    const ex1 = Math.min(bw - 1, Math.ceil(ex.x1) - bx0);
    const ey1 = Math.min(bh - 1, Math.ceil(ex.y1) - by0);
    if (ex1 < ex0 || ey1 < ey0) continue;
    for (let y = ey0; y <= ey1; y++) {
      for (let x = ex0; x <= ex1; x++) {
        const dIdx = (y * bw + x) * 4;
        buf[dIdx] = 255;
        buf[dIdx + 1] = 255;
        buf[dIdx + 2] = 255;
        buf[dIdx + 3] = 255;
      }
    }
  }

  // Tightly trim outer pure-white margins after erasing overlapping text
  let minX = bw;
  let maxX = -1;
  let minY = bh;
  let maxY = -1;
  let nonWhiteCount = 0;
  for (let y = 0; y < bh; y++) {
    for (let x = 0; x < bw; x++) {
      const dIdx = (y * bw + x) * 4;
      const r = buf[dIdx];
      const g = buf[dIdx + 1];
      const b = buf[dIdx + 2];
      if (r < 242 || g < 242 || b < 242) {
        nonWhiteCount++;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) return null;
  const pad = 2;
  const tx0 = Math.max(0, minX - pad);
  const ty0 = Math.max(0, minY - pad);
  const tx1 = Math.min(bw - 1, maxX + pad);
  const ty1 = Math.min(bh - 1, maxY + pad);
  const w = tx1 - tx0 + 1;
  const h = ty1 - ty0 + 1;
  if (w < 8 || h < 8 || nonWhiteCount / (w * h) < 0.015) return null;

  const cropCanvas = document.createElement('canvas');
  cropCanvas.width = w;
  cropCanvas.height = h;
  const ctx = cropCanvas.getContext('2d');
  if (!ctx) return null;

  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const sIdx = ((ty0 + y) * bw + (tx0 + x)) * 4;
      const dIdx = (y * w + x) * 4;
      img.data[dIdx] = buf[sIdx];
      img.data[dIdx + 1] = buf[sIdx + 1];
      img.data[dIdx + 2] = buf[sIdx + 2];
      img.data[dIdx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  return {
    dataUrl: cropCanvas.toDataURL('image/png'),
    x0: bx0 + tx0,
    y0: by0 + ty0,
    x1: bx0 + tx1,
    y1: by0 + ty1,
  };
}

function detectNonTextGraphicsFromCanvas(
  origData: Uint8ClampedArray,
  canvasW: number,
  canvasH: number,
  scaleFactor: number,
  allSegments: PdfTextSeg[],
  tableBoxes: { x0Pt: number; y0Pt: number; x1Pt: number; y1Pt: number }[],
  ruleLines: RuleLine[],
  pageWpt: number,
  pageHpt: number,
): CroppedGraphic[] {
  const step = 4;
  const gw = Math.ceil(canvasW / step);
  const gh = Math.ceil(canvasH / step);
  const grid = new Uint8Array(gw * gh);

  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      let hasInk = false;
      const yEnd = Math.min(canvasH, (gy + 1) * step);
      const xEnd = Math.min(canvasW, (gx + 1) * step);
      for (let y = gy * step; y < yEnd && !hasInk; y++) {
        for (let x = gx * step; x < xEnd; x++) {
          const idx = (y * canvasW + x) * 4;
          if (
            origData[idx] < 236 ||
            origData[idx + 1] < 236 ||
            origData[idx + 2] < 236
          ) {
            hasInk = true;
            break;
          }
        }
      }
      if (hasInk) grid[gy * gw + gx] = 1;
    }
  }

  const clearRectPt = (
    x0Pt: number,
    y0Pt: number,
    x1Pt: number,
    y1Pt: number,
    padPt: number,
  ) => {
    const gx0 = Math.max(0, Math.floor(((x0Pt - padPt) * scaleFactor) / step));
    const gy0 = Math.max(0, Math.floor(((y0Pt - padPt) * scaleFactor) / step));
    const gx1 = Math.min(gw - 1, Math.ceil(((x1Pt + padPt) * scaleFactor) / step));
    const gy1 = Math.min(gh - 1, Math.ceil(((y1Pt + padPt) * scaleFactor) / step));
    for (let gy = gy0; gy <= gy1; gy++) {
      for (let gx = gx0; gx <= gx1; gx++) {
        grid[gy * gw + gx] = 0;
      }
    }
  };

  for (const s of allSegments) {
    clearRectPt(s.xPt, s.yTopPt, s.xPt + s.wPt, s.yTopPt + s.hPt, 4);
  }
  for (const tb of tableBoxes) {
    clearRectPt(tb.x0Pt, tb.y0Pt, tb.x1Pt, tb.y1Pt, 4);
  }
  for (const l of ruleLines) {
    clearRectPt(l.x0Pt, l.y0Pt, l.x1Pt, l.y1Pt, 3);
  }

  // Dilate remaining graphic pixels slightly so multi-part logos merge into one box
  const dilated = new Uint8Array(gw * gh);
  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      if (!grid[gy * gw + gx]) continue;
      for (let dy = -2; dy <= 2; dy++) {
        const ny = gy + dy;
        if (ny < 0 || ny >= gh) continue;
        for (let dx = -2; dx <= 2; dx++) {
          const nx = gx + dx;
          if (nx < 0 || nx >= gw) continue;
          dilated[ny * gw + nx] = 1;
        }
      }
    }
  }

  const visited = new Uint8Array(gw * gh);
  const graphics: CroppedGraphic[] = [];

  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      const start = gy * gw + gx;
      if (!dilated[start] || visited[start]) continue;
      visited[start] = 1;
      const queue = [start];
      let minGx = gx;
      let maxGx = gx;
      let minGy = gy;
      let maxGy = gy;
      let realCells = 0;

      while (queue.length) {
        const cur = queue.pop()!;
        const cx = cur % gw;
        const cy = Math.floor(cur / gw);
        if (grid[cur]) realCells++;
        minGx = Math.min(minGx, cx);
        maxGx = Math.max(maxGx, cx);
        minGy = Math.min(minGy, cy);
        maxGy = Math.max(maxGy, cy);

        const neighbors = [cur - 1, cur + 1, cur - gw, cur + gw];
        for (const nIdx of neighbors) {
          if (nIdx < 0 || nIdx >= gw * gh || visited[nIdx] || !dilated[nIdx]) continue;
          const nx = nIdx % gw;
          if (Math.abs(nx - cx) > 1) continue;
          visited[nIdx] = 1;
          queue.push(nIdx);
        }
      }

      if (realCells < 12) continue;
      const x0Px = Math.max(0, minGx * step);
      const y0Px = Math.max(0, minGy * step);
      const x1Px = Math.min(canvasW - 1, (maxGx + 1) * step);
      const y1Px = Math.min(canvasH - 1, (maxGy + 1) * step);
      const wPt = (x1Px - x0Px) / scaleFactor;
      const hPt = (y1Px - y0Px) / scaleFactor;

      if (
        wPt < 26 ||
        hPt < 22 ||
        wPt > pageWpt * 0.88 ||
        hPt > pageHpt * 0.65
      ) {
        continue;
      }

      // Measure color saturation inside this component so monochrome missed text strips are never frozen as images
      let inkTotal = 0;
      let colorPixels = 0;
      for (let y = y0Px; y <= y1Px; y += 2) {
        for (let x = x0Px; x <= x1Px; x += 2) {
          const idx = (y * canvasW + x) * 4;
          const r = origData[idx];
          const g = origData[idx + 1];
          const b = origData[idx + 2];
          if (r < 236 || g < 236 || b < 236) {
            inkTotal++;
            if (Math.max(r, g, b) - Math.min(r, g, b) > 26) colorPixels++;
          }
        }
      }
      const colorRatio = inkTotal > 0 ? colorPixels / inkTotal : 0;
      if (hPt < 68 && wPt > hPt * 1.25 && colorRatio < 0.08) {
        continue;
      }

      const excludeBoxesPx = [
        ...allSegments.map((s) => ({
          x0: (s.xPt - 3) * scaleFactor,
          y0: (s.yTopPt - 3) * scaleFactor,
          x1: (s.xPt + s.wPt + 3) * scaleFactor,
          y1: (s.yTopPt + s.hPt + 3) * scaleFactor,
        })),
        ...tableBoxes.map((tb) => ({
          x0: (tb.x0Pt - 3) * scaleFactor,
          y0: (tb.y0Pt - 3) * scaleFactor,
          x1: (tb.x1Pt + 3) * scaleFactor,
          y1: (tb.y1Pt + 3) * scaleFactor,
        })),
      ];

      const cropped = cropGraphicDataUrl(
        origData,
        canvasW,
        canvasH,
        {
          x0: x0Px,
          y0: y0Px,
          x1: x1Px,
          y1: y1Px,
        },
        excludeBoxesPx,
      );
      if (cropped) {
        graphics.push({
          xPt: cropped.x0 / scaleFactor,
          yTopPt: cropped.y0 / scaleFactor,
          wPt: (cropped.x1 - cropped.x0 + 1) / scaleFactor,
          hPt: (cropped.y1 - cropped.y0 + 1) / scaleFactor,
          dataUrl: cropped.dataUrl,
        });
      }
    }
  }

  return graphics;
}

async function recoverMissedTextBands(
  worker: TesseractWorker,
  origData: Uint8ClampedArray,
  canvasW: number,
  canvasH: number,
  scaleFactor: number,
  existingSegments: PdfTextSeg[],
  lockedLogos: CroppedGraphic[],
  ruleLines: RuleLine[],
  pageWpt: number,
): Promise<PdfTextSeg[]> {
  const step = 4;
  const gw = Math.ceil(canvasW / step);
  const gh = Math.ceil(canvasH / step);
  const grid = new Uint8Array(gw * gh);

  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      let hasDark = false;
      const yEnd = Math.min(canvasH, (gy + 1) * step);
      const xEnd = Math.min(canvasW, (gx + 1) * step);
      for (let y = gy * step; y < yEnd && !hasDark; y++) {
        for (let x = gx * step; x < xEnd; x++) {
          const idx = (y * canvasW + x) * 4;
          const lum =
            0.299 * origData[idx] +
            0.587 * origData[idx + 1] +
            0.114 * origData[idx + 2];
          if (lum < 210) {
            hasDark = true;
            break;
          }
        }
      }
      if (hasDark) grid[gy * gw + gx] = 1;
    }
  }

  const clearRectPt = (x0: number, y0: number, x1: number, y1: number, pad: number) => {
    const gx0 = Math.max(0, Math.floor(((x0 - pad) * scaleFactor) / step));
    const gy0 = Math.max(0, Math.floor(((y0 - pad) * scaleFactor) / step));
    const gx1 = Math.min(gw - 1, Math.ceil(((x1 + pad) * scaleFactor) / step));
    const gy1 = Math.min(gh - 1, Math.ceil(((y1 + pad) * scaleFactor) / step));
    for (let gy = gy0; gy <= gy1; gy++) {
      for (let gx = gx0; gx <= gx1; gx++) {
        grid[gy * gw + gx] = 0;
      }
    }
  };

  for (const s of existingSegments) {
    clearRectPt(s.xPt, s.yTopPt, s.xPt + s.wPt, s.yTopPt + s.hPt, 4);
  }
  for (const lg of lockedLogos) {
    clearRectPt(lg.xPt, lg.yTopPt, lg.xPt + lg.wPt, lg.yTopPt + lg.hPt, 3);
  }
  for (const l of ruleLines) {
    clearRectPt(l.x0Pt, l.y0Pt, l.x1Pt, l.y1Pt, 3);
  }

  // Group horizontally connected characters along the same line (wide horizontal dilation, tight vertical)
  const dilated = new Uint8Array(gw * gh);
  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      if (!grid[gy * gw + gx]) continue;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = gy + dy;
        if (ny < 0 || ny >= gh) continue;
        for (let dx = -4; dx <= 4; dx++) {
          const nx = gx + dx;
          if (nx < 0 || nx >= gw) continue;
          dilated[ny * gw + nx] = 1;
        }
      }
    }
  }

  const visited = new Uint8Array(gw * gh);
  const recovered: PdfTextSeg[] = [];

  for (let gy = 0; gy < gh; gy++) {
    for (let gx = 0; gx < gw; gx++) {
      const start = gy * gw + gx;
      if (!dilated[start] || visited[start]) continue;
      visited[start] = 1;
      const queue = [start];
      let minGx = gx;
      let maxGx = gx;
      let minGy = gy;
      let maxGy = gy;
      let realCells = 0;

      while (queue.length) {
        const cur = queue.pop()!;
        const cx = cur % gw;
        const cy = Math.floor(cur / gw);
        if (grid[cur]) realCells++;
        minGx = Math.min(minGx, cx);
        maxGx = Math.max(maxGx, cx);
        minGy = Math.min(minGy, cy);
        maxGy = Math.max(maxGy, cy);

        for (const nIdx of [cur - 1, cur + 1, cur - gw, cur + gw]) {
          if (nIdx < 0 || nIdx >= gw * gh || visited[nIdx] || !dilated[nIdx]) continue;
          const nx = nIdx % gw;
          if (Math.abs(nx - cx) > 1) continue;
          visited[nIdx] = 1;
          queue.push(nIdx);
        }
      }

      if (realCells < 4) continue;
      const x0Px = Math.max(0, minGx * step - 4);
      const y0Px = Math.max(0, minGy * step - 4);
      const x1Px = Math.min(canvasW - 1, (maxGx + 1) * step + 4);
      const y1Px = Math.min(canvasH - 1, (maxGy + 1) * step + 4);
      const wPt = (x1Px - x0Px) / scaleFactor;
      const hPt = (y1Px - y0Px) / scaleFactor;

      if (hPt < 7 || hPt > 54 || wPt < 16 || wPt > pageWpt * 0.96) continue;

      const ocr = await recognizeSegmentsViaOcr(
        worker,
        origData,
        canvasW,
        canvasH,
        scaleFactor,
        ruleLines,
        { x0: x0Px, y0: y0Px, w: x1Px - x0Px, h: y1Px - y0Px },
        lockedLogos,
        hPt <= 38 ? PSM.SINGLE_LINE : PSM.SINGLE_BLOCK,
      );
      for (const seg of ocr.segments) {
        if (/[A-Za-z0-9]/.test(seg.str)) {
          recovered.push(seg);
        }
      }
    }
  }

  return recovered;
}

export async function convertPdfToDocxStructured(
  file: File,
  onProgress?: (message: string) => void,
): Promise<ConvertedDocumentResult> {
  onProgress?.('Reading PDF document...');
  const buffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;

  if (pdf.numPages === 0) {
    throw new Error('The selected PDF has no pages.');
  }

  let ocrWorker: TesseractWorker | null = null;
  const ensureOcrWorker = async (): Promise<TesseractWorker> => {
    if (!ocrWorker) {
      onProgress?.('Initializing OCR scanner for scanned/image text...');
      ocrWorker = await createWorker('eng', OEM.LSTM_ONLY);
    }
    return ocrWorker;
  };

  const previewPages: ConvertedPreviewPage[] = [];
  const sections: {
    properties: {
      page: {
        size: { width: number; height: number };
        margin: { top: number; right: number; bottom: number; left: number };
      };
    };
    children: (Paragraph | Table)[];
  }[] = [];

  try {
    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
      onProgress?.(`Scanning page ${pageNum} of ${pdf.numPages}...`);

      const page = await pdf.getPage(pageNum);
      const baseViewport = page.getViewport({ scale: 1 });
      const pageWpt = baseViewport.width;
      const pageHpt = baseViewport.height;

      const targetWidthPx = 1800;
      const renderScale = Math.min(3.2, Math.max(2.0, targetWidthPx / pageWpt));
      const viewport = page.getViewport({ scale: renderScale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) continue;

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport, canvas }).promise;

      const pagePreviewDataUrl = canvas.toDataURL('image/jpeg', 0.88);
      const origImgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const scaleFactor = canvas.width / pageWpt;

      // 1. Native PDF text + vector lines + embedded image regions
      const [textContent, opList] = await Promise.all([
        page.getTextContent(),
        page.getOperatorList(),
      ]);

      const { vectorLines, imageRegions } = extractPdfVectorOps(
        opList as unknown as { fnArray: number[]; argsArray: unknown[] },
        viewport.transform,
        scaleFactor,
        pageWpt,
        pageHpt,
      );

      const canvasLines = detectCanvasRuleLines(
        origImgData.data,
        canvas.width,
        canvas.height,
        scaleFactor,
      );
      const ruleLines = mergeRuleLines([...vectorLines, ...canvasLines]);

      let allSegments: PdfTextSeg[] = [];
      for (const rawItem of textContent.items) {
        if (!('str' in rawItem)) continue;
        const str = rawItem.str;
        if (!str || !str.trim()) continue;

        const m = pdfjsLib.Util.transform(viewport.transform, rawItem.transform);
        const pxBaselineX = m[4];
        const pxBaselineY = m[5];
        const pxFontH = Math.max(
          6,
          Math.hypot(m[2], m[3]) ||
            Math.hypot(m[0], m[1]) ||
            rawItem.height * scaleFactor ||
            11,
        );
        const pxW = Math.max(4, (rawItem.width || 0) * scaleFactor);
        const pxYTop = pxBaselineY - pxFontH * 0.88;
        const pxYBottom = pxBaselineY + pxFontH * 0.24;

        const colorHex = sampleInkColorHex(origImgData.data, canvas.width, canvas.height, {
          x0: pxBaselineX,
          y0: pxYTop,
          x1: pxBaselineX + pxW,
          y1: pxYBottom,
        });

        const fontStyle = textContent.styles?.[rawItem.fontName];
        const fontDescriptor = `${rawItem.fontName || ''} ${fontStyle?.fontFamily || ''}`;
        const bold = /bold|black|heavy|demi|semibold/i.test(fontDescriptor);
        const italic = /italic|oblique/i.test(fontDescriptor);
        const fontFamily = normalizePdfFontFamily(fontDescriptor);
        const fontPt = Math.max(6, pxFontH / scaleFactor);

        allSegments.push({
          str,
          xPt: pxBaselineX / scaleFactor,
          yTopPt: pxYTop / scaleFactor,
          wPt: pxW / scaleFactor,
          hPt: (pxYBottom - pxYTop) / scaleFactor,
          baselinePt: pxBaselineY / scaleFactor,
          fontPt,
          bold,
          italic,
          fontFamily,
          colorHex,
          fromOcr: false,
        });
      }

      const nativeChars = allSegments.reduce((s, seg) => s + seg.str.trim().length, 0);
      let ocrApplied = false;
      let lockedLogos: CroppedGraphic[] = [];

      // 2A. Full-page OCR if scanned / image-based / rasterized PDF page
      if (nativeChars < 20) {
        onProgress?.(`Running OCR scan on page ${pageNum} of ${pdf.numPages}...`);
        // Lock colorful logos (like DIU crest + wordmark) BEFORE OCR so logo stays intact as an image
        // while titles directly underneath (e.g. "Lab Report") are scanned 100% as editable text!
        lockedLogos = detectLockedLogoRegions(
          origImgData.data,
          canvas.width,
          canvas.height,
          scaleFactor,
          ruleLines,
          pageWpt,
          pageHpt,
        );
        try {
          const worker = await ensureOcrWorker();
          const ocr = await recognizeSegmentsViaOcr(
            worker,
            origImgData.data,
            canvas.width,
            canvas.height,
            scaleFactor,
            ruleLines,
            undefined,
            lockedLogos,
          );
          if (ocr.segments.length > 0) {
            allSegments = ocr.segments;
            ocrApplied = true;
          }
          // Second-pass line recovery for large standalone headings/lines that PSM.AUTO skipped
          const missed = await recoverMissedTextBands(
            worker,
            origImgData.data,
            canvas.width,
            canvas.height,
            scaleFactor,
            allSegments,
            lockedLogos,
            ruleLines,
            pageWpt,
          );
          if (missed.length > 0) {
            allSegments.push(...missed);
            ocrApplied = true;
          }
        } catch (ocrErr) {
          console.warn('OCR fallback error on page', pageNum, ocrErr);
        }
      } else {
        // 2B. Hybrid page check: scan large embedded raster regions ONLY if they are not colorful logos
        const pageLogos = detectLockedLogoRegions(
          origImgData.data,
          canvas.width,
          canvas.height,
          scaleFactor,
          ruleLines,
          pageWpt,
          pageHpt,
        );
        const candidateImgRegions = imageRegions.filter((reg) => {
          if (reg.wPt < 85 || reg.hPt < 24) return false;
          const overlapsLogo = pageLogos.some(
            (lg) =>
              Math.min(lg.xPt + lg.wPt, reg.xPt + reg.wPt) > Math.max(lg.xPt, reg.xPt) &&
              Math.min(lg.yTopPt + lg.hPt, reg.yTopPt + reg.hPt) >
                Math.max(lg.yTopPt, reg.yTopPt),
          );
          if (overlapsLogo) return false;
          const overlappingNativeChars = allSegments
            .filter((s) => {
              const cx = s.xPt + s.wPt / 2;
              const cy = s.baselinePt - s.fontPt * 0.3;
              return (
                cx >= reg.xPt &&
                cx <= reg.xPt + reg.wPt &&
                cy >= reg.yTopPt &&
                cy <= reg.yTopPt + reg.hPt
              );
            })
            .reduce((sum, s) => sum + s.str.trim().length, 0);
          return overlappingNativeChars < 6;
        });

        for (const reg of candidateImgRegions) {
          try {
            const worker = await ensureOcrWorker();
            const ocr = await recognizeSegmentsViaOcr(
              worker,
              origImgData.data,
              canvas.width,
              canvas.height,
              scaleFactor,
              ruleLines,
              {
                x0: reg.xPt * scaleFactor,
                y0: reg.yTopPt * scaleFactor,
                w: reg.wPt * scaleFactor,
                h: reg.hPt * scaleFactor,
              },
            );
            const realWords = ocr.segments.filter((s) => /[A-Za-z0-9]{2,}/.test(s.str));
            if (realWords.length >= 2 && ocr.avgConfidence >= 55) {
              reg.textContained = true;
              allSegments.push(...ocr.segments);
              ocrApplied = true;
            }
          } catch (ocrErr) {
            console.warn('Region OCR skipped:', ocrErr);
          }
        }
      }

      // 3. Reconstruct native Word Tables from grid lines + text inside cells
      onProgress?.(`Reconstructing editable tables & layout for page ${pageNum}...`);
      const { tables, remainingSegments, tableBoxes } = detectAndExtractTables(
        ruleLines,
        allSegments,
        origImgData.data,
        canvas.width,
        canvas.height,
        scaleFactor,
      );

      // Build exclusion boxes in pixels so NO recognized text or table ever leaks into cropped logos/graphics
      const graphicExcludePx = [
        ...allSegments.map((s) => ({
          x0: (s.xPt - 3) * scaleFactor,
          y0: (s.yTopPt - 3) * scaleFactor,
          x1: (s.xPt + s.wPt + 3) * scaleFactor,
          y1: (s.yTopPt + s.hPt + 3) * scaleFactor,
        })),
        ...tableBoxes.map((tb) => ({
          x0: (tb.x0Pt - 3) * scaleFactor,
          y0: (tb.y0Pt - 3) * scaleFactor,
          x1: (tb.x1Pt + 3) * scaleFactor,
          y1: (tb.y1Pt + 3) * scaleFactor,
        })),
      ];

      // 4. Extract genuine non-text logos / diagrams / figures cleanly without adjacent text overlap
      const graphics: CroppedGraphic[] = [];
      for (const lg of lockedLogos) {
        const cleaned = cropGraphicDataUrl(
          origImgData.data,
          canvas.width,
          canvas.height,
          {
            x0: lg.xPt * scaleFactor,
            y0: lg.yTopPt * scaleFactor,
            x1: (lg.xPt + lg.wPt) * scaleFactor,
            y1: (lg.yTopPt + lg.hPt) * scaleFactor,
          },
          graphicExcludePx,
        );
        if (cleaned) {
          graphics.push({
            xPt: cleaned.x0 / scaleFactor,
            yTopPt: cleaned.y0 / scaleFactor,
            wPt: (cleaned.x1 - cleaned.x0 + 1) / scaleFactor,
            hPt: (cleaned.y1 - cleaned.y0 + 1) / scaleFactor,
            dataUrl: cleaned.dataUrl,
          });
        }
      }

      for (const reg of imageRegions) {
        if (reg.textContained) continue;
        if (reg.wPt > pageWpt * 0.88 && reg.hPt > pageHpt * 0.65) continue;
        const overlapsLocked = graphics.some(
          (g) =>
            Math.min(g.xPt + g.wPt, reg.xPt + reg.wPt) > Math.max(g.xPt, reg.xPt) &&
            Math.min(g.yTopPt + g.hPt, reg.yTopPt + reg.hPt) >
              Math.max(g.yTopPt, reg.yTopPt),
        );
        if (overlapsLocked) continue;
        const cropped = cropGraphicDataUrl(
          origImgData.data,
          canvas.width,
          canvas.height,
          {
            x0: reg.xPt * scaleFactor,
            y0: reg.yTopPt * scaleFactor,
            x1: (reg.xPt + reg.wPt) * scaleFactor,
            y1: (reg.yTopPt + reg.hPt) * scaleFactor,
          },
          graphicExcludePx,
        );
        if (cropped) {
          graphics.push({
            xPt: cropped.x0 / scaleFactor,
            yTopPt: cropped.y0 / scaleFactor,
            wPt: (cropped.x1 - cropped.x0 + 1) / scaleFactor,
            hPt: (cropped.y1 - cropped.y0 + 1) / scaleFactor,
            dataUrl: cropped.dataUrl,
          });
        }
      }

      const canvasGraphics = detectNonTextGraphicsFromCanvas(
        origImgData.data,
        canvas.width,
        canvas.height,
        scaleFactor,
        allSegments,
        tableBoxes,
        ruleLines,
        pageWpt,
        pageHpt,
      );
      for (const cg of canvasGraphics) {
        const overlapsExisting = graphics.some(
          (g) =>
            Math.min(g.xPt + g.wPt, cg.xPt + cg.wPt) > Math.max(g.xPt, cg.xPt) &&
            Math.min(g.yTopPt + g.hPt, cg.yTopPt + cg.hPt) > Math.max(g.yTopPt, cg.yTopPt),
        );
        if (!overlapsExisting) {
          graphics.push(cg);
        }
      }

      // If truly blank scanned page with zero recognized text, tables, or graphics -> preserve cleanly as image fallback
      if (!allSegments.length && !tables.length && !graphics.length) {
        previewPages.push({
          pageNumber: pageNum,
          previewDataUrl: pagePreviewDataUrl,
          widthPx: canvas.width,
          heightPx: canvas.height,
          editableCount: 0,
          tableCount: 0,
          ocrApplied: false,
          isScannedFallback: true,
        });
        sections.push({
          properties: {
            page: {
              size: {
                width: Math.round(pageWpt * DXA_PER_POINT),
                height: Math.round(pageHpt * DXA_PER_POINT),
              },
              margin: { top: 0, right: 0, bottom: 0, left: 0 },
            },
          },
          children: [
            new Paragraph({
              children: [
                new ImageRun({
                  type: 'jpg',
                  data: dataUrlToUint8Array(pagePreviewDataUrl),
                  transformation: {
                    width: Math.round(pageWpt * PX_PER_POINT),
                    height: Math.round(pageHpt * PX_PER_POINT),
                  },
                }),
              ],
            }),
          ],
        });
        continue;
      }

      // 5. Compute natural page margins from all elements
      const rows = buildRowsFromSegments(remainingSegments);
      const minXPt = Math.min(
        pageWpt * 0.14,
        ...remainingSegments.map((s) => s.xPt),
        ...tables.map((t) => t.x0Pt),
      );
      const marginLeftPt = Math.max(24, Math.min(72, Math.floor(minXPt)));
      const marginRightPt = marginLeftPt;
      const minYPt = Math.min(
        36,
        ...rows.map((r) => r.yTopPt),
        ...tables.map((t) => t.y0Pt),
        ...graphics.map((g) => g.yTopPt),
      );
      const marginTopPt = Math.max(18, Math.min(64, Math.floor(minYPt)));
      const marginBottomPt = 24;
      const contentWidthPt = Math.max(200, pageWpt - marginLeftPt - marginRightPt);

      const makeRowParagraph = (r: RowLine, beforePt: number): Paragraph => {
        if (r.spans.length === 1) {
          const sp = r.spans[0];
          const spCenter = sp.xPt + sp.wPt / 2;
          const isCentered =
            Math.abs(spCenter - pageWpt / 2) <= 18 &&
            sp.wPt < contentWidthPt * 0.85 &&
            sp.xPt > marginLeftPt + 12;
          const isRight =
            !isCentered &&
            Math.abs(sp.xPt + sp.wPt - (pageWpt - marginRightPt)) <= 14 &&
            sp.xPt > marginLeftPt + contentWidthPt * 0.45;

          return new Paragraph({
            alignment: isCentered
              ? AlignmentType.CENTER
              : isRight
                ? AlignmentType.RIGHT
                : AlignmentType.LEFT,
            indent:
              isCentered || isRight
                ? undefined
                : {
                    left: Math.max(
                      0,
                      Math.round((sp.xPt - marginLeftPt) * DXA_PER_POINT),
                    ),
                  },
            spacing: {
              before: Math.round(beforePt * DXA_PER_POINT),
              after: 0,
              line: Math.max(200, Math.round(r.fontPt * 23)),
            },
            children: buildTextRunsFromSegs(sp.runs),
          });
        }

        const first = r.spans[0];
        const leftIndentPt = Math.max(0, first.xPt - marginLeftPt);
        const tabStops = r.spans.slice(1).map((sp) => ({
          type: TabStopType.LEFT,
          position: Math.max(240, Math.round((sp.xPt - marginLeftPt) * DXA_PER_POINT)),
        }));
        const children: TextRun[] = [];
        r.spans.forEach((sp, idx) => {
          if (idx > 0) children.push(new TextRun({ text: '\t' }));
          children.push(...buildTextRunsFromSegs(sp.runs));
        });

        return new Paragraph({
          indent:
            leftIndentPt > 2
              ? { left: Math.round(leftIndentPt * DXA_PER_POINT) }
              : undefined,
          tabStops,
          spacing: {
            before: Math.round(beforePt * DXA_PER_POINT),
            after: 0,
            line: Math.max(200, Math.round(r.fontPt * 23)),
          },
          children,
        });
      };

      // Pair any side-by-side graphic + text rows sharing the same vertical band
      const usedRowSet = new Set<RowLine>();
      type SideBand = {
        kind: 'sideBand';
        yTopPt: number;
        bottomPt: number;
        graphic: CroppedGraphic;
        sideRows: RowLine[];
      };

      const sideBands: SideBand[] = [];
      const standaloneGraphics: CroppedGraphic[] = [];

      for (const g of graphics) {
        const gTop = g.yTopPt;
        const gBot = g.yTopPt + g.hPt;
        const gRight = g.xPt + g.wPt;
        const matchingRows = rows.filter((r) => {
          if (usedRowSet.has(r)) return false;
          const overlapY = Math.min(gBot, r.bottomPt) - Math.max(gTop, r.yTopPt);
          if (overlapY <= 4) return false;
          const rLeft = r.spans[0].xPt;
          const rRight = Math.max(...r.spans.map((s) => s.xPt + s.wPt));
          const disjointX = rLeft >= gRight - 2 || g.xPt >= rRight - 2;
          return disjointX;
        });

        if (matchingRows.length > 0 && g.wPt < contentWidthPt * 0.55) {
          matchingRows.forEach((r) => usedRowSet.add(r));
          sideBands.push({
            kind: 'sideBand',
            yTopPt: Math.min(gTop, ...matchingRows.map((r) => r.yTopPt)),
            bottomPt: Math.max(gBot, ...matchingRows.map((r) => r.bottomPt)),
            graphic: g,
            sideRows: matchingRows.sort((a, b) => a.yTopPt - b.yTopPt),
          });
        } else {
          standaloneGraphics.push(g);
        }
      }

      type FlowItem =
        | { kind: 'row'; yTopPt: number; bottomPt: number; row: RowLine }
        | { kind: 'table'; yTopPt: number; bottomPt: number; table: DetectedTable }
        | { kind: 'graphic'; yTopPt: number; bottomPt: number; graphic: CroppedGraphic }
        | SideBand;

      const flowItems: FlowItem[] = [
        ...rows
          .filter((r) => !usedRowSet.has(r))
          .map((row) => ({
            kind: 'row' as const,
            yTopPt: row.yTopPt,
            bottomPt: row.bottomPt,
            row,
          })),
        ...tables.map((table) => ({
          kind: 'table' as const,
          yTopPt: table.y0Pt,
          bottomPt: table.y1Pt,
          table,
        })),
        ...standaloneGraphics.map((graphic) => ({
          kind: 'graphic' as const,
          yTopPt: graphic.yTopPt,
          bottomPt: graphic.yTopPt + graphic.hPt,
          graphic,
        })),
        ...sideBands,
      ].sort((a, b) => a.yTopPt - b.yTopPt);

      const docChildren: (Paragraph | Table)[] = [];
      const extractedTextLines: string[] = [];
      let cursorYPt = marginTopPt;

      const lastBottom = flowItems.length
        ? Math.max(...flowItems.map((it) => it.bottomPt))
        : marginTopPt;
      const printableH = pageHpt - marginTopPt - marginBottomPt;
      const gapScale =
        lastBottom - marginTopPt > printableH * 0.96
          ? Math.max(0.45, (printableH * 0.92) / Math.max(1, lastBottom - marginTopPt))
          : 1;

      const noCellBorder = { style: BorderStyle.NONE, size: 0, color: 'auto' };
      const borderlessBox = {
        top: noCellBorder,
        bottom: noCellBorder,
        left: noCellBorder,
        right: noCellBorder,
      };

      for (const item of flowItems) {
        const rawGapPt = Math.max(0, item.yTopPt - cursorYPt);
        const beforePt = Math.min(72, rawGapPt * gapScale);

        if (item.kind === 'sideBand') {
          if (beforePt >= 4) {
            docChildren.push(
              new Paragraph({
                spacing: {
                  before: Math.round((beforePt - 2) * DXA_PER_POINT),
                  after: 0,
                  line: 20,
                },
                children: [],
              }),
            );
          }

          const g = item.graphic;
          const avgTextX =
            item.sideRows.reduce((s, r) => s + r.spans[0].xPt, 0) /
            item.sideRows.length;
          const graphicIsLeft = g.xPt + g.wPt / 2 < avgTextX;

          const graphicWidthDxa = Math.max(600, Math.round((g.wPt + 12) * DXA_PER_POINT));
          const textWidthDxa = Math.max(
            1200,
            Math.round(contentWidthPt * DXA_PER_POINT) - graphicWidthDxa,
          );

          const gParagraph = new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [
              new ImageRun({
                type: 'png',
                data: dataUrlToUint8Array(g.dataUrl),
                transformation: {
                  width: Math.max(16, Math.round(g.wPt * PX_PER_POINT)),
                  height: Math.max(16, Math.round(g.hPt * PX_PER_POINT)),
                },
              }),
            ],
          });

          const textParas = item.sideRows.map((sr, idx) => {
            extractedTextLines.push(sr.spans.map((s) => s.text).join('  '));
            const gapRow =
              idx === 0 ? 0 : Math.max(0, sr.yTopPt - item.sideRows[idx - 1].bottomPt);
            return new Paragraph({
              alignment: AlignmentType.LEFT,
              spacing: {
                before: Math.round(gapRow * DXA_PER_POINT),
                after: 20,
                line: Math.max(200, Math.round(sr.fontPt * 23)),
              },
              children: buildTextRunsFromSegs(sr.spans.flatMap((s) => s.runs)),
            });
          });

          const gCell = new TableCell({
            width: { size: graphicWidthDxa, type: WidthType.DXA },
            verticalAlign: VerticalAlignTable.CENTER,
            borders: borderlessBox,
            children: [gParagraph],
          });
          const tCell = new TableCell({
            width: { size: textWidthDxa, type: WidthType.DXA },
            verticalAlign: VerticalAlignTable.CENTER,
            borders: borderlessBox,
            children: textParas,
          });

          docChildren.push(
            new Table({
              width: { size: graphicWidthDxa + textWidthDxa, type: WidthType.DXA },
              columnWidths: graphicIsLeft
                ? [graphicWidthDxa, textWidthDxa]
                : [textWidthDxa, graphicWidthDxa],
              alignment: AlignmentType.CENTER,
              rows: [
                new TableRow({
                  children: graphicIsLeft ? [gCell, tCell] : [tCell, gCell],
                }),
              ],
            }),
          );
          cursorYPt = Math.max(cursorYPt, item.bottomPt);
          continue;
        }

        if (item.kind === 'graphic') {
          const g = item.graphic;
          const gCenter = g.xPt + g.wPt / 2;
          const isCentered = Math.abs(gCenter - pageWpt / 2) <= 28;
          docChildren.push(
            new Paragraph({
              alignment: isCentered ? AlignmentType.CENTER : AlignmentType.LEFT,
              indent: isCentered
                ? undefined
                : { left: Math.max(0, Math.round((g.xPt - marginLeftPt) * DXA_PER_POINT)) },
              spacing: { before: Math.round(beforePt * DXA_PER_POINT), after: 40 },
              children: [
                new ImageRun({
                  type: 'png',
                  data: dataUrlToUint8Array(g.dataUrl),
                  transformation: {
                    width: Math.max(16, Math.round(g.wPt * PX_PER_POINT)),
                    height: Math.max(16, Math.round(g.hPt * PX_PER_POINT)),
                  },
                }),
              ],
            }),
          );
          cursorYPt = Math.max(cursorYPt, item.bottomPt);
          continue;
        }

        if (item.kind === 'table') {
          if (beforePt >= 4) {
            docChildren.push(
              new Paragraph({
                spacing: {
                  before: Math.round((beforePt - 2) * DXA_PER_POINT),
                  after: 0,
                  line: 20,
                },
                children: [],
              }),
            );
          }
          docChildren.push(item.table.table);
          if (item.table.plainTextSummary) {
            extractedTextLines.push(item.table.plainTextSummary);
          }
          cursorYPt = Math.max(cursorYPt, item.bottomPt);
          continue;
        }

        const r = item.row;
        docChildren.push(makeRowParagraph(r, beforePt));
        extractedTextLines.push(r.spans.map((s) => s.text).join('    '));
        cursorYPt = Math.max(cursorYPt, item.bottomPt);
      }

      previewPages.push({
        pageNumber: pageNum,
        previewDataUrl: pagePreviewDataUrl,
        widthPx: canvas.width,
        heightPx: canvas.height,
        editableCount: rows.length + tables.length,
        tableCount: tables.length,
        ocrApplied,
        extractedTextPreview: extractedTextLines.join('\n'),
        isScannedFallback: false,
      });

      sections.push({
        properties: {
          page: {
            size: {
              width: Math.round(pageWpt * DXA_PER_POINT),
              height: Math.round(pageHpt * DXA_PER_POINT),
            },
            margin: {
              top: Math.round(marginTopPt * DXA_PER_POINT),
              right: Math.round(marginRightPt * DXA_PER_POINT),
              bottom: Math.round(marginBottomPt * DXA_PER_POINT),
              left: Math.round(marginLeftPt * DXA_PER_POINT),
            },
          },
        },
        children: docChildren,
      });
    }

    onProgress?.('Packaging editable Word (.docx) document...');
    const doc = new Document({
      sections:
        sections.length > 0
          ? sections
          : [
              {
                properties: {
                  page: {
                    size: { width: 11906, height: 16838 },
                    margin: { top: 1440, right: 1440, bottom: 1440, left: 1440 },
                  },
                },
                children: [new Paragraph({ children: [new TextRun('Empty PDF document.')] })],
              },
            ],
    });

    const blob = await Packer.toBlob(doc);
    return {
      blob,
      filename: `${stripExtension(file.name)}.docx`,
      fileSizeBytes: blob.size,
      outputExt: 'DOCX',
      pages: previewPages,
    };
  } finally {
    if (ocrWorker) {
      await (ocrWorker as TesseractWorker).terminate().catch(() => {});
    }
  }
}
