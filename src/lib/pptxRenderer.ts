import JSZip from 'jszip';

const EMU_PER_INCH = 914400;

interface ThemeColors {
  [key: string]: string;
}

const DEFAULT_THEME: ThemeColors = {
  dk1: '#000000',
  lt1: '#FFFFFF',
  dk2: '#1F497D',
  lt2: '#EEECE1',
  tx1: '#000000',
  bg1: '#FFFFFF',
  tx2: '#1F497D',
  bg2: '#EEECE1',
  accent1: '#4F81BD',
  accent2: '#C0504D',
  accent3: '#9BBB59',
  accent4: '#8064A2',
  accent5: '#4BACC6',
  accent6: '#F79646',
  hlink: '#0000FF',
  folHlink: '#800080',
};

function parseXml(xmlText: string): Document {
  return new DOMParser().parseFromString(xmlText, 'application/xml');
}

function getElementsByLocalName(root: Element | Document, name: string): Element[] {
  const result: Element[] = [];
  const walk = (node: Element | Document) => {
    const children = node.children;
    for (let i = 0; i < children.length; i++) {
      const child = children[i];
      if (child.localName === name) result.push(child);
      walk(child);
    }
  };
  walk(root);
  return result;
}

function getDirectChild(parent: Element, localName: string): Element | null {
  for (let i = 0; i < parent.children.length; i++) {
    if (parent.children[i].localName === localName) {
      return parent.children[i];
    }
  }
  return null;
}

function getDirectChildren(parent: Element, localName: string): Element[] {
  const out: Element[] = [];
  for (let i = 0; i < parent.children.length; i++) {
    if (parent.children[i].localName === localName) {
      out.push(parent.children[i]);
    }
  }
  return out;
}

function resolveZipPath(baseFile: string, target: string): string {
  if (target.startsWith('/')) return target.slice(1);
  const parts = baseFile.split('/').slice(0, -1);
  for (const seg of target.split('/')) {
    if (seg === '..') parts.pop();
    else if (seg && seg !== '.') parts.push(seg);
  }
  return parts.join('/');
}

async function parseRels(
  zip: JSZip,
  xmlPath: string,
): Promise<Record<string, string>> {
  const dir = xmlPath.split('/').slice(0, -1).join('/');
  const file = xmlPath.split('/').pop() || '';
  const relsPath = dir ? `${dir}/_rels/${file}.rels` : `_rels/${file}.rels`;
  const entry = zip.file(relsPath);
  if (!entry) return {};
  const doc = parseXml(await entry.async('text'));
  const map: Record<string, string> = {};
  for (const rel of getElementsByLocalName(doc, 'Relationship')) {
    const id = rel.getAttribute('Id');
    const target = rel.getAttribute('Target');
    if (id && target) {
      map[id] = resolveZipPath(xmlPath, target);
    }
  }
  return map;
}

function applyColorModifiers(hex: string, colorEl: Element): string {
  let r = parseInt(hex.slice(1, 3), 16);
  let g = parseInt(hex.slice(3, 5), 16);
  let b = parseInt(hex.slice(5, 7), 16);

  const lumModEl = getDirectChild(colorEl, 'lumMod');
  const lumOffEl = getDirectChild(colorEl, 'lumOff');
  const tintEl = getDirectChild(colorEl, 'tint');
  const shadeEl = getDirectChild(colorEl, 'shade');

  if (lumModEl) {
    const mod = Number(lumModEl.getAttribute('val') || 100000) / 100000;
    r *= mod;
    g *= mod;
    b *= mod;
  }
  if (lumOffEl) {
    const off = (Number(lumOffEl.getAttribute('val') || 0) / 100000) * 255;
    r += off;
    g += off;
    b += off;
  }
  if (tintEl) {
    const t = Number(tintEl.getAttribute('val') || 100000) / 100000;
    r = r * t + 255 * (1 - t);
    g = g * t + 255 * (1 - t);
    b = b * t + 255 * (1 - t);
  }
  if (shadeEl) {
    const s = Number(shadeEl.getAttribute('val') || 100000) / 100000;
    r *= s;
    g *= s;
    b *= s;
  }

  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return `#${clamp(r).toString(16).padStart(2, '0')}${clamp(g).toString(16).padStart(2, '0')}${clamp(b).toString(16).padStart(2, '0')}`;
}

function resolveColorNode(colorNode: Element | null, theme: ThemeColors): string | null {
  if (!colorNode) return null;
  const srgb = getDirectChild(colorNode, 'srgbClr');
  if (srgb) {
    const val = srgb.getAttribute('val');
    if (val && /^[0-9a-fA-F]{6}$/.test(val)) {
      return applyColorModifiers(`#${val}`, srgb);
    }
  }
  const scheme = getDirectChild(colorNode, 'schemeClr');
  if (scheme) {
    const val = scheme.getAttribute('val') || '';
    const base = theme[val] || DEFAULT_THEME[val];
    if (base) {
      return applyColorModifiers(base, scheme);
    }
  }
  const sysClr = getDirectChild(colorNode, 'sysClr');
  if (sysClr) {
    const last = sysClr.getAttribute('lastClr');
    if (last && /^[0-9a-fA-F]{6}$/.test(last)) {
      return applyColorModifiers(`#${last}`, sysClr);
    }
  }
  return null;
}

function parseColorFromFill(
  fillParent: Element | null,
  theme: ThemeColors,
): string | null {
  if (!fillParent) return null;
  if (getDirectChild(fillParent, 'noFill')) return null;
  const solidFill =
    fillParent.localName === 'solidFill'
      ? fillParent
      : getDirectChild(fillParent, 'solidFill');
  if (!solidFill) return null;
  return resolveColorNode(solidFill, theme);
}

interface LinearGradSpec {
  angleDeg: number;
  stops: { pos: number; color: string }[];
}

function parseGradFill(
  fillParent: Element | null,
  theme: ThemeColors,
): LinearGradSpec | null {
  if (!fillParent) return null;
  const gradFill =
    fillParent.localName === 'gradFill'
      ? fillParent
      : getDirectChild(fillParent, 'gradFill');
  if (!gradFill) return null;

  const gsLst = getDirectChild(gradFill, 'gsLst');
  if (!gsLst) return null;
  const stops: { pos: number; color: string }[] = [];
  for (const gs of getDirectChildren(gsLst, 'gs')) {
    const pos = Math.max(0, Math.min(1, Number(gs.getAttribute('pos') || 0) / 100000));
    const color = resolveColorNode(gs, theme);
    if (color) stops.push({ pos, color });
  }
  if (stops.length < 2) return null;
  stops.sort((a, b) => a.pos - b.pos);

  const lin = getDirectChild(gradFill, 'lin');
  const angAttr = lin?.getAttribute('ang');
  const angleDeg = angAttr ? Number(angAttr) / 60000 : 0;
  return { angleDeg, stops };
}

function isDarkHex(hex: string): boolean {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  return 0.299 * r + 0.587 * g + 0.114 * b < 120;
}

async function parseTheme(zip: JSZip): Promise<ThemeColors> {
  const theme: ThemeColors = { ...DEFAULT_THEME };
  const themeFile = zip.file('ppt/theme/theme1.xml');
  if (!themeFile) return theme;
  const doc = parseXml(await themeFile.async('text'));
  const clrScheme = getElementsByLocalName(doc, 'clrScheme')[0];
  if (!clrScheme) return theme;

  for (let i = 0; i < clrScheme.children.length; i++) {
    const child = clrScheme.children[i];
    const srgb = getDirectChild(child, 'srgbClr');
    const sysClr = getDirectChild(child, 'sysClr');
    const val = srgb?.getAttribute('val') || sysClr?.getAttribute('lastClr');
    if (val && /^[0-9a-fA-F]{6}$/.test(val)) {
      theme[child.localName] = `#${val}`;
    }
  }
  theme.tx1 = theme.dk1;
  theme.bg1 = theme.lt1;
  theme.tx2 = theme.dk2;
  theme.bg2 = theme.lt2;
  return theme;
}

function getMimeType(path: string): string | null {
  const lower = path.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.bmp')) return 'image/bmp';
  return null;
}

async function loadImageFromZip(
  zip: JSZip,
  mediaPath: string,
): Promise<HTMLImageElement | null> {
  const mime = getMimeType(mediaPath);
  if (!mime) return null;
  const entry = zip.file(mediaPath);
  if (!entry) return null;
  const base64 = await entry.async('base64');
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = `data:${mime};base64,${base64}`;
  });
}

interface BoxRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface PlaceholderTemplate {
  rect: BoxRect | null;
  defaultFontPt: number;
  defaultColor: string | null;
  defaultAlign: 'left' | 'center' | 'right' | null;
}

function parseXfrm(
  xfrm: Element | null,
  scaleX: number,
  scaleY: number,
  offsetX = 0,
  offsetY = 0,
): BoxRect | null {
  if (!xfrm) return null;
  const off = getDirectChild(xfrm, 'off');
  const ext = getDirectChild(xfrm, 'ext');
  if (!off || !ext) return null;
  const x = Number(off.getAttribute('x') || 0) * scaleX + offsetX;
  const y = Number(off.getAttribute('y') || 0) * scaleY + offsetY;
  const w = Number(ext.getAttribute('cx') || 0) * scaleX;
  const h = Number(ext.getAttribute('cy') || 0) * scaleY;
  if (w <= 0 || h <= 0) return null;
  return { x, y, w, h };
}

function getPlaceholderInfo(sp: Element): { type: string; idx: string } | null {
  const nvSpPr = getDirectChild(sp, 'nvSpPr');
  const nvPr = nvSpPr ? getDirectChild(nvSpPr, 'nvPr') : null;
  const ph = nvPr ? getDirectChild(nvPr, 'ph') : null;
  if (!ph) return null;
  return {
    type: ph.getAttribute('type') || '',
    idx: ph.getAttribute('idx') || '',
  };
}

function extractPlaceholdersFromDoc(
  doc: Document | null,
  scaleX: number,
  scaleY: number,
  theme: ThemeColors,
  target: Map<string, PlaceholderTemplate>,
) {
  if (!doc) return;
  const cSld = getElementsByLocalName(doc, 'cSld')[0];
  const spTree = cSld ? getDirectChild(cSld, 'spTree') : null;
  if (!spTree) return;

  for (const sp of getDirectChildren(spTree, 'sp')) {
    const ph = getPlaceholderInfo(sp);
    if (!ph) continue;
    const spPr = getDirectChild(sp, 'spPr');
    const xfrm = spPr ? getDirectChild(spPr, 'xfrm') : null;
    const rect = parseXfrm(xfrm, scaleX, scaleY);

    const txBody = getDirectChild(sp, 'txBody');
    const lstStyle = txBody ? getDirectChild(txBody, 'lstStyle') : null;
    const lvl1pPr = lstStyle ? getDirectChild(lstStyle, 'lvl1pPr') : null;
    const defRPr = lvl1pPr ? getDirectChild(lvl1pPr, 'defRPr') : null;
    const szAttr = defRPr?.getAttribute('sz');
    const defaultFontPt = szAttr
      ? Number(szAttr) / 100
      : ph.type === 'ctrTitle' || ph.type === 'title'
        ? 36
        : ph.type === 'subTitle'
          ? 22
          : 18;
    const defaultColor = parseColorFromFill(defRPr, theme);
    const algn = lvl1pPr?.getAttribute('algn') || null;
    const defaultAlign =
      algn === 'ctr' ? 'center' : algn === 'r' ? 'right' : algn === 'l' ? 'left' : null;

    const tpl: PlaceholderTemplate = {
      rect,
      defaultFontPt,
      defaultColor,
      defaultAlign,
    };

    if (ph.type) {
      const key = `type:${ph.type}`;
      if (!target.has(key) || tpl.rect) target.set(key, tpl);
    }
    if (ph.idx) {
      const key = `idx:${ph.idx}`;
      if (!target.has(key) || tpl.rect) target.set(key, tpl);
    }
  }
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  if (!text) return [''];
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.length ? lines : [''];
}

function renderTextBody(
  ctx: CanvasRenderingContext2D,
  txBody: Element | null,
  rect: BoxRect,
  ptToPx: number,
  theme: ThemeColors,
  fallbackTextColor: string,
  defaultFontPt = 16,
  defaultAlign: 'left' | 'center' | 'right' = 'left',
) {
  if (!txBody || rect.w <= 4 || rect.h <= 4) return;
  const bodyPr = getDirectChild(txBody, 'bodyPr');
  const padL = bodyPr?.getAttribute('lIns')
    ? (Number(bodyPr.getAttribute('lIns')) / EMU_PER_INCH) * 72 * ptToPx
    : 10;
  const padR = bodyPr?.getAttribute('rIns')
    ? (Number(bodyPr.getAttribute('rIns')) / EMU_PER_INCH) * 72 * ptToPx
    : 10;
  const padT = bodyPr?.getAttribute('tIns')
    ? (Number(bodyPr.getAttribute('tIns')) / EMU_PER_INCH) * 72 * ptToPx
    : 6;
  const padB = bodyPr?.getAttribute('bIns')
    ? (Number(bodyPr.getAttribute('bIns')) / EMU_PER_INCH) * 72 * ptToPx
    : 6;
  const anchor = bodyPr?.getAttribute('anchor') || 't';

  const contentW = Math.max(20, rect.w - padL - padR);
  const paragraphs = getDirectChildren(txBody, 'p');

  interface RenderedLine {
    text: string;
    font: string;
    color: string;
    fontSizePx: number;
    lineHeightPx: number;
    align: 'left' | 'center' | 'right';
  }

  const allLines: RenderedLine[] = [];

  for (const p of paragraphs) {
    const pPr = getDirectChild(p, 'pPr');
    const algn = pPr?.getAttribute('algn');
    const align: 'left' | 'center' | 'right' =
      algn === 'ctr'
        ? 'center'
        : algn === 'r'
          ? 'right'
          : algn === 'l'
            ? 'left'
            : defaultAlign;

    const buChar = pPr ? getDirectChild(pPr, 'buChar')?.getAttribute('char') : null;
    const buAuto = pPr ? getDirectChild(pPr, 'buAutoNum') : null;
    const hasBullet = Boolean(buChar || buAuto) && !getDirectChild(pPr!, 'buNone');

    // Collect line segments split by <a:br/>
    const segments: { text: string; rPr: Element | null }[] = [];
    let curText = '';
    let curRPr: Element | null = null;

    for (let i = 0; i < p.children.length; i++) {
      const child = p.children[i];
      if (child.localName === 'r' || child.localName === 'fld') {
        const tEl = getDirectChild(child, 't');
        if (tEl && tEl.textContent) {
          curText += tEl.textContent;
          if (!curRPr) curRPr = getDirectChild(child, 'rPr');
        }
      } else if (child.localName === 'br') {
        segments.push({ text: curText, rPr: curRPr });
        curText = '';
        curRPr = null;
      }
    }
    if (curText || segments.length === 0) {
      segments.push({ text: curText, rPr: curRPr });
    }

    const nonEmptySegs = segments.filter((s) => s.text.length > 0);
    if (nonEmptySegs.length === 0) {
      allLines.push({
        text: '',
        font: `${Math.round(defaultFontPt * ptToPx)}px "DM Sans", Arial, sans-serif`,
        color: fallbackTextColor,
        fontSizePx: defaultFontPt * ptToPx,
        lineHeightPx: defaultFontPt * ptToPx * 1.25,
        align,
      });
      continue;
    }

    segments.forEach((seg, segIdx) => {
      let text = seg.text;
      if (!text.trim()) return;
      if (segIdx === 0 && hasBullet) {
        text = `${buChar || '•'} ${text}`;
      }

      const rPr = seg.rPr || (pPr ? getDirectChild(pPr, 'defRPr') : null);
      const szAttr = rPr?.getAttribute('sz');
      const fontPt = szAttr ? Number(szAttr) / 100 : defaultFontPt;
      const fontSizePx = Math.max(9, fontPt * ptToPx);
      const bold = rPr?.getAttribute('b') === '1' ? '700 ' : '';
      const italic = rPr?.getAttribute('i') === '1' ? 'italic ' : '';
      const latin = rPr ? getDirectChild(rPr, 'latin') : null;
      const typeface = latin?.getAttribute('typeface') || 'DM Sans';
      const font = `${italic}${bold}${Math.round(fontSizePx)}px "${typeface}", "DM Sans", Arial, sans-serif`;
      const color = parseColorFromFill(rPr, theme) || fallbackTextColor;

      ctx.save();
      ctx.font = font;
      const wrapped = wrapText(ctx, text, contentW);
      ctx.restore();

      for (const line of wrapped) {
        allLines.push({
          text: line,
          font,
          color,
          fontSizePx,
          lineHeightPx: fontSizePx * 1.28,
          align,
        });
      }
    });
  }

  const totalHeight = allLines.reduce((acc, l) => acc + l.lineHeightPx, 0);
  let cursorY = rect.y + padT;
  if (anchor === 'ctr') {
    cursorY = Math.max(rect.y + padT, rect.y + (rect.h - totalHeight) / 2);
  } else if (anchor === 'b') {
    cursorY = Math.max(rect.y + padT, rect.y + rect.h - padB - totalHeight);
  }

  ctx.save();
  ctx.beginPath();
  ctx.rect(rect.x, rect.y, rect.w, rect.h);
  ctx.clip();
  ctx.textBaseline = 'top';

  for (const line of allLines) {
    if (cursorY > rect.y + rect.h) break;
    if (line.text) {
      ctx.font = line.font;
      ctx.fillStyle = line.color;
      ctx.textAlign = line.align;
      const drawX =
        line.align === 'center'
          ? rect.x + rect.w / 2
          : line.align === 'right'
            ? rect.x + rect.w - padR
            : rect.x + padL;
      ctx.fillText(line.text, drawX, cursorY);
    }
    cursorY += line.lineHeightPx;
  }
  ctx.restore();
}

function drawShapeGeometry(
  ctx: CanvasRenderingContext2D,
  prst: string,
  rect: BoxRect,
  fillColor: string | null,
  gradSpec: LinearGradSpec | null,
  strokeColor: string | null,
  strokeWidthPx: number,
) {
  if (!fillColor && !gradSpec && !strokeColor) return;
  ctx.save();
  ctx.beginPath();
  if (prst === 'ellipse') {
    ctx.ellipse(
      rect.x + rect.w / 2,
      rect.y + rect.h / 2,
      rect.w / 2,
      rect.h / 2,
      0,
      0,
      Math.PI * 2,
    );
  } else if (prst === 'roundRect') {
    const radius = Math.min(rect.w, rect.h) * 0.08;
    ctx.roundRect(rect.x, rect.y, rect.w, rect.h, radius);
  } else {
    ctx.rect(rect.x, rect.y, rect.w, rect.h);
  }
  if (gradSpec) {
    const rad = (gradSpec.angleDeg * Math.PI) / 180;
    const cx = rect.x + rect.w / 2;
    const cy = rect.y + rect.h / 2;
    const len = Math.max(rect.w, rect.h) / 2;
    const dx = Math.cos(rad) * len;
    const dy = Math.sin(rad) * len;
    const grad = ctx.createLinearGradient(cx - dx, cy - dy, cx + dx, cy + dy);
    for (const s of gradSpec.stops) {
      grad.addColorStop(s.pos, s.color);
    }
    ctx.fillStyle = grad;
    ctx.fill();
  } else if (fillColor) {
    ctx.fillStyle = fillColor;
    ctx.fill();
  }
  if (strokeColor) {
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = Math.max(1, strokeWidthPx);
    ctx.stroke();
  }
  ctx.restore();
}

async function renderNodeList(
  nodes: Element[],
  ctx: CanvasRenderingContext2D,
  zip: JSZip,
  rels: Record<string, string>,
  scaleX: number,
  scaleY: number,
  ptToPx: number,
  theme: ThemeColors,
  slideTextFallback: string,
  placeholders: Map<string, PlaceholderTemplate>,
  canvasW: number,
  canvasH: number,
  skipPlaceholders = false,
  offsetX = 0,
  offsetY = 0,
  renderEditableOverlays = true,
) {
  for (const node of nodes) {
    if (node.localName === 'sp') {
      const ph = getPlaceholderInfo(node);
      if (skipPlaceholders && ph) continue;

      const phTpl = ph
        ? (ph.idx ? placeholders.get(`idx:${ph.idx}`) : undefined) ||
          (ph.type ? placeholders.get(`type:${ph.type}`) : undefined)
        : undefined;

      const spPr = getDirectChild(node, 'spPr');
      const xfrm = spPr ? getDirectChild(spPr, 'xfrm') : null;
      let rect = parseXfrm(xfrm, scaleX, scaleY, offsetX, offsetY);

      if (!rect && phTpl?.rect) {
        rect = {
          x: phTpl.rect.x + offsetX,
          y: phTpl.rect.y + offsetY,
          w: phTpl.rect.w,
          h: phTpl.rect.h,
        };
      }
      if (!rect) {
        const txBodyCheck = getDirectChild(node, 'txBody');
        const hasText = txBodyCheck?.textContent?.trim();
        if (!hasText) continue;
        // Fallback bounding box for unpositioned placeholders
        const isTitle = ph?.type === 'title' || ph?.type === 'ctrTitle';
        rect = isTitle
          ? { x: canvasW * 0.06, y: canvasH * 0.06, w: canvasW * 0.88, h: canvasH * 0.16 }
          : { x: canvasW * 0.06, y: canvasH * 0.24, w: canvasW * 0.88, h: canvasH * 0.68 };
      }

      const prstGeom = spPr ? getDirectChild(spPr, 'prstGeom') : null;
      const prst = prstGeom?.getAttribute('prst') || 'rect';
      const styleEl = getDirectChild(node, 'style');
      const styleFillColor =
        styleEl && getDirectChild(styleEl, 'fillRef')
          ? resolveColorNode(getDirectChild(styleEl, 'fillRef'), theme)
          : null;
      const fillColor =
        parseColorFromFill(spPr, theme) ||
        (spPr && getDirectChild(spPr, 'noFill') ? null : styleFillColor);
      const gradSpec = fillColor ? null : parseGradFill(spPr, theme);
      const ln = spPr ? getDirectChild(spPr, 'ln') : null;
      const strokeColor =
        ln && !getDirectChild(ln, 'noFill') ? parseColorFromFill(ln, theme) : null;
      const strokeW = ln?.getAttribute('w')
        ? (Number(ln.getAttribute('w')) / EMU_PER_INCH) * 72 * ptToPx
        : 1.5;

      const rotRaw = xfrm?.getAttribute('rot');
      const rotRad = rotRaw ? (Number(rotRaw) / 60000) * (Math.PI / 180) : 0;
      if (rotRad !== 0) {
        ctx.save();
        ctx.translate(rect.x + rect.w / 2, rect.y + rect.h / 2);
        ctx.rotate(rotRad);
        ctx.translate(-(rect.x + rect.w / 2), -(rect.y + rect.h / 2));
      }

      const txBody = getDirectChild(node, 'txBody');
      const hasEditableText = Boolean(txBody?.textContent?.trim());

      if (!renderEditableOverlays && !skipPlaceholders) {
        // When building background canvas for editable Word export:
        // draw gradient shapes or purely decorative shapes (no text),
        // while solid/bordered/transparent text boxes are exported natively as Word ShapeRuns.
        if (!hasEditableText || gradSpec) {
          drawShapeGeometry(
            ctx,
            prst,
            rect,
            gradSpec ? null : fillColor,
            gradSpec,
            gradSpec ? null : strokeColor,
            strokeW,
          );
        }
        if (rotRad !== 0) {
          ctx.restore();
        }
        continue;
      }

      drawShapeGeometry(ctx, prst, rect, fillColor, gradSpec, strokeColor, strokeW);

      const lstStyle = txBody ? getDirectChild(txBody, 'lstStyle') : null;
      const lvl1pPr = lstStyle ? getDirectChild(lstStyle, 'lvl1pPr') : null;
      const lstDefRPr = lvl1pPr ? getDirectChild(lvl1pPr, 'defRPr') : null;
      const lstSz = lstDefRPr?.getAttribute('sz');
      const defaultPt = lstSz
        ? Number(lstSz) / 100
        : phTpl?.defaultFontPt ||
          (ph?.type === 'ctrTitle' || ph?.type === 'title'
            ? 34
            : ph?.type === 'subTitle'
              ? 20
              : 16);

      const styleFontColor =
        styleEl && getDirectChild(styleEl, 'fontRef')
          ? resolveColorNode(getDirectChild(styleEl, 'fontRef'), theme)
          : null;
      const shapeBg = fillColor || gradSpec?.stops[0]?.color || null;
      const textFallback = shapeBg
        ? isDarkHex(shapeBg)
          ? '#FFFFFF'
          : '#111827'
        : parseColorFromFill(lstDefRPr, theme) ||
          phTpl?.defaultColor ||
          styleFontColor ||
          slideTextFallback;

      renderTextBody(
        ctx,
        txBody,
        rect,
        ptToPx,
        theme,
        textFallback,
        defaultPt,
        phTpl?.defaultAlign || (ph?.type === 'ctrTitle' ? 'center' : 'left'),
      );

      if (rotRad !== 0) {
        ctx.restore();
      }
    } else if (node.localName === 'pic') {
      const spPr = getDirectChild(node, 'spPr');
      const xfrm = spPr ? getDirectChild(spPr, 'xfrm') : null;
      const rect = parseXfrm(xfrm, scaleX, scaleY, offsetX, offsetY);
      const blipFill = getDirectChild(node, 'blipFill');
      const blip = blipFill ? getDirectChild(blipFill, 'blip') : null;
      const rId =
        blip?.getAttribute('r:embed') ||
        blip?.getAttributeNS(
          'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
          'embed',
        );
      if (rect && rId && rels[rId]) {
        const img = await loadImageFromZip(zip, rels[rId]);
        if (img) {
          ctx.drawImage(img, rect.x, rect.y, rect.w, rect.h);
        }
      }
    } else if (node.localName === 'grpSp') {
      const grpSpPr = getDirectChild(node, 'grpSpPr');
      const xfrm = grpSpPr ? getDirectChild(grpSpPr, 'xfrm') : null;
      const off = xfrm ? getDirectChild(xfrm, 'off') : null;
      const ext = xfrm ? getDirectChild(xfrm, 'ext') : null;
      const chOff = xfrm ? getDirectChild(xfrm, 'chOff') : null;
      const chExt = xfrm ? getDirectChild(xfrm, 'chExt') : null;

      let childScaleX = scaleX;
      let childScaleY = scaleY;
      let childOffX = offsetX;
      let childOffY = offsetY;

      if (off && ext && chOff && chExt) {
        const gx = Number(off.getAttribute('x') || 0) * scaleX + offsetX;
        const gy = Number(off.getAttribute('y') || 0) * scaleY + offsetY;
        const gw = Number(ext.getAttribute('cx') || 1) * scaleX;
        const gh = Number(ext.getAttribute('cy') || 1) * scaleY;
        const cx0 = Number(chOff.getAttribute('x') || 0);
        const cy0 = Number(chOff.getAttribute('y') || 0);
        const cw = Math.max(1, Number(chExt.getAttribute('cx') || 1));
        const ch = Math.max(1, Number(chExt.getAttribute('cy') || 1));
        childScaleX = gw / cw;
        childScaleY = gh / ch;
        childOffX = gx - cx0 * childScaleX;
        childOffY = gy - cy0 * childScaleY;
      }

      await renderNodeList(
        Array.from(node.children),
        ctx,
        zip,
        rels,
        childScaleX,
        childScaleY,
        ptToPx,
        theme,
        slideTextFallback,
        placeholders,
        canvasW,
        canvasH,
        skipPlaceholders,
        childOffX,
        childOffY,
        renderEditableOverlays,
      );
    } else if (node.localName === 'graphicFrame') {
      if (!renderEditableOverlays && !skipPlaceholders) continue;
      const xfrm = getDirectChild(node, 'xfrm');
      const rect = parseXfrm(xfrm, scaleX, scaleY, offsetX, offsetY);
      const tbl = getElementsByLocalName(node, 'tbl')[0];
      if (!rect || !tbl) continue;

      const tblGrid = getDirectChild(tbl, 'tblGrid');
      const gridCols = tblGrid ? getDirectChildren(tblGrid, 'gridCol') : [];
      const colWidthsRaw = gridCols.map((c) => Number(c.getAttribute('w') || 1));
      const totalColW = colWidthsRaw.reduce((a, b) => a + b, 0) || 1;
      const colWidths = colWidthsRaw.map((w) => (w / totalColW) * rect.w);

      const rows = getDirectChildren(tbl, 'tr');
      const rowHeightsRaw = rows.map((r) => Number(r.getAttribute('h') || 1));
      const totalRowH = rowHeightsRaw.reduce((a, b) => a + b, 0) || 1;
      const rowHeights = rowHeightsRaw.map((h) => (h / totalRowH) * rect.h);

      let cy = rect.y;
      for (let rIdx = 0; rIdx < rows.length; rIdx++) {
        const rh = rowHeights[rIdx];
        const cells = getDirectChildren(rows[rIdx], 'tc');
        let cx = rect.x;
        for (let cIdx = 0; cIdx < cells.length; cIdx++) {
          const cw = colWidths[cIdx] ?? rect.w / Math.max(1, cells.length);
          const cell = cells[cIdx];
          const tcPr = getDirectChild(cell, 'tcPr');
          const cellFill = parseColorFromFill(tcPr, theme);
          drawShapeGeometry(
            ctx,
            'rect',
            { x: cx, y: cy, w: cw, h: rh },
            cellFill || '#FFFFFF',
            null,
            '#9CA3AF',
            1,
          );
          const txBody = getDirectChild(cell, 'txBody');
          const cellTextColor =
            cellFill && isDarkHex(cellFill) ? '#FFFFFF' : '#111827';
          renderTextBody(
            ctx,
            txBody,
            { x: cx, y: cy, w: cw, h: rh },
            ptToPx,
            theme,
            cellTextColor,
            13,
          );
          cx += cw;
        }
        cy += rh;
      }
    }
  }
}

async function applyBackgroundFromDoc(
  doc: Document | null,
  rels: Record<string, string>,
  zip: JSZip,
  ctx: CanvasRenderingContext2D,
  canvasW: number,
  canvasH: number,
  theme: ThemeColors,
): Promise<string | null> {
  if (!doc) return null;
  const cSld = getElementsByLocalName(doc, 'cSld')[0];
  const bgEl = cSld ? getDirectChild(cSld, 'bg') : null;
  if (!bgEl) return null;

  const bgPr = getDirectChild(bgEl, 'bgPr');
  if (bgPr) {
    const solid = parseColorFromFill(bgPr, theme);
    if (solid) {
      ctx.fillStyle = solid;
      ctx.fillRect(0, 0, canvasW, canvasH);
      return solid;
    }
    const gradSpec = parseGradFill(bgPr, theme);
    if (gradSpec) {
      drawShapeGeometry(
        ctx,
        'rect',
        { x: 0, y: 0, w: canvasW, h: canvasH },
        null,
        gradSpec,
        null,
        0,
      );
      return gradSpec.stops[0].color;
    }
    const blipFill = getDirectChild(bgPr, 'blipFill');
    const blip = blipFill ? getDirectChild(blipFill, 'blip') : null;
    const rId =
      blip?.getAttribute('r:embed') ||
      blip?.getAttributeNS(
        'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
        'embed',
      );
    if (rId && rels[rId]) {
      const bgImg = await loadImageFromZip(zip, rels[rId]);
      if (bgImg) {
        ctx.drawImage(bgImg, 0, 0, canvasW, canvasH);
        return '#FFFFFF';
      }
    }
  }

  const bgRef = getDirectChild(bgEl, 'bgRef');
  if (bgRef) {
    const refColor = resolveColorNode(bgRef, theme);
    if (refColor) {
      ctx.fillStyle = refColor;
      ctx.fillRect(0, 0, canvasW, canvasH);
      return refColor;
    }
  }

  return null;
}

export interface PptxRenderResult {
  widthPx: number;
  heightPx: number;
  pages: { name: string; originalDataUrl: string }[];
}

export async function extractPptxSlidesWithMeta(
  file: File,
): Promise<PptxRenderResult> {
  const buffer = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(buffer);

  const presEntry = zip.file('ppt/presentation.xml');
  if (!presEntry) {
    throw new Error('Invalid .pptx file (missing presentation.xml)');
  }

  const presDoc = parseXml(await presEntry.async('text'));
  const presRels = await parseRels(zip, 'ppt/presentation.xml');
  const theme = await parseTheme(zip);

  const sldSz = getElementsByLocalName(presDoc, 'sldSz')[0];
  const slideCx = Number(sldSz?.getAttribute('cx') || 12192000);
  const slideCy = Number(sldSz?.getAttribute('cy') || 6858000);

  const canvasW = 1600;
  const canvasH = Math.max(600, Math.round((canvasW * slideCy) / slideCx));
  const scaleX = canvasW / slideCx;
  const scaleY = canvasH / slideCy;
  const slideWidthInches = slideCx / EMU_PER_INCH;
  const ptToPx = canvasW / (slideWidthInches * 72);

  const sldIds = getElementsByLocalName(presDoc, 'sldId');
  const slidePaths: string[] = [];
  for (const el of sldIds) {
    const rId =
      el.getAttribute('r:id') ||
      el.getAttributeNS(
        'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
        'id',
      );
    if (rId && presRels[rId]) {
      slidePaths.push(presRels[rId]);
    }
  }

  if (slidePaths.length === 0) {
    const fallback = Object.keys(zip.files)
      .filter((p) => /^ppt\/slides\/slide\d+\.xml$/.test(p))
      .sort((a, b) => {
        const na = Number(a.match(/(\d+)/)?.[1] || 0);
        const nb = Number(b.match(/(\d+)/)?.[1] || 0);
        return na - nb;
      });
    slidePaths.push(...fallback);
  }

  const pages: { name: string; originalDataUrl: string }[] = [];

  for (let i = 0; i < slidePaths.length; i++) {
    const slidePath = slidePaths[i];
    const slideFile = zip.file(slidePath);
    if (!slideFile) continue;

    const slideDoc = parseXml(await slideFile.async('text'));
    const slideRels = await parseRels(zip, slidePath);

    // Resolve slideLayout & slideMaster
    const layoutPath = Object.values(slideRels).find((p) =>
      p.includes('slideLayouts/slideLayout'),
    );
    const layoutFile = layoutPath ? zip.file(layoutPath) : null;
    const layoutDoc = layoutFile ? parseXml(await layoutFile.async('text')) : null;
    const layoutRels = layoutPath ? await parseRels(zip, layoutPath) : {};

    const masterPath = Object.values(layoutRels).find((p) =>
      p.includes('slideMasters/slideMaster'),
    );
    const masterFile = masterPath ? zip.file(masterPath) : null;
    const masterDoc = masterFile ? parseXml(await masterFile.async('text')) : null;
    const masterRels = masterPath ? await parseRels(zip, masterPath) : {};

    const placeholders = new Map<string, PlaceholderTemplate>();
    extractPlaceholdersFromDoc(masterDoc, scaleX, scaleY, theme, placeholders);
    extractPlaceholdersFromDoc(layoutDoc, scaleX, scaleY, theme, placeholders);

    const canvas = document.createElement('canvas');
    canvas.width = canvasW;
    canvas.height = canvasH;
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvasW, canvasH);

    // Inherit background: slide -> layout -> master
    const bgHex =
      (await applyBackgroundFromDoc(
        slideDoc,
        slideRels,
        zip,
        ctx,
        canvasW,
        canvasH,
        theme,
      )) ||
      (await applyBackgroundFromDoc(
        layoutDoc,
        layoutRels,
        zip,
        ctx,
        canvasW,
        canvasH,
        theme,
      )) ||
      (await applyBackgroundFromDoc(
        masterDoc,
        masterRels,
        zip,
        ctx,
        canvasW,
        canvasH,
        theme,
      )) ||
      '#FFFFFF';

    const fallbackTextColor = isDarkHex(bgHex) ? '#FFFFFF' : '#111827';

    // Draw master & layout non-placeholder shapes if enabled
    const slideShowMaster = slideDoc.documentElement.getAttribute('showMasterSp') !== '0';
    const layoutShowMaster = layoutDoc?.documentElement.getAttribute('showMasterSp') !== '0';

    if (slideShowMaster && layoutShowMaster && masterDoc) {
      const mCsld = getElementsByLocalName(masterDoc, 'cSld')[0];
      const mTree = mCsld ? getDirectChild(mCsld, 'spTree') : null;
      if (mTree) {
        await renderNodeList(
          Array.from(mTree.children),
          ctx,
          zip,
          masterRels,
          scaleX,
          scaleY,
          ptToPx,
          theme,
          fallbackTextColor,
          placeholders,
          canvasW,
          canvasH,
          true,
        );
      }
    }

    if (slideShowMaster && layoutDoc) {
      const lCsld = getElementsByLocalName(layoutDoc, 'cSld')[0];
      const lTree = lCsld ? getDirectChild(lCsld, 'spTree') : null;
      if (lTree) {
        await renderNodeList(
          Array.from(lTree.children),
          ctx,
          zip,
          layoutRels,
          scaleX,
          scaleY,
          ptToPx,
          theme,
          fallbackTextColor,
          placeholders,
          canvasW,
          canvasH,
          true,
        );
      }
    }

    const cSld = getElementsByLocalName(slideDoc, 'cSld')[0];
    const spTree = cSld ? getDirectChild(cSld, 'spTree') : null;
    if (spTree) {
      await renderNodeList(
        Array.from(spTree.children),
        ctx,
        zip,
        slideRels,
        scaleX,
        scaleY,
        ptToPx,
        theme,
        fallbackTextColor,
        placeholders,
        canvasW,
        canvasH,
        false,
      );
    }

    pages.push({
      name: `${file.name} (Slide ${i + 1})`,
      originalDataUrl: canvas.toDataURL('image/jpeg', 0.94),
    });
  }

  return { widthPx: canvasW, heightPx: canvasH, pages };
}

export async function extractPptxSlidesAsImages(
  file: File,
): Promise<{ name: string; originalDataUrl: string }[]> {
  const result = await extractPptxSlidesWithMeta(file);
  return result.pages;
}

export interface PptxStructuredSlide {
  slideNumber: number;
  title: string;
  paragraphs: { text: string; isBullet: boolean }[];
  tables: string[][][];
}

export async function extractPptxStructuredSlides(
  file: File,
): Promise<PptxStructuredSlide[]> {
  const buffer = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(buffer);
  const presEntry = zip.file('ppt/presentation.xml');
  if (!presEntry) throw new Error('Invalid .pptx file');

  const presDoc = parseXml(await presEntry.async('text'));
  const presRels = await parseRels(zip, 'ppt/presentation.xml');

  const sldIds = getElementsByLocalName(presDoc, 'sldId');
  const slidePaths: string[] = [];
  for (const el of sldIds) {
    const rId =
      el.getAttribute('r:id') ||
      el.getAttributeNS(
        'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
        'id',
      );
    if (rId && presRels[rId]) slidePaths.push(presRels[rId]);
  }
  if (slidePaths.length === 0) {
    const fallback = Object.keys(zip.files)
      .filter((p) => /^ppt\/slides\/slide\d+\.xml$/.test(p))
      .sort((a, b) => Number(a.match(/(\d+)/)?.[1] || 0) - Number(b.match(/(\d+)/)?.[1] || 0));
    slidePaths.push(...fallback);
  }

  const result: PptxStructuredSlide[] = [];

  for (let i = 0; i < slidePaths.length; i++) {
    const slideFile = zip.file(slidePaths[i]);
    if (!slideFile) continue;
    const slideDoc = parseXml(await slideFile.async('text'));
    const cSld = getElementsByLocalName(slideDoc, 'cSld')[0];
    const spTree = cSld ? getDirectChild(cSld, 'spTree') : null;

    let title = '';
    const paragraphs: { text: string; isBullet: boolean }[] = [];
    const tables: string[][][] = [];

    if (spTree) {
      for (const sp of getElementsByLocalName(spTree, 'sp')) {
        const ph = getPlaceholderInfo(sp);
        const isTitle = ph?.type === 'title' || ph?.type === 'ctrTitle';
        const txBody = getDirectChild(sp, 'txBody');
        if (!txBody) continue;

        for (const p of getDirectChildren(txBody, 'p')) {
          const pPr = getDirectChild(p, 'pPr');
          const hasBullet =
            Boolean(
              (pPr && getDirectChild(pPr, 'buChar')) ||
                (pPr && getDirectChild(pPr, 'buAutoNum')),
            ) && !(pPr && getDirectChild(pPr, 'buNone'));

          let lineText = '';
          for (const node of Array.from(p.children)) {
            if (node.localName === 'r' || node.localName === 'fld') {
              const t = getDirectChild(node, 't');
              if (t?.textContent) lineText += t.textContent;
            } else if (node.localName === 'br') {
              lineText += '\n';
            }
          }
          const clean = lineText.trim();
          if (!clean) continue;

          if (isTitle && !title) {
            title = clean.replace(/\n+/g, ' ');
          } else {
            paragraphs.push({ text: clean, isBullet: hasBullet });
          }
        }
      }

      for (const tbl of getElementsByLocalName(spTree, 'tbl')) {
        const rowsData: string[][] = [];
        for (const tr of getDirectChildren(tbl, 'tr')) {
          const rowCells: string[] = [];
          for (const tc of getDirectChildren(tr, 'tc')) {
            const txBody = getDirectChild(tc, 'txBody');
            const cellText = txBody
              ? getDirectChildren(txBody, 'p')
                  .map((p) =>
                    getElementsByLocalName(p, 't')
                      .map((t) => t.textContent || '')
                      .join(''),
                  )
                  .join(' ')
                  .trim()
              : '';
            rowCells.push(cellText);
          }
          if (rowCells.some(Boolean)) rowsData.push(rowCells);
        }
        if (rowsData.length) tables.push(rowsData);
      }
    }

    result.push({
      slideNumber: i + 1,
      title,
      paragraphs,
      tables,
    });
  }

  return result;
}

export interface PptxEditableRun {
  text: string;
  bold: boolean;
  italic: boolean;
  fontSizePt: number;
  colorHex: string;
  fontFamily: string;
}

export interface PptxEditableParagraph {
  align: 'left' | 'center' | 'right';
  hasBullet: boolean;
  runs: PptxEditableRun[];
}

export interface PptxEditableShape {
  xEmu: number;
  yEmu: number;
  wEmu: number;
  hEmu: number;
  prst: 'rect' | 'roundRect' | 'ellipse';
  fillHex: string | null;
  strokeHex: string | null;
  strokePt: number;
  rotationDeg: number;
  anchor: 'top' | 'center' | 'bottom';
  marginsPt: { top: number; right: number; bottom: number; left: number };
  paragraphs: PptxEditableParagraph[];
}

export interface PptxEditableTableCell {
  fillHex: string | null;
  paragraphs: PptxEditableParagraph[];
}

export interface PptxEditableTable {
  xEmu: number;
  yEmu: number;
  wEmu: number;
  hEmu: number;
  colWidthsEmu: number[];
  rows: { heightEmu: number; cells: PptxEditableTableCell[] }[];
}

export interface PptxSceneSlide {
  slideNumber: number;
  backgroundDataUrl: string;
  shapes: PptxEditableShape[];
  tables: PptxEditableTable[];
}

export interface PptxSceneResult {
  slideCxEmu: number;
  slideCyEmu: number;
  slides: PptxSceneSlide[];
}

function extractParagraphsFromTxBody(
  txBody: Element | null,
  theme: ThemeColors,
  fallbackTextColor: string,
  defaultFontPt: number,
  defaultAlign: 'left' | 'center' | 'right',
): PptxEditableParagraph[] {
  if (!txBody) return [];
  const pNodes = getDirectChildren(txBody, 'p');
  const out: PptxEditableParagraph[] = [];

  for (const p of pNodes) {
    const pPr = getDirectChild(p, 'pPr');
    const algn = pPr?.getAttribute('algn');
    const align: 'left' | 'center' | 'right' =
      algn === 'ctr'
        ? 'center'
        : algn === 'r'
          ? 'right'
          : algn === 'l'
            ? 'left'
            : defaultAlign;

    const buChar = pPr ? getDirectChild(pPr, 'buChar')?.getAttribute('char') : null;
    const buAuto = pPr ? getDirectChild(pPr, 'buAutoNum') : null;
    const hasBullet = Boolean(buChar || buAuto) && !(pPr && getDirectChild(pPr, 'buNone'));

    const runs: PptxEditableRun[] = [];
    for (const child of Array.from(p.children)) {
      if (child.localName === 'r' || child.localName === 'fld') {
        const tEl = getDirectChild(child, 't');
        const txt = tEl?.textContent || '';
        if (!txt) continue;
        const rPr =
          getDirectChild(child, 'rPr') || (pPr ? getDirectChild(pPr, 'defRPr') : null);
        const szAttr = rPr?.getAttribute('sz');
        const fontSizePt = szAttr ? Math.max(7, Number(szAttr) / 100) : defaultFontPt;
        const bold = rPr?.getAttribute('b') === '1';
        const italic = rPr?.getAttribute('i') === '1';
        const latin = rPr ? getDirectChild(rPr, 'latin') : null;
        const fontFamily = latin?.getAttribute('typeface') || 'Calibri';
        const colorHex = (parseColorFromFill(rPr, theme) || fallbackTextColor).replace('#', '');
        runs.push({ text: txt, bold, italic, fontSizePt, colorHex, fontFamily });
      } else if (child.localName === 'br') {
        runs.push({
          text: '\n',
          bold: false,
          italic: false,
          fontSizePt: defaultFontPt,
          colorHex: fallbackTextColor.replace('#', ''),
          fontFamily: 'Calibri',
        });
      }
    }

    if (runs.length > 0) {
      out.push({ align, hasBullet, runs });
    }
  }
  return out;
}

function collectSceneNodes(
  nodes: Element[],
  scaleX: number,
  scaleY: number,
  theme: ThemeColors,
  slideTextFallback: string,
  placeholders: Map<string, PlaceholderTemplate>,
  slideCx: number,
  slideCy: number,
  canvasW: number,
  canvasH: number,
  offsetX = 0,
  offsetY = 0,
  shapesOut: PptxEditableShape[] = [],
  tablesOut: PptxEditableTable[] = [],
) {
  const pxToEmuX = slideCx / canvasW;
  const pxToEmuY = slideCy / canvasH;

  for (const node of nodes) {
    if (node.localName === 'sp') {
      const ph = getPlaceholderInfo(node);
      const phTpl = ph
        ? (ph.idx ? placeholders.get(`idx:${ph.idx}`) : undefined) ||
          (ph.type ? placeholders.get(`type:${ph.type}`) : undefined)
        : undefined;

      const spPr = getDirectChild(node, 'spPr');
      const xfrm = spPr ? getDirectChild(spPr, 'xfrm') : null;
      let rectPx = parseXfrm(xfrm, scaleX, scaleY, offsetX, offsetY);
      if (!rectPx && phTpl?.rect) {
        rectPx = {
          x: phTpl.rect.x + offsetX,
          y: phTpl.rect.y + offsetY,
          w: phTpl.rect.w,
          h: phTpl.rect.h,
        };
      }
      const txBody = getDirectChild(node, 'txBody');
      const hasText = Boolean(txBody?.textContent?.trim());
      if (!rectPx) {
        if (!hasText) continue;
        const isTitle = ph?.type === 'title' || ph?.type === 'ctrTitle';
        rectPx = isTitle
          ? { x: canvasW * 0.06, y: canvasH * 0.06, w: canvasW * 0.88, h: canvasH * 0.16 }
          : { x: canvasW * 0.06, y: canvasH * 0.24, w: canvasW * 0.88, h: canvasH * 0.68 };
      }
      if (!hasText) continue;

      const prstGeom = spPr ? getDirectChild(spPr, 'prstGeom') : null;
      const prstAttr = prstGeom?.getAttribute('prst') || 'rect';
      const prst: 'rect' | 'roundRect' | 'ellipse' =
        prstAttr === 'ellipse'
          ? 'ellipse'
          : prstAttr === 'roundRect'
            ? 'roundRect'
            : 'rect';

      const styleEl = getDirectChild(node, 'style');
      const styleFillColor =
        styleEl && getDirectChild(styleEl, 'fillRef')
          ? resolveColorNode(getDirectChild(styleEl, 'fillRef'), theme)
          : null;
      const fillColor =
        parseColorFromFill(spPr, theme) ||
        (spPr && getDirectChild(spPr, 'noFill') ? null : styleFillColor);
      const gradSpec = fillColor ? null : parseGradFill(spPr, theme);

      const ln = spPr ? getDirectChild(spPr, 'ln') : null;
      const strokeColor =
        ln && !getDirectChild(ln, 'noFill') ? parseColorFromFill(ln, theme) : null;
      const strokePt = ln?.getAttribute('w')
        ? (Number(ln.getAttribute('w')) / EMU_PER_INCH) * 72
        : 1;

      const rotRaw = xfrm?.getAttribute('rot');
      const rotationDeg = rotRaw ? Number(rotRaw) / 60000 : 0;

      const lstStyle = txBody ? getDirectChild(txBody, 'lstStyle') : null;
      const lvl1pPr = lstStyle ? getDirectChild(lstStyle, 'lvl1pPr') : null;
      const lstDefRPr = lvl1pPr ? getDirectChild(lvl1pPr, 'defRPr') : null;
      const lstSz = lstDefRPr?.getAttribute('sz');
      const defaultPt = lstSz
        ? Number(lstSz) / 100
        : phTpl?.defaultFontPt ||
          (ph?.type === 'ctrTitle' || ph?.type === 'title'
            ? 34
            : ph?.type === 'subTitle'
              ? 20
              : 16);

      const styleFontColor =
        styleEl && getDirectChild(styleEl, 'fontRef')
          ? resolveColorNode(getDirectChild(styleEl, 'fontRef'), theme)
          : null;
      const shapeBg = fillColor || gradSpec?.stops[0]?.color || null;
      const textFallback = shapeBg
        ? isDarkHex(shapeBg)
          ? '#FFFFFF'
          : '#111827'
        : parseColorFromFill(lstDefRPr, theme) ||
          phTpl?.defaultColor ||
          styleFontColor ||
          slideTextFallback;

      const bodyPr = txBody ? getDirectChild(txBody, 'bodyPr') : null;
      const anchorRaw = bodyPr?.getAttribute('anchor') || 't';
      const anchor: 'top' | 'center' | 'bottom' =
        anchorRaw === 'ctr' ? 'center' : anchorRaw === 'b' ? 'bottom' : 'top';
      const emuToPt = (val: string | null | undefined, def: number) =>
        val ? (Number(val) / EMU_PER_INCH) * 72 : def;
      const marginsPt = {
        left: emuToPt(bodyPr?.getAttribute('lIns'), 4),
        right: emuToPt(bodyPr?.getAttribute('rIns'), 4),
        top: emuToPt(bodyPr?.getAttribute('tIns'), 2),
        bottom: emuToPt(bodyPr?.getAttribute('bIns'), 2),
      };

      const paragraphs = extractParagraphsFromTxBody(
        txBody,
        theme,
        textFallback,
        defaultPt,
        phTpl?.defaultAlign || (ph?.type === 'ctrTitle' ? 'center' : 'left'),
      );
      if (!paragraphs.length) continue;

      shapesOut.push({
        xEmu: Math.round(rectPx.x * pxToEmuX),
        yEmu: Math.round(rectPx.y * pxToEmuY),
        wEmu: Math.round(rectPx.w * pxToEmuX),
        hEmu: Math.round(rectPx.h * pxToEmuY),
        prst,
        fillHex: gradSpec ? null : fillColor ? fillColor.replace('#', '') : null,
        strokeHex: gradSpec ? null : strokeColor ? strokeColor.replace('#', '') : null,
        strokePt,
        rotationDeg,
        anchor,
        marginsPt,
        paragraphs,
      });
    } else if (node.localName === 'grpSp') {
      const grpSpPr = getDirectChild(node, 'grpSpPr');
      const xfrm = grpSpPr ? getDirectChild(grpSpPr, 'xfrm') : null;
      const off = xfrm ? getDirectChild(xfrm, 'off') : null;
      const ext = xfrm ? getDirectChild(xfrm, 'ext') : null;
      const chOff = xfrm ? getDirectChild(xfrm, 'chOff') : null;
      const chExt = xfrm ? getDirectChild(xfrm, 'chExt') : null;

      let childScaleX = scaleX;
      let childScaleY = scaleY;
      let childOffX = offsetX;
      let childOffY = offsetY;

      if (off && ext && chOff && chExt) {
        const gx = Number(off.getAttribute('x') || 0) * scaleX + offsetX;
        const gy = Number(off.getAttribute('y') || 0) * scaleY + offsetY;
        const gw = Number(ext.getAttribute('cx') || 1) * scaleX;
        const gh = Number(ext.getAttribute('cy') || 1) * scaleY;
        const cx0 = Number(chOff.getAttribute('x') || 0);
        const cy0 = Number(chOff.getAttribute('y') || 0);
        const cw = Math.max(1, Number(chExt.getAttribute('cx') || 1));
        const ch = Math.max(1, Number(chExt.getAttribute('cy') || 1));
        childScaleX = gw / cw;
        childScaleY = gh / ch;
        childOffX = gx - cx0 * childScaleX;
        childOffY = gy - cy0 * childScaleY;
      }

      collectSceneNodes(
        Array.from(node.children),
        childScaleX,
        childScaleY,
        theme,
        slideTextFallback,
        placeholders,
        slideCx,
        slideCy,
        canvasW,
        canvasH,
        childOffX,
        childOffY,
        shapesOut,
        tablesOut,
      );
    } else if (node.localName === 'graphicFrame') {
      const xfrm = getDirectChild(node, 'xfrm');
      const rectPx = parseXfrm(xfrm, scaleX, scaleY, offsetX, offsetY);
      const tbl = getElementsByLocalName(node, 'tbl')[0];
      if (!rectPx || !tbl) continue;

      const xEmu = Math.round(rectPx.x * pxToEmuX);
      const yEmu = Math.round(rectPx.y * pxToEmuY);
      const wEmu = Math.round(rectPx.w * pxToEmuX);
      const hEmu = Math.round(rectPx.h * pxToEmuY);

      const tblGrid = getDirectChild(tbl, 'tblGrid');
      const gridCols = tblGrid ? getDirectChildren(tblGrid, 'gridCol') : [];
      const colWidthsRaw = gridCols.map((c) => Number(c.getAttribute('w') || 1));
      const totalColW = colWidthsRaw.reduce((a, b) => a + b, 0) || 1;
      const colWidthsEmu = colWidthsRaw.map((w) => Math.round((w / totalColW) * wEmu));

      const trNodes = getDirectChildren(tbl, 'tr');
      const rowHeightsRaw = trNodes.map((r) => Number(r.getAttribute('h') || 1));
      const totalRowH = rowHeightsRaw.reduce((a, b) => a + b, 0) || 1;
      const rows = trNodes.map((tr, rIdx) => {
        const heightEmu = Math.round((rowHeightsRaw[rIdx] / totalRowH) * hEmu);
        const cells = getDirectChildren(tr, 'tc').map((tc) => {
          const tcPr = getDirectChild(tc, 'tcPr');
          const fillColor = parseColorFromFill(tcPr, theme);
          const cellFallback = fillColor && isDarkHex(fillColor) ? '#FFFFFF' : '#111827';
          const paragraphs = extractParagraphsFromTxBody(
            getDirectChild(tc, 'txBody'),
            theme,
            cellFallback,
            12,
            'left',
          );
          return {
            fillHex: fillColor ? fillColor.replace('#', '') : null,
            paragraphs,
          };
        });
        return { heightEmu, cells };
      });

      tablesOut.push({ xEmu, yEmu, wEmu, hEmu, colWidthsEmu, rows });
    }
  }
}

export async function extractPptxSceneSlides(
  file: File,
): Promise<PptxSceneResult> {
  const buffer = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(buffer);
  const presEntry = zip.file('ppt/presentation.xml');
  if (!presEntry) throw new Error('Invalid .pptx file (missing presentation.xml)');

  const presDoc = parseXml(await presEntry.async('text'));
  const presRels = await parseRels(zip, 'ppt/presentation.xml');
  const theme = await parseTheme(zip);

  const sldSz = getElementsByLocalName(presDoc, 'sldSz')[0];
  const slideCxEmu = Number(sldSz?.getAttribute('cx') || 12192000);
  const slideCyEmu = Number(sldSz?.getAttribute('cy') || 6858000);

  const canvasW = 1600;
  const canvasH = Math.max(600, Math.round((canvasW * slideCyEmu) / slideCxEmu));
  const scaleX = canvasW / slideCxEmu;
  const scaleY = canvasH / slideCyEmu;
  const ptToPx = canvasW / ((slideCxEmu / EMU_PER_INCH) * 72);

  const sldIds = getElementsByLocalName(presDoc, 'sldId');
  const slidePaths: string[] = [];
  for (const el of sldIds) {
    const rId =
      el.getAttribute('r:id') ||
      el.getAttributeNS(
        'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
        'id',
      );
    if (rId && presRels[rId]) slidePaths.push(presRels[rId]);
  }
  if (slidePaths.length === 0) {
    const fallback = Object.keys(zip.files)
      .filter((p) => /^ppt\/slides\/slide\d+\.xml$/.test(p))
      .sort((a, b) => Number(a.match(/(\d+)/)?.[1] || 0) - Number(b.match(/(\d+)/)?.[1] || 0));
    slidePaths.push(...fallback);
  }

  const slides: PptxSceneSlide[] = [];

  for (let i = 0; i < slidePaths.length; i++) {
    const slidePath = slidePaths[i];
    const slideFile = zip.file(slidePath);
    if (!slideFile) continue;

    const slideDoc = parseXml(await slideFile.async('text'));
    const slideRels = await parseRels(zip, slidePath);

    const layoutPath = Object.values(slideRels).find((p) =>
      p.includes('slideLayouts/slideLayout'),
    );
    const layoutFile = layoutPath ? zip.file(layoutPath) : null;
    const layoutDoc = layoutFile ? parseXml(await layoutFile.async('text')) : null;
    const layoutRels = layoutPath ? await parseRels(zip, layoutPath) : {};

    const masterPath = Object.values(layoutRels).find((p) =>
      p.includes('slideMasters/slideMaster'),
    );
    const masterFile = masterPath ? zip.file(masterPath) : null;
    const masterDoc = masterFile ? parseXml(await masterFile.async('text')) : null;
    const masterRels = masterPath ? await parseRels(zip, masterPath) : {};

    const placeholders = new Map<string, PlaceholderTemplate>();
    extractPlaceholdersFromDoc(masterDoc, scaleX, scaleY, theme, placeholders);
    extractPlaceholdersFromDoc(layoutDoc, scaleX, scaleY, theme, placeholders);

    const canvas = document.createElement('canvas');
    canvas.width = canvasW;
    canvas.height = canvasH;
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvasW, canvasH);

    const bgHex =
      (await applyBackgroundFromDoc(slideDoc, slideRels, zip, ctx, canvasW, canvasH, theme)) ||
      (await applyBackgroundFromDoc(layoutDoc, layoutRels, zip, ctx, canvasW, canvasH, theme)) ||
      (await applyBackgroundFromDoc(masterDoc, masterRels, zip, ctx, canvasW, canvasH, theme)) ||
      '#FFFFFF';
    const fallbackTextColor = isDarkHex(bgHex) ? '#FFFFFF' : '#111827';

    const slideShowMaster = slideDoc.documentElement.getAttribute('showMasterSp') !== '0';
    const layoutShowMaster = layoutDoc?.documentElement.getAttribute('showMasterSp') !== '0';

    if (slideShowMaster && layoutShowMaster && masterDoc) {
      const mCsld = getElementsByLocalName(masterDoc, 'cSld')[0];
      const mTree = mCsld ? getDirectChild(mCsld, 'spTree') : null;
      if (mTree) {
        await renderNodeList(
          Array.from(mTree.children),
          ctx,
          zip,
          masterRels,
          scaleX,
          scaleY,
          ptToPx,
          theme,
          fallbackTextColor,
          placeholders,
          canvasW,
          canvasH,
          true,
          0,
          0,
          false,
        );
      }
    }

    if (slideShowMaster && layoutDoc) {
      const lCsld = getElementsByLocalName(layoutDoc, 'cSld')[0];
      const lTree = lCsld ? getDirectChild(lCsld, 'spTree') : null;
      if (lTree) {
        await renderNodeList(
          Array.from(lTree.children),
          ctx,
          zip,
          layoutRels,
          scaleX,
          scaleY,
          ptToPx,
          theme,
          fallbackTextColor,
          placeholders,
          canvasW,
          canvasH,
          true,
          0,
          0,
          false,
        );
      }
    }

    const cSld = getElementsByLocalName(slideDoc, 'cSld')[0];
    const spTree = cSld ? getDirectChild(cSld, 'spTree') : null;
    const shapes: PptxEditableShape[] = [];
    const tables: PptxEditableTable[] = [];

    if (spTree) {
      await renderNodeList(
        Array.from(spTree.children),
        ctx,
        zip,
        slideRels,
        scaleX,
        scaleY,
        ptToPx,
        theme,
        fallbackTextColor,
        placeholders,
        canvasW,
        canvasH,
        false,
        0,
        0,
        false,
      );

      collectSceneNodes(
        Array.from(spTree.children),
        scaleX,
        scaleY,
        theme,
        fallbackTextColor,
        placeholders,
        slideCxEmu,
        slideCyEmu,
        canvasW,
        canvasH,
        0,
        0,
        shapes,
        tables,
      );
    }

    slides.push({
      slideNumber: i + 1,
      backgroundDataUrl: canvas.toDataURL('image/jpeg', 0.94),
      shapes,
      tables,
    });
  }

  return { slideCxEmu, slideCyEmu, slides };
}

