import { DEFAULT_EXTRA_TEXT_STYLE, type ExtraTextStyle } from './coverStore';

const ALLOWED_TAGS = new Set([
  'P',
  'DIV',
  'BR',
  'SPAN',
  'B',
  'STRONG',
  'I',
  'EM',
  'U',
  'S',
  'STRIKE',
  'DEL',
  'SUB',
  'SUP',
  'FONT',
  'UL',
  'OL',
  'LI',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'BLOCKQUOTE',
  'HR',
]);

const ALLOWED_CSS_PROPS = new Set([
  'color',
  'background-color',
  'font-family',
  'font-size',
  'font-weight',
  'font-style',
  'text-decoration',
  'text-decoration-line',
  'text-align',
  'line-height',
  'letter-spacing',
  'margin',
  'margin-left',
  'margin-right',
  'margin-top',
  'margin-bottom',
  'padding-left',
  'list-style-type',
  'text-indent',
]);

function sanitizeInlineStyle(styleAttr: string): string {
  if (!styleAttr) return '';
  const cleaned: string[] = [];
  for (const decl of styleAttr.split(';')) {
    const colonIdx = decl.indexOf(':');
    if (colonIdx === -1) continue;
    const prop = decl.slice(0, colonIdx).trim().toLowerCase();
    const val = decl.slice(colonIdx + 1).trim();
    if (!ALLOWED_CSS_PROPS.has(prop) || !val) continue;
    if (/url\s*\(|expression\s*\(|javascript:/i.test(val)) continue;
    cleaned.push(`${prop}: ${val}`);
  }
  return cleaned.join('; ');
}

function sanitizeNode(node: Node, doc: Document): Node | null {
  if (node.nodeType === Node.TEXT_NODE) {
    return doc.createTextNode(node.textContent ?? '');
  }
  if (node.nodeType !== Node.ELEMENT_NODE) {
    return null;
  }

  const el = node as HTMLElement;
  const tag = el.tagName.toUpperCase();
  if (
    tag === 'SCRIPT' ||
    tag === 'STYLE' ||
    tag === 'IFRAME' ||
    tag === 'OBJECT' ||
    tag === 'EMBED' ||
    tag === 'LINK' ||
    tag === 'META'
  ) {
    return null;
  }

  if (!ALLOWED_TAGS.has(tag)) {
    const frag = doc.createDocumentFragment();
    for (const child of Array.from(el.childNodes)) {
      const safeChild = sanitizeNode(child, doc);
      if (safeChild) frag.appendChild(safeChild);
    }
    return frag;
  }

  // Convert legacy <font> tags to clean <span style="...">
  if (tag === 'FONT') {
    const span = doc.createElement('span');
    const face = el.getAttribute('face');
    const color = el.getAttribute('color');
    const size = el.getAttribute('size');
    const existingStyle = sanitizeInlineStyle(el.getAttribute('style') || '');
    const parts: string[] = existingStyle ? [existingStyle] : [];
    if (face) parts.push(`font-family: ${face}`);
    if (color) parts.push(`color: ${color}`);
    if (size) {
      const sizePtMap: Record<string, string> = {
        '1': '8pt',
        '2': '10pt',
        '3': '12pt',
        '4': '14pt',
        '5': '18pt',
        '6': '24pt',
        '7': '32pt',
      };
      if (sizePtMap[size]) parts.push(`font-size: ${sizePtMap[size]}`);
    }
    if (parts.length) span.setAttribute('style', parts.join('; '));
    for (const child of Array.from(el.childNodes)) {
      const safeChild = sanitizeNode(child, doc);
      if (safeChild) span.appendChild(safeChild);
    }
    return span;
  }

  const cleanEl = doc.createElement(tag.toLowerCase());
  const safeStyle = sanitizeInlineStyle(el.getAttribute('style') || '');
  if (safeStyle) cleanEl.setAttribute('style', safeStyle);

  if (tag === 'OL') {
    const startAttr = el.getAttribute('start');
    if (startAttr && /^\d+$/.test(startAttr)) {
      cleanEl.setAttribute('start', startAttr);
    }
    const typeAttr = el.getAttribute('type');
    if (typeAttr && /^(1|a|A|i|I)$/.test(typeAttr)) {
      cleanEl.setAttribute('type', typeAttr);
    }
    const listGroup = el.getAttribute('data-list-group');
    if (listGroup && /^[a-zA-Z0-9_-]+$/.test(listGroup)) {
      cleanEl.setAttribute('data-list-group', listGroup);
    }
  }

  if (tag === 'UL') {
    const listGroup = el.getAttribute('data-list-group');
    if (listGroup && /^[a-zA-Z0-9_-]+$/.test(listGroup)) {
      cleanEl.setAttribute('data-list-group', listGroup);
    }
  }

  for (const child of Array.from(el.childNodes)) {
    const safeChild = sanitizeNode(child, doc);
    if (safeChild) cleanEl.appendChild(safeChild);
  }
  return cleanEl;
}

export function sanitizeRichHtml(html: string): string {
  if (!html || typeof DOMParser === 'undefined') return '';
  const parser = new DOMParser();
  const parsed = parser.parseFromString(`<div>${html}</div>`, 'text/html');
  const root = parsed.body.firstElementChild;
  if (!root) return '';

  const out = document.createElement('div');
  for (const child of Array.from(root.childNodes)) {
    const safe = sanitizeNode(child, document);
    if (safe) out.appendChild(safe);
  }
  return out.innerHTML;
}

export function plainTextToHtml(plainText: string): string {
  const normalized = (plainText || '').replace(/\r\n/g, '\n');
  if (!normalized.trim()) return '';
  const escape = (str: string) =>
    str
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  const paras = normalized.split(/\n{2,}/);
  return paras
    .map((para) => {
      const lines = para.split('\n').map(escape).join('<br>');
      return `<p>${lines || '<br>'}</p>`;
    })
    .join('');
}

const A4_TEXT_CONTENT_WIDTH = 634; // 794px - 80px*2
const A4_TEXT_MAX_HEIGHT = 948; // 1123 - 90 - 80 - safety

const BLOCK_TAGS = new Set([
  'P',
  'DIV',
  'UL',
  'OL',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'BLOCKQUOTE',
  'HR',
]);

function extractTopLevelBlocks(sanitizedHtml: string): HTMLElement[] {
  const wrapper = document.createElement('div');
  wrapper.innerHTML = sanitizedHtml;

  const blocks: HTMLElement[] = [];
  let inlineBuffer: Node[] = [];

  const flushInline = () => {
    const hasMeaningful = inlineBuffer.some(
      (n) =>
        (n.nodeType === Node.TEXT_NODE && (n.textContent || '').trim().length > 0) ||
        n.nodeType === Node.ELEMENT_NODE,
    );
    if (hasMeaningful) {
      const p = document.createElement('p');
      for (const n of inlineBuffer) p.appendChild(n);
      blocks.push(p);
    }
    inlineBuffer = [];
  };

  for (const child of Array.from(wrapper.childNodes)) {
    if (
      child.nodeType === Node.ELEMENT_NODE &&
      BLOCK_TAGS.has((child as HTMLElement).tagName.toUpperCase())
    ) {
      flushInline();
      blocks.push(child as HTMLElement);
    } else {
      inlineBuffer.push(child);
    }
  }
  flushInline();
  return blocks;
}

export function splitRichHtmlPages(
  rawHtml: string,
  plainText: string,
  style: ExtraTextStyle = DEFAULT_EXTRA_TEXT_STYLE,
): string[] {
  const cleanText = (plainText || '').trim();
  const sanitized = sanitizeRichHtml(rawHtml);
  const tempCheck =
    typeof document !== 'undefined' ? document.createElement('div') : null;
  if (tempCheck) tempCheck.innerHTML = sanitized;
  const htmlTextLen = tempCheck ? (tempCheck.textContent || '').trim().length : 0;

  const effectiveHtml =
    htmlTextLen > 0 ? sanitized : cleanText ? plainTextToHtml(plainText) : '';
  if (!effectiveHtml) return [];

  if (typeof document === 'undefined' || !document.body) {
    return [effectiveHtml];
  }

  const blocks = extractTopLevelBlocks(effectiveHtml);
  if (!blocks.length) return [];

  // Create hidden measurement box styled identically to .text-doc-page > .rich-doc-content
  const measureHost = document.createElement('div');
  measureHost.className = 'rich-doc-content';
  measureHost.style.position = 'fixed';
  measureHost.style.left = '-10000px';
  measureHost.style.top = '0';
  measureHost.style.width = `${A4_TEXT_CONTENT_WIDTH}px`;
  measureHost.style.fontFamily = style.fontFamily;
  measureHost.style.fontSize = `${style.fontSizePt}pt`;
  measureHost.style.lineHeight = String(style.lineHeight);
  measureHost.style.letterSpacing = `${style.letterSpacingPx}px`;
  measureHost.style.setProperty('--doc-para-gap', `${style.paragraphGapPx}px`);
  measureHost.style.visibility = 'hidden';
  measureHost.style.pointerEvents = 'none';
  document.body.appendChild(measureHost);

  const pages: string[] = [];
  let listGroupCounter = 1;

  const flushPage = () => {
    if (measureHost.childNodes.length > 0) {
      pages.push(measureHost.innerHTML);
      measureHost.innerHTML = '';
    }
  };

  try {
    for (const block of blocks) {
      const clone = block.cloneNode(true) as HTMLElement;
      measureHost.appendChild(clone);

      if (measureHost.scrollHeight <= A4_TEXT_MAX_HEIGHT) {
        continue;
      }

      // It overflowed
      measureHost.removeChild(clone);
      const tag = clone.tagName.toUpperCase();

      if ((tag === 'OL' || tag === 'UL') && clone.children.length > 1) {
        const groupId = clone.getAttribute('data-list-group') || `lg-${listGroupCounter++}`;
        const items = Array.from(clone.children);
        const baseStart = parseInt(clone.getAttribute('start') || '1', 10) || 1;
        let currentStart = baseStart;

        let activeList = clone.cloneNode(false) as HTMLElement;
        activeList.setAttribute('data-list-group', groupId);
        if (tag === 'OL' && currentStart > 1) {
          activeList.setAttribute('start', String(currentStart));
        }
        measureHost.appendChild(activeList);

        for (let i = 0; i < items.length; i++) {
          const liClone = items[i].cloneNode(true) as HTMLElement;
          activeList.appendChild(liClone);

          if (measureHost.scrollHeight > A4_TEXT_MAX_HEIGHT) {
            if (activeList.children.length === 1 && measureHost.children.length === 1) {
              // Single huge item on empty page — leave it
              currentStart += 1;
              flushPage();
              if (i < items.length - 1) {
                activeList = clone.cloneNode(false) as HTMLElement;
                activeList.setAttribute('data-list-group', groupId);
                if (tag === 'OL') {
                  activeList.setAttribute('start', String(currentStart));
                }
                measureHost.appendChild(activeList);
              }
            } else {
              activeList.removeChild(liClone);
              if (activeList.children.length === 0) {
                measureHost.removeChild(activeList);
              }
              flushPage();
              activeList = clone.cloneNode(false) as HTMLElement;
              activeList.setAttribute('data-list-group', groupId);
              if (tag === 'OL') {
                activeList.setAttribute('start', String(currentStart));
              }
              activeList.appendChild(liClone);
              measureHost.appendChild(activeList);
              currentStart += 1;
            }
          } else {
            currentStart += 1;
          }
        }
      } else if (
        (tag === 'P' || tag === 'DIV') &&
        clone.children.length === 0 &&
        (clone.textContent || '').length > 250
      ) {
        // Long plain-text paragraph: flush current page first if non-empty, then split words cleanly
        if (measureHost.children.length > 0) {
          flushPage();
          measureHost.appendChild(clone);
          if (measureHost.scrollHeight <= A4_TEXT_MAX_HEIGHT) {
            continue;
          }
          measureHost.removeChild(clone);
        }

        const words = (clone.textContent || '').split(/(\s+)/);
        let chunkEl = clone.cloneNode(false) as HTMLElement;
        measureHost.appendChild(chunkEl);
        for (const token of words) {
          chunkEl.textContent = (chunkEl.textContent || '') + token;
          if (measureHost.scrollHeight > A4_TEXT_MAX_HEIGHT && (chunkEl.textContent || '').length > token.length) {
            chunkEl.textContent = (chunkEl.textContent || '').slice(
              0,
              (chunkEl.textContent || '').length - token.length,
            );
            flushPage();
            chunkEl = clone.cloneNode(false) as HTMLElement;
            chunkEl.textContent = token.trimStart();
            measureHost.appendChild(chunkEl);
          }
        }
      } else {
        if (measureHost.children.length > 0) {
          flushPage();
        }
        measureHost.appendChild(clone);
      }
    }

    flushPage();
  } finally {
    document.body.removeChild(measureHost);
  }

  return pages.length > 0 ? pages : [effectiveHtml];
}
