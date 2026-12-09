import {
  AlignmentType,
  BorderStyle,
  Document,
  HeightRule,
  ImageRun,
  LevelFormat,
  Packer,
  PageBreak,
  Paragraph,
  ShadingType,
  TabStopType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  UnderlineType,
  WidthType,
} from 'docx';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import diuLogo from '../assets/diu-logo.png';
import {
  CRITERIA,
  TOTAL_MARKS,
  formatSubmissionDate,
  getAllStudents,
  resolveCoverTitle,
} from '../components/CoverPage';
import {
  DEFAULT_EXTRA_TEXT_STYLE,
  type ExtraTextStyle,
  type GeneratedCover,
} from './coverStore';

const buildFilenameBase = (data: GeneratedCover) =>
  `${data.type}-${(data.studentName || 'student').replace(/\s+/g, '_')}`;

async function triggerDownload(blob: Blob, filename: string) {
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
      // Fallback to direct anchor download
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
  }, 100);
}

async function renderPageToCanvas(el: HTMLElement): Promise<HTMLCanvasElement> {
  const container = document.createElement('div');
  container.style.position = 'fixed';
  container.style.left = '-10000px';
  container.style.top = '0';
  container.style.width = '794px';
  container.style.minHeight = '1123px';
  container.style.background = '#ffffff';
  container.style.zIndex = '-1';
  container.style.pointerEvents = 'none';

  const clone = el.cloneNode(true) as HTMLElement;
  clone.style.transform = 'none';
  clone.style.margin = '0';
  clone.style.width = '794px';
  clone.style.minHeight = '1123px';
  clone.style.maxWidth = 'none';
  clone.style.boxSizing = 'border-box';
  clone.style.boxShadow = 'none';
  clone.querySelectorAll('table').forEach((table) => {
    table.style.tableLayout = 'fixed';
    table.style.width = '100%';
    table.style.wordBreak = 'break-word';
  });

  container.appendChild(clone);
  document.body.appendChild(container);

  const imgs = Array.from(clone.querySelectorAll('img'));
  await Promise.all(
    imgs.map(
      (img) =>
        new Promise<void>((resolve) => {
          if (img.complete && img.naturalWidth > 0) {
            resolve();
            return;
          }
          img.onload = () => resolve();
          img.onerror = () => resolve();
        }),
    ),
  );

  try {
    const height = Math.max(1123, clone.scrollHeight);
    return await html2canvas(clone, {
      scale: 2,
      useCORS: true,
      backgroundColor: '#ffffff',
      logging: false,
      width: 794,
      height,
      windowWidth: 1280,
      windowHeight: Math.max(1123, height),
      onclone: (clonedDoc) => {
        clonedDoc.documentElement.style.backgroundColor = '#ffffff';
        clonedDoc.body.style.backgroundColor = '#ffffff';
        clonedDoc.body.style.color = '#000000';
      },
    });
  } finally {
    document.body.removeChild(container);
  }
}

async function renderPageToJpegDataUrl(el: HTMLElement): Promise<string> {
  const canvas = await renderPageToCanvas(el);
  return canvas.toDataURL('image/jpeg', 0.95);
}

function getImageDimensions(src: string): Promise<{ w: number; h: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ w: img.naturalWidth, h: img.naturalHeight });
    img.onerror = reject;
    img.src = src;
  });
}

function detectJsPdfImageFormat(dataUrl: string): 'PNG' | 'JPEG' {
  return dataUrl.startsWith('data:image/png') ? 'PNG' : 'JPEG';
}

export async function exportAsImage(data: GeneratedCover, format: 'png' | 'jpg') {
  const coverEl = document.getElementById('cover-page');
  if (!coverEl) throw new Error('Cover page not found');
  const canvas = await renderPageToCanvas(coverEl);
  const mime = format === 'png' ? 'image/png' : 'image/jpeg';
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Image encoding failed'))),
      mime,
      0.95,
    );
  });
  await triggerDownload(blob, `${buildFilenameBase(data)}.${format}`);
}

export async function exportAsPdf(data: GeneratedCover) {
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();

  const coverEl = document.getElementById('cover-page');
  if (!coverEl) throw new Error('Cover page not found');
  const coverDataUrl = await renderPageToJpegDataUrl(coverEl);
  pdf.addImage(coverDataUrl, 'JPEG', 0, 0, pageWidth, pageHeight, undefined, 'FAST');

  // Render full-page attached images directly at full A4 resolution
  for (const img of data.images) {
    pdf.addPage();
    pdf.setFillColor(255, 255, 255);
    pdf.rect(0, 0, pageWidth, pageHeight, 'F');

    const { w, h } = await getImageDimensions(img.dataUrl);
    const scale = Math.min(pageWidth / w, pageHeight / h);
    const drawW = w * scale;
    const drawH = h * scale;
    const x = (pageWidth - drawW) / 2;
    const y = (pageHeight - drawH) / 2;

    pdf.addImage(
      img.dataUrl,
      detectJsPdfImageFormat(img.dataUrl),
      x,
      y,
      drawW,
      drawH,
      undefined,
      'FAST',
    );
  }

  // Render extra text pages after image pages
  const textPages = Array.from(document.querySelectorAll<HTMLElement>('.text-doc-page'));
  for (const textEl of textPages) {
    const textDataUrl = await renderPageToJpegDataUrl(textEl);
    pdf.addPage();
    pdf.addImage(textDataUrl, 'JPEG', 0, 0, pageWidth, pageHeight, undefined, 'FAST');
  }

  const blob = pdf.output('blob');
  await triggerDownload(blob, `${buildFilenameBase(data)}.pdf`);
}

let cachedLogoDataUrl: string | null = null;
async function getLogoDataUrl(): Promise<string> {
  if (cachedLogoDataUrl) return cachedLogoDataUrl;
  const response = await fetch(diuLogo);
  const blob = await response.blob();
  cachedLogoDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
  return cachedLogoDataUrl;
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

function detectImageType(dataUrl: string): 'png' | 'gif' | 'bmp' | 'jpg' {
  if (dataUrl.startsWith('data:image/png')) return 'png';
  if (dataUrl.startsWith('data:image/gif')) return 'gif';
  if (dataUrl.startsWith('data:image/bmp')) return 'bmp';
  return 'jpg';
}

function cssColorToHex(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined;
  const val = raw.trim().toLowerCase();
  if (!val || val === 'transparent' || val === 'inherit' || val === 'initial') {
    return undefined;
  }
  const hexMatch = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(val);
  if (hexMatch) {
    const h = hexMatch[1];
    if (h.length === 3) {
      return `${h[0]}${h[0]}${h[1]}${h[1]}${h[2]}${h[2]}`.toUpperCase();
    }
    return h.toUpperCase();
  }
  const rgbMatch = /^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)$/i.exec(val);
  if (rgbMatch) {
    const alpha = rgbMatch[4] !== undefined ? Number(rgbMatch[4]) : 1;
    if (alpha === 0) return undefined;
    const toHex = (n: string) =>
      Math.max(0, Math.min(255, Number(n)))
        .toString(16)
        .padStart(2, '0')
        .toUpperCase();
    return `${toHex(rgbMatch[1])}${toHex(rgbMatch[2])}${toHex(rgbMatch[3])}`;
  }
  const named: Record<string, string> = {
    black: '000000',
    white: 'FFFFFF',
    red: 'B91C1C',
    blue: '1D4ED8',
    green: '166534',
    yellow: 'FEF08A',
  };
  return named[val];
}

function primaryFontName(cssFamily: string | undefined): string {
  if (!cssFamily) return 'Times New Roman';
  const first = cssFamily.split(',')[0]?.trim().replace(/^['"]|['"]$/g, '');
  return first || 'Times New Roman';
}

function cssFontSizeToHalfPoints(raw: string | undefined, fallbackPt: number): number {
  if (!raw) return Math.round(fallbackPt * 2);
  const val = raw.trim().toLowerCase();
  const ptMatch = /^([\d.]+)\s*pt$/.exec(val);
  if (ptMatch) return Math.max(12, Math.round(Number(ptMatch[1]) * 2));
  const pxMatch = /^([\d.]+)\s*px$/.exec(val);
  if (pxMatch) return Math.max(12, Math.round(((Number(pxMatch[1]) * 72) / 96) * 2));
  return Math.round(fallbackPt * 2);
}

function cssLengthToPx(raw: string | undefined): number {
  if (!raw) return 0;
  const val = raw.trim().toLowerCase();
  const pxMatch = /^(-?[\d.]+)\s*px$/.exec(val);
  if (pxMatch) return Number(pxMatch[1]);
  const ptMatch = /^(-?[\d.]+)\s*pt$/.exec(val);
  if (ptMatch) return (Number(ptMatch[1]) * 96) / 72;
  const emMatch = /^(-?[\d.]+)\s*(?:em|rem)$/.exec(val);
  if (emMatch) return Number(emMatch[1]) * 16;
  return 0;
}

interface InlineRunStyle {
  bold?: boolean;
  italics?: boolean;
  underline?: boolean;
  strike?: boolean;
  font?: string;
  sizeHalfPt: number;
  colorHex?: string;
  bgHex?: string;
  charSpacingTwips: number;
  subScript?: boolean;
  superScript?: boolean;
}

function mapListRef(listEl: HTMLElement): string {
  if (listEl.tagName.toUpperCase() === 'UL') return 'rich-bullet';
  const lst = (listEl.style.listStyleType || '').trim().toLowerCase();
  const typeAttr = (listEl.getAttribute('type') || '').trim();
  if (lst === 'upper-roman' || typeAttr === 'I') return 'rich-upper-roman';
  if (lst === 'lower-roman' || typeAttr === 'i') return 'rich-lower-roman';
  if (lst === 'upper-alpha' || lst === 'upper-latin' || typeAttr === 'A') return 'rich-upper-alpha';
  if (lst === 'lower-alpha' || lst === 'lower-latin' || typeAttr === 'a') return 'rich-lower-alpha';
  return 'rich-decimal';
}

function mapAlignment(raw: string | undefined): (typeof AlignmentType)[keyof typeof AlignmentType] {
  const val = (raw || '').trim().toLowerCase();
  if (val === 'center') return AlignmentType.CENTER;
  if (val === 'right' || val === 'end') return AlignmentType.RIGHT;
  if (val === 'justify') return AlignmentType.JUSTIFIED;
  return AlignmentType.LEFT;
}

function collectInlineRuns(
  node: Node,
  inherited: InlineRunStyle,
  out: TextRun[],
) {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.textContent ?? '';
    if (!text) return;
    out.push(
      new TextRun({
        text,
        bold: inherited.bold,
        italics: inherited.italics,
        underline: inherited.underline ? { type: UnderlineType.SINGLE } : undefined,
        strike: inherited.strike,
        font: inherited.font,
        size: inherited.sizeHalfPt,
        color: inherited.colorHex,
        shading: inherited.bgHex
          ? { type: ShadingType.CLEAR, color: 'auto', fill: inherited.bgHex }
          : undefined,
        characterSpacing: inherited.charSpacingTwips || undefined,
        subScript: inherited.subScript,
        superScript: inherited.superScript,
      }),
    );
    return;
  }

  if (node.nodeType !== Node.ELEMENT_NODE) return;
  const el = node as HTMLElement;
  const tag = el.tagName.toUpperCase();

  if (tag === 'BR') {
    out.push(new TextRun({ text: '', break: 1 }));
    return;
  }

  const next: InlineRunStyle = { ...inherited };
  if (tag === 'B' || tag === 'STRONG' || tag === 'H1' || tag === 'H2' || tag === 'H3') {
    next.bold = true;
  }
  if (tag === 'I' || tag === 'EM') next.italics = true;
  if (tag === 'U') next.underline = true;
  if (tag === 'S' || tag === 'STRIKE' || tag === 'DEL') next.strike = true;
  if (tag === 'SUB') next.subScript = true;
  if (tag === 'SUP') next.superScript = true;

  if (tag === 'H1') next.sizeHalfPt = Math.round(inherited.sizeHalfPt * 1.5);
  if (tag === 'H2') next.sizeHalfPt = Math.round(inherited.sizeHalfPt * 1.3);
  if (tag === 'H3') next.sizeHalfPt = Math.round(inherited.sizeHalfPt * 1.15);

  if (tag === 'FONT') {
    const face = el.getAttribute('face');
    if (face) next.font = primaryFontName(face);
    const col = cssColorToHex(el.getAttribute('color'));
    if (col) next.colorHex = col;
  }

  const st = el.style;
  if (st.fontWeight) {
    if (st.fontWeight === 'bold' || Number(st.fontWeight) >= 600) next.bold = true;
    else if (st.fontWeight === 'normal') next.bold = false;
  }
  if (st.fontStyle === 'italic') next.italics = true;
  else if (st.fontStyle === 'normal') next.italics = false;

  const deco = `${st.textDecoration || ''} ${st.textDecorationLine || ''}`.toLowerCase();
  if (deco.includes('underline')) next.underline = true;
  if (deco.includes('line-through')) next.strike = true;

  if (st.fontFamily) next.font = primaryFontName(st.fontFamily);
  if (st.fontSize) next.sizeHalfPt = cssFontSizeToHalfPoints(st.fontSize, inherited.sizeHalfPt / 2);

  const fgHex = cssColorToHex(st.color);
  if (fgHex) next.colorHex = fgHex;
  const bgHex = cssColorToHex(st.backgroundColor);
  if (bgHex && bgHex !== 'FFFFFF') next.bgHex = bgHex;

  if (st.letterSpacing) {
    const lsPx = cssLengthToPx(st.letterSpacing);
    next.charSpacingTwips = Math.round(((lsPx * 72) / 96) * 20);
  }

  for (const child of Array.from(el.childNodes)) {
    collectInlineRuns(child, next, out);
  }
}

function buildNumberingConfigs() {
  const mkLevels = (
    format: (typeof LevelFormat)[keyof typeof LevelFormat],
    textFn: (lvl: number) => string,
  ) =>
    [0, 1, 2, 3].map((level) => ({
      level,
      format,
      text: textFn(level),
      alignment: AlignmentType.LEFT,
      style: {
        paragraph: {
          indent: { left: 720 * (level + 1), hanging: 360 },
        },
      },
    }));

  return [
    { reference: 'rich-bullet', levels: mkLevels(LevelFormat.BULLET, () => '\u2022') },
    { reference: 'rich-decimal', levels: mkLevels(LevelFormat.DECIMAL, (l) => `%${l + 1}.`) },
    {
      reference: 'rich-upper-roman',
      levels: mkLevels(LevelFormat.UPPER_ROMAN, (l) => `%${l + 1}.`),
    },
    {
      reference: 'rich-lower-roman',
      levels: mkLevels(LevelFormat.LOWER_ROMAN, (l) => `%${l + 1}.`),
    },
    {
      reference: 'rich-upper-alpha',
      levels: mkLevels(LevelFormat.UPPER_LETTER, (l) => `%${l + 1}.`),
    },
    {
      reference: 'rich-lower-alpha',
      levels: mkLevels(LevelFormat.LOWER_LETTER, (l) => `%${l + 1}.`),
    },
  ];
}

function convertHtmlPageToParagraphs(
  pageHtml: string,
  docStyle: ExtraTextStyle,
  listGroupInstances: Map<string, number>,
  nextInstance: () => number,
): Paragraph[] {
  const parser = new DOMParser();
  const parsed = parser.parseFromString(`<div>${pageHtml}</div>`, 'text/html');
  const root = parsed.body.firstElementChild;
  if (!root) return [];

  const baseInline: InlineRunStyle = {
    font: primaryFontName(docStyle.fontFamily),
    sizeHalfPt: Math.round(docStyle.fontSizePt * 2),
    charSpacingTwips: Math.round(((docStyle.letterSpacingPx * 72) / 96) * 20),
    colorHex: '0F172B',
  };
  const defaultAfterTwips = Math.round(((docStyle.paragraphGapPx * 72) / 96) * 20);
  const defaultLineTwips = Math.round(docStyle.lineHeight * 240);

  const paragraphs: Paragraph[] = [];

  const processBlock = (
    el: HTMLElement,
    inheritedStyle: InlineRunStyle,
    listCtx?: { reference: string; level: number; instance: number },
  ) => {
    const tag = el.tagName.toUpperCase();

    if (tag === 'UL' || tag === 'OL') {
      const ref = mapListRef(el);
      const groupKey = el.getAttribute('data-list-group');
      let inst: number;
      if (groupKey && listGroupInstances.has(groupKey)) {
        inst = listGroupInstances.get(groupKey)!;
      } else {
        inst = nextInstance();
        if (groupKey) listGroupInstances.set(groupKey, inst);
      }
      const lvl = listCtx ? Math.min(3, listCtx.level + 1) : 0;

      for (const child of Array.from(el.children)) {
        const childEl = child as HTMLElement;
        if (childEl.tagName.toUpperCase() === 'LI') {
          const nestedLists = Array.from(childEl.children).filter((c) => {
            const ct = c.tagName.toUpperCase();
            return ct === 'UL' || ct === 'OL';
          }) as HTMLElement[];

          const runs: TextRun[] = [];
          const liStyle: InlineRunStyle = { ...inheritedStyle };
          if (childEl.style.fontFamily) liStyle.font = primaryFontName(childEl.style.fontFamily);
          if (childEl.style.fontSize) {
            liStyle.sizeHalfPt = cssFontSizeToHalfPoints(childEl.style.fontSize, docStyle.fontSizePt);
          }
          const liFg = cssColorToHex(childEl.style.color);
          if (liFg) liStyle.colorHex = liFg;

          for (const liNode of Array.from(childEl.childNodes)) {
            if (
              liNode.nodeType === Node.ELEMENT_NODE &&
              ['UL', 'OL'].includes((liNode as HTMLElement).tagName.toUpperCase())
            ) {
              continue;
            }
            collectInlineRuns(liNode, liStyle, runs);
          }

          const lhRaw = parseFloat(childEl.style.lineHeight || '');
          const lineTwips = !Number.isNaN(lhRaw) && lhRaw > 0 ? Math.round(lhRaw * 240) : defaultLineTwips;

          paragraphs.push(
            new Paragraph({
              alignment: mapAlignment(childEl.style.textAlign || el.style.textAlign),
              numbering: { reference: ref, level: lvl, instance: inst },
              spacing: { after: Math.min(120, defaultAfterTwips), line: lineTwips },
              children: runs.length ? runs : [new TextRun({ text: '' })],
            }),
          );

          for (const nested of nestedLists) {
            processBlock(nested, liStyle, { reference: ref, level: lvl, instance: inst });
          }
        }
      }
      return;
    }

    // Regular block element (P, DIV, H1..H6, BLOCKQUOTE, etc.)
    const runs: TextRun[] = [];
    const blockInline: InlineRunStyle = { ...inheritedStyle };
    if (tag === 'H1') {
      blockInline.bold = true;
      blockInline.sizeHalfPt = Math.round(inheritedStyle.sizeHalfPt * 1.5);
    } else if (tag === 'H2') {
      blockInline.bold = true;
      blockInline.sizeHalfPt = Math.round(inheritedStyle.sizeHalfPt * 1.3);
    } else if (tag === 'H3') {
      blockInline.bold = true;
      blockInline.sizeHalfPt = Math.round(inheritedStyle.sizeHalfPt * 1.15);
    }

    collectInlineRuns(el, blockInline, runs);

    const lhRaw = parseFloat(el.style.lineHeight || '');
    const lineTwips = !Number.isNaN(lhRaw) && lhRaw > 0 ? Math.round(lhRaw * 240) : defaultLineTwips;
    const indentPx =
      cssLengthToPx(el.style.marginLeft) +
      cssLengthToPx(el.style.paddingLeft) +
      (tag === 'BLOCKQUOTE' ? 24 : 0);
    const indentTwips = indentPx > 0 ? Math.round(((indentPx * 72) / 96) * 20) : 0;

    paragraphs.push(
      new Paragraph({
        alignment: mapAlignment(el.style.textAlign),
        indent: indentTwips > 0 ? { left: indentTwips } : undefined,
        spacing: {
          before: tag.startsWith('H') ? 160 : 0,
          after: defaultAfterTwips,
          line: lineTwips,
        },
        children: runs.length ? runs : [new TextRun({ text: '' })],
      }),
    );
  };

  for (const child of Array.from(root.childNodes)) {
    if (child.nodeType === Node.ELEMENT_NODE) {
      processBlock(child as HTMLElement, baseInline);
    } else if (child.nodeType === Node.TEXT_NODE && (child.textContent || '').trim()) {
      const runs: TextRun[] = [];
      collectInlineRuns(child, baseInline, runs);
      paragraphs.push(
        new Paragraph({
          spacing: { after: defaultAfterTwips, line: defaultLineTwips },
          children: runs,
        }),
      );
    }
  }

  return paragraphs;
}

export async function exportAsDocx(data: GeneratedCover, extraTextPages: string[]) {
  const totalMark = TOTAL_MARKS[data.type];
  const teacherLabel = data.type === 'lab-final' ? 'Teacher Name' : 'Course Teacher Name';
  const logoDataUrl = await getLogoDataUrl();
  const logoBytes = dataUrlToUint8Array(logoDataUrl);

  const borderDef = { style: BorderStyle.SINGLE, size: 6, color: '000000' };
  const cellBorders = {
    top: borderDef,
    bottom: borderDef,
    left: borderDef,
    right: borderDef,
  };

  const makeCell = (
    text: string,
    opts: {
      bold?: boolean;
      align?: 'center' | 'right' | 'left';
      cs?: number;
      height?: number;
    } = {},
  ) =>
    new TableCell({
      borders: cellBorders,
      columnSpan: opts.cs,
      children: [
        new Paragraph({
          spacing: { before: 0, after: 0, line: 240 },
          alignment:
            opts.align === 'center'
              ? AlignmentType.CENTER
              : opts.align === 'right'
                ? AlignmentType.RIGHT
                : AlignmentType.LEFT,
          children: [new TextRun({ text, bold: opts.bold })],
        }),
      ],
      ...(opts.height
        ? { height: { value: opts.height, rule: HeightRule.ATLEAST } }
        : {}),
    });

  const isTheoryPresentation = data.type === 'theory-presentation';

  const rubricTable = isTheoryPresentation
    ? new Table({
        width: { size: 9026, type: WidthType.DXA },
        columnWidths: [2000, 480, 1420, 1260, 1180, 1400, 1286],
        rows: [
          new TableRow({
            children: [
              makeCell('Only for course Teacher', { bold: true, align: 'center', cs: 7 }),
            ],
          }),
          new TableRow({
            children: [
              makeCell('', { bold: true, cs: 2 }),
              makeCell('Needs Improvement', { bold: true, align: 'center' }),
              makeCell('Developing', { bold: true, align: 'center' }),
              makeCell('Sufficient', { bold: true, align: 'center' }),
              makeCell('Above Average', { bold: true, align: 'center' }),
              makeCell('Total Mark', { bold: true, align: 'center' }),
            ],
          }),
          new TableRow({
            children: [
              makeCell('Allocate mark & Percentage', {
                bold: true,
                align: 'center',
                cs: 2,
              }),
              makeCell('25%', { bold: true, align: 'center' }),
              makeCell('50%', { bold: true, align: 'center' }),
              makeCell('75%', { bold: true, align: 'center' }),
              makeCell('100%', { bold: true, align: 'center' }),
              makeCell(String(totalMark), { bold: true, align: 'center' }),
            ],
          }),
          ...CRITERIA[data.type].map(
            (row) =>
              new TableRow({
                children: [
                  makeCell(row.label, { bold: true }),
                  makeCell(String(row.mark), { bold: true, align: 'center' }),
                  makeCell(''),
                  makeCell(''),
                  makeCell(''),
                  makeCell(''),
                  makeCell(''),
                ],
              }),
          ),
          new TableRow({
            children: [
              makeCell('Total obtained mark', { bold: true, align: 'right', cs: 6 }),
              makeCell(''),
            ],
          }),
          new TableRow({
            children: [
              makeCell('Comments', { bold: true, height: 1400, cs: 2 }),
              makeCell('', { cs: 5 }),
            ],
          }),
        ],
      })
    : new Table({
        width: { size: 9026, type: WidthType.DXA },
        columnWidths: [2200, 1500, 1300, 1300, 1500, 1226],
        rows: [
          new TableRow({
            children: [
              makeCell('Only for course Teacher', { bold: true, align: 'center', cs: 6 }),
            ],
          }),
          new TableRow({
            children: [
              makeCell('', { bold: true }),
              makeCell('Needs Improvement', { bold: true, align: 'center' }),
              makeCell('Developing', { bold: true, align: 'center' }),
              makeCell('Sufficient', { bold: true, align: 'center' }),
              makeCell('Above Average', { bold: true, align: 'center' }),
              makeCell('Total Mark', { bold: true, align: 'center' }),
            ],
          }),
          new TableRow({
            children: [
              makeCell('Allocate mark & Percentage', { bold: true, align: 'center' }),
              makeCell('25%', { bold: true, align: 'center' }),
              makeCell('50%', { bold: true, align: 'center' }),
              makeCell('75%', { bold: true, align: 'center' }),
              makeCell('100%', { bold: true, align: 'center' }),
              makeCell(String(totalMark), { bold: true, align: 'center' }),
            ],
          }),
          ...CRITERIA[data.type].map(
            (row) =>
              new TableRow({
                children: [
                  makeCell(row.label, { bold: true }),
                  makeCell(String(row.mark), { bold: true, align: 'center' }),
                  makeCell(''),
                  makeCell(''),
                  makeCell(''),
                  makeCell(''),
                ],
              }),
          ),
          new TableRow({
            children: [
              makeCell('Total obtained mark', { bold: true, align: 'right', cs: 5 }),
              makeCell(''),
            ],
          }),
          new TableRow({
            children: [
              makeCell('Comments', { bold: true, height: 1400 }),
              makeCell('', { cs: 5 }),
            ],
          }),
        ],
      });

  const detailLine = (label: string, value: string) =>
    new Paragraph({
      spacing: { after: 0, line: 360 },
      children: [
        new TextRun({ text: `${label}: `, bold: true, size: 26 }),
        new TextRun({ text: value, size: 26 }),
      ],
    });

  const pairedLine = (l1: string, v1: string, l2: string, v2: string) =>
    new Paragraph({
      spacing: { after: 0, line: 360 },
      tabStops: [{ type: TabStopType.LEFT, position: 4200 }],
      children: [
        new TextRun({ text: `${l1}: `, bold: true, size: 26 }),
        new TextRun({ text: v1, size: 26 }),
        new TextRun({ text: `\t${l2}: `, bold: true, size: 26 }),
        new TextRun({ text: v2, size: 26 }),
      ],
    });

  const students = getAllStudents(data);
  const studentBlocks: Paragraph[] =
    students.length === 1
      ? [
          detailLine('Student Name', students[0].name),
          detailLine('Student ID', students[0].studentId),
        ]
      : students.map((st) => {
          const runs: TextRun[] = [];
          if (st.name.trim()) {
            runs.push(
              new TextRun({ text: 'Student Name: ', bold: true, size: 26 }),
              new TextRun({ text: st.name.trim(), size: 26 }),
            );
          }
          if (st.studentId.trim()) {
            runs.push(
              new TextRun({ text: '\tStudent ID: ', bold: true, size: 26 }),
              new TextRun({ text: st.studentId.trim(), size: 26 }),
            );
          }
          return new Paragraph({
            spacing: { after: 0, line: 360 },
            tabStops: [{ type: TabStopType.LEFT, position: 5400 }],
            children: runs,
          });
        });

  const courseAndBatchBlocks: Paragraph[] = isTheoryPresentation
    ? [
        pairedLine('Batch', data.batch, 'Section', data.section),
        pairedLine('Course Code', data.courseCode, 'Course Name', data.courseName),
      ]
    : [
        detailLine('Batch', data.batch),
        detailLine('Section', data.section),
        detailLine('Course Code', data.courseCode),
        detailLine('Course Name', data.courseName),
      ];

  const coverChildren: (Paragraph | Table)[] = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: 0, line: 240 },
      children: [
        new ImageRun({
          type: 'png',
          data: logoBytes,
          transformation: { width: 260, height: 130 },
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: 120, line: 360 },
      children: [new TextRun({ text: resolveCoverTitle(data), size: 56 })],
    }),
    rubricTable,
    new Paragraph({
      spacing: { before: 240, after: 40, line: 360 },
      children: [
        new TextRun({
          text: `Semester: ${data.semester}`,
          bold: true,
          size: 28,
        }),
      ],
    }),
    ...studentBlocks,
    ...courseAndBatchBlocks,
    detailLine(teacherLabel, data.teacherName),
    detailLine('Designation', data.designation),
    detailLine(
      'Submission Date',
      formatSubmissionDate(data.submissionDate, isTheoryPresentation),
    ),
  ];

  const sections: {
    properties: {
      page: {
        size: { width: number; height: number };
        margin: { top: number; right: number; bottom: number; left: number };
      };
    };
    children: (Paragraph | Table)[];
  }[] = [
    {
      properties: {
        page: {
          size: { width: 11906, height: 16838 },
          margin: { top: 1080, right: 1080, bottom: 1080, left: 1080 },
        },
      },
      children: coverChildren,
    },
  ];

  if (data.images.length > 0) {
    const imageChildren: Paragraph[] = [];
    for (let i = 0; i < data.images.length; i++) {
      const img = data.images[i];
      const { w, h } = await getImageDimensions(img.dataUrl);
      const scale = Math.min(793 / w, 1122 / h);
      const width = Math.max(80, Math.round(w * scale));
      const height = Math.max(80, Math.round(h * scale));

      if (i > 0) {
        imageChildren.push(new Paragraph({ children: [new PageBreak()] }));
      }
      imageChildren.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 0, after: 0 },
          children: [
            new ImageRun({
              type: detectImageType(img.dataUrl),
              data: dataUrlToUint8Array(img.dataUrl),
              transformation: { width, height },
            }),
          ],
        }),
      );
    }

    sections.push({
      properties: {
        page: {
          size: { width: 11906, height: 16838 },
          margin: { top: 0, right: 0, bottom: 0, left: 0 },
        },
      },
      children: imageChildren,
    });
  }

  const docStyle = data.extraTextStyle || DEFAULT_EXTRA_TEXT_STYLE;

  if (extraTextPages.length > 0) {
    const textChildren: Paragraph[] = [];
    const listGroupInstances = new Map<string, number>();
    let instanceSeq = 1;
    const nextInstance = () => instanceSeq++;

    for (let i = 0; i < extraTextPages.length; i++) {
      if (i > 0) {
        textChildren.push(new Paragraph({ children: [new PageBreak()] }));
      }
      const pageContent = extraTextPages[i];
      const looksLikeHtml = /<[a-z][\s\S]*>/i.test(pageContent);
      if (looksLikeHtml) {
        textChildren.push(
          ...convertHtmlPageToParagraphs(pageContent, docStyle, listGroupInstances, nextInstance),
        );
      } else {
        const paragraphs = pageContent.split(/\n{2,}/);
        const lineTwips = Math.round(docStyle.lineHeight * 240);
        const afterTwips = Math.round(((docStyle.paragraphGapPx * 72) / 96) * 20);
        const sizeHalfPt = Math.round(docStyle.fontSizePt * 2);
        const fontName = primaryFontName(docStyle.fontFamily);
        for (const para of paragraphs) {
          const lines = para.split('\n');
          textChildren.push(
            new Paragraph({
              alignment: AlignmentType.JUSTIFIED,
              spacing: { after: afterTwips, line: lineTwips },
              children: lines.flatMap((line, idx) => {
                const runs = [new TextRun({ text: line, font: fontName, size: sizeHalfPt })];
                if (idx < lines.length - 1) {
                  runs.push(new TextRun({ text: '', break: 1 }));
                }
                return runs;
              }),
            }),
          );
        }
      }
    }

    sections.push({
      properties: {
        page: {
          size: { width: 11906, height: 16838 },
          margin: { top: 1080, right: 1080, bottom: 1080, left: 1080 },
        },
      },
      children: textChildren,
    });
  }

  const doc = new Document({
    numbering: {
      config: buildNumberingConfigs(),
    },
    styles: {
      default: {
        document: {
          run: { font: 'Times New Roman', size: 24 },
        },
      },
      paragraphStyles: [
        {
          id: 'Heading1',
          name: 'Heading 1',
          basedOn: 'Normal',
          next: 'Normal',
          quickFormat: true,
          run: { size: 32, bold: true, font: 'Times New Roman' },
          paragraph: { spacing: { before: 240, after: 240 }, outlineLevel: 0 },
        },
      ],
    },
    sections,
  });

  const blob = await Packer.toBlob(doc);
  await triggerDownload(blob, `${buildFilenameBase(data)}.docx`);
}
