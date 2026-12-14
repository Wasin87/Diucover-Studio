import {
  AlignmentType,
  BorderStyle,
  Document,
  HeightRule,
  HorizontalPositionRelativeFrom,
  ImageRun,
  OverlapType,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableAnchorType,
  TableCell,
  TableRow,
  TextRun,
  TextWrappingType,
  VerticalAlignTable,
  VerticalPositionRelativeFrom,
  WidthType,
} from 'docx';
import { ShapeRun } from 'docx/shapes';
import { jsPDF } from 'jspdf';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { convertPdfToDocxStructured } from './pdfToDocxEngine';
import { convertPdfToPptx } from './pdfToPptxEngine';
import {
  extractPptxSceneSlides,
  extractPptxSlidesWithMeta,
  type PptxEditableParagraph,
} from './pptxRenderer';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const EMUS_PER_PIXEL = 9525;

function stripExtension(filename: string): string {
  return filename.replace(/\.[^.]+$/, '') || 'document';
}

export interface ConvertedPreviewPage {
  pageNumber: number;
  previewDataUrl: string;
  wordPreviewDataUrl?: string;
  widthPx: number;
  heightPx: number;
  editableCount?: number;
  tableCount?: number;
  ocrApplied?: boolean;
  extractedTextPreview?: string;
  isScannedFallback?: boolean;
}

export interface ConvertedDocumentResult {
  blob: Blob;
  filename: string;
  fileSizeBytes: number;
  outputExt: 'DOCX' | 'PDF' | 'PPTX';
  pages: ConvertedPreviewPage[];
}

export async function downloadConvertedFile(blob: Blob, filename: string): Promise<void> {
  await triggerFileDownload(blob, filename);
}

async function triggerFileDownload(blob: Blob, filename: string): Promise<void> {
  const file = new File([blob], filename, { type: blob.type });
  const nav = navigator as Navigator & {
    canShare?: (data: { files: File[] }) => boolean;
    share?: (data: { files: File[]; title: string }) => Promise<void>;
  };

  if (
    /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) &&
    nav.canShare &&
    nav.canShare({ files: [file] }) &&
    nav.share
  ) {
    try {
      await nav.share({ files: [file], title: filename });
      return;
    } catch {
      // Fallback to anchor download
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, 150);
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

export async function convertPdfToDocx(
  file: File,
  onProgress?: (message: string) => void,
): Promise<ConvertedDocumentResult> {
  return convertPdfToDocxStructured(file, onProgress);
}

export async function convertPdfToPptxConverter(
  file: File,
  onProgress?: (message: string) => void,
): Promise<ConvertedDocumentResult> {
  return convertPdfToPptx(file, onProgress);
}

export async function convertPptxToPdf(
  file: File,
  onProgress?: (message: string) => void,
): Promise<ConvertedDocumentResult> {
  onProgress?.('Rendering PowerPoint slides...');
  const { widthPx, heightPx, pages } = await extractPptxSlidesWithMeta(file);
  if (!pages.length) {
    throw new Error('No slides found in this .pptx file.');
  }

  onProgress?.(`Building PDF (${pages.length} slides)...`);
  const wMm = 297;
  const hMm = Math.round(((wMm * heightPx) / widthPx) * 100) / 100;
  const pdf = new jsPDF({
    unit: 'mm',
    format: [wMm, hMm],
    orientation: wMm >= hMm ? 'landscape' : 'portrait',
    compress: true,
  });

  for (let i = 0; i < pages.length; i++) {
    if (i > 0) pdf.addPage([wMm, hMm], wMm >= hMm ? 'landscape' : 'portrait');
    pdf.addImage(pages[i].originalDataUrl, 'JPEG', 0, 0, wMm, hMm, undefined, 'FAST');
  }

  const blob = pdf.output('blob');
  return {
    blob,
    filename: `${stripExtension(file.name)}.pdf`,
    fileSizeBytes: blob.size,
    outputExt: 'PDF',
    pages: pages.map((p, idx) => ({
      pageNumber: idx + 1,
      previewDataUrl: p.originalDataUrl,
      widthPx,
      heightPx,
    })),
  };
}

function buildWordParagraphsFromPptx(paragraphs: PptxEditableParagraph[]): Paragraph[] {
  return paragraphs.map(
    (p) =>
      new Paragraph({
        alignment:
          p.align === 'center'
            ? AlignmentType.CENTER
            : p.align === 'right'
              ? AlignmentType.RIGHT
              : p.align === 'justify'
                ? AlignmentType.JUSTIFIED
                : AlignmentType.LEFT,
        bullet: p.hasBullet ? { level: 0 } : undefined,
        spacing: { before: 0, after: 40, line: 260 },
        children: p.runs.map((r) =>
          r.text === '\n'
            ? new TextRun({ text: '', break: 1 })
            : new TextRun({
                text: r.text,
                bold: r.bold,
                italics: r.italic,
                size: Math.max(14, Math.round(r.fontSizePt * 2)),
                color: r.colorHex,
                font: r.fontFamily,
              }),
        ),
      }),
  );
}

export async function convertPptxToDocx(
  file: File,
  onProgress?: (message: string) => void,
): Promise<ConvertedDocumentResult> {
  onProgress?.('Preserving slides, graphics & editable elements...');
  const [scene, visualRender] = await Promise.all([
    extractPptxSceneSlides(file),
    extractPptxSlidesWithMeta(file),
  ]);
  if (!scene.slides.length) {
    throw new Error('No slides found in this .pptx file.');
  }

  const pageWidthDxa = Math.round(scene.slideCxEmu / 635);
  const pageHeightDxa = Math.round(scene.slideCyEmu / 635);
  const pageWidthPx = Math.round(scene.slideCxEmu / EMUS_PER_PIXEL);
  const pageHeightPx = Math.round(scene.slideCyEmu / EMUS_PER_PIXEL);

  const tblBorderDef = { style: BorderStyle.SINGLE, size: 4, color: '9CA3AF' };
  const tblBorders = {
    top: tblBorderDef,
    bottom: tblBorderDef,
    left: tblBorderDef,
    right: tblBorderDef,
  };

  const sections = scene.slides.map((slide, idx) => {
    onProgress?.(`Building editable slide ${idx + 1} of ${scene.slides.length}...`);

    const bgRun = new ImageRun({
      type: 'jpg',
      data: dataUrlToUint8Array(slide.backgroundDataUrl),
      transformation: {
        width: pageWidthPx,
        height: pageHeightPx,
      },
      floating: {
        behindDocument: true,
        allowOverlap: true,
        lockAnchor: true,
        horizontalPosition: {
          relative: HorizontalPositionRelativeFrom.PAGE,
          offset: 0,
        },
        verticalPosition: {
          relative: VerticalPositionRelativeFrom.PAGE,
          offset: 0,
        },
        wrap: { type: TextWrappingType.NONE },
      },
    });

    const shapeRuns: ShapeRun[] = slide.shapes.map((shape) => {
      const shapeType =
        shape.prst === 'ellipse'
          ? 'ellipse'
          : shape.prst === 'roundRect'
            ? 'roundedRectangle'
            : 'rectangle';

      return new ShapeRun({
        type: shapeType,
        fill: shape.fillHex || 'none',
        line: shape.strokeHex
          ? { color: shape.strokeHex, width: Math.max(0.5, shape.strokePt) }
          : 'none',
        transformation: {
          width: Math.max(16, Math.round(shape.wEmu / EMUS_PER_PIXEL)),
          height: Math.max(16, Math.round(shape.hEmu / EMUS_PER_PIXEL)),
          ...(shape.rotationDeg ? { rotation: shape.rotationDeg } : {}),
        },
        floating: {
          allowOverlap: true,
          horizontalPosition: {
            relative: HorizontalPositionRelativeFrom.PAGE,
            offset: shape.xEmu,
          },
          verticalPosition: {
            relative: VerticalPositionRelativeFrom.PAGE,
            offset: shape.yEmu,
          },
          wrap: { type: TextWrappingType.NONE },
        },
        textOptions: {
          verticalAlignment: shape.anchor,
          wrap: true,
          margins: shape.marginsPt,
        },
        children: buildWordParagraphsFromPptx(shape.paragraphs),
      });
    });

    const nativeTables: Table[] = slide.tables.map((tbl) => {
      const colWidthsDxa = tbl.colWidthsEmu.map((w) => Math.max(240, Math.round(w / 635)));
      const totalWidthDxa = colWidthsDxa.reduce((a, b) => a + b, 0);

      return new Table({
        width: { size: totalWidthDxa, type: WidthType.DXA },
        columnWidths: colWidthsDxa,
        float: {
          horizontalAnchor: TableAnchorType.PAGE,
          verticalAnchor: TableAnchorType.PAGE,
          absoluteHorizontalPosition: Math.round(tbl.xEmu / 635),
          absoluteVerticalPosition: Math.round(tbl.yEmu / 635),
          overlap: OverlapType.OVERLAP,
        },
        rows: tbl.rows.map((row) =>
          new TableRow({
            height: {
              value: Math.max(240, Math.round(row.heightEmu / 635)),
              rule: HeightRule.ATLEAST,
            },
            children: row.cells.map((cell) => {
              const spanW = colWidthsDxa
                .slice(cell.colIdx, cell.colIdx + cell.colSpan)
                .reduce((a, b) => a + b, 0);
              return new TableCell({
                width: { size: spanW || colWidthsDxa[cell.colIdx] || 1200, type: WidthType.DXA },
                columnSpan: cell.colSpan > 1 ? cell.colSpan : undefined,
                rowSpan: cell.rowSpan > 1 ? cell.rowSpan : undefined,
                verticalAlign: VerticalAlignTable.CENTER,
                margins: { top: 45, bottom: 45, left: 85, right: 85 },
                borders: tblBorders,
                shading: cell.fillHex
                  ? { type: ShadingType.CLEAR, fill: cell.fillHex, color: 'auto' }
                  : { type: ShadingType.CLEAR, fill: 'FFFFFF', color: 'auto' },
                children:
                  cell.paragraphs.length > 0
                    ? buildWordParagraphsFromPptx(cell.paragraphs)
                    : [new Paragraph({ children: [] })],
              });
            }),
          }),
        ),
      });
    });

    const children: (Paragraph | Table)[] = [
      new Paragraph({
        spacing: { before: 0, after: 0, line: 20 },
        children: [bgRun, ...shapeRuns],
      }),
      ...nativeTables,
    ];

    return {
      properties: {
        page: {
          size: { width: pageWidthDxa, height: pageHeightDxa },
          margin: { top: 0, right: 0, bottom: 0, left: 0 },
        },
      },
      children,
    };
  });

  onProgress?.('Packaging editable Word (.docx) presentation...');
  const doc = new Document({ sections });
  const blob = await Packer.toBlob(doc);
  return {
    blob,
    filename: `${stripExtension(file.name)}.docx`,
    fileSizeBytes: blob.size,
    outputExt: 'DOCX',
    pages: scene.slides.map((slide, idx) => ({
      pageNumber: idx + 1,
      previewDataUrl: visualRender.pages[idx]?.originalDataUrl || slide.backgroundDataUrl,
      widthPx: visualRender.widthPx || pageWidthPx,
      heightPx: visualRender.heightPx || pageHeightPx,
      editableCount: slide.shapes.length + slide.tables.length,
    })),
  };
}
