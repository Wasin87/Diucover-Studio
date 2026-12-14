import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  ChevronDown,
  Highlighter,
  IndentDecrease,
  IndentIncrease,
  Italic,
  List,
  ListOrdered,
  Palette,
  Redo2,
  RemoveFormatting,
  Strikethrough,
  Type,
  Underline,
  Undo2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ExtraTextStyle } from '../lib/coverStore';
import { sanitizeRichHtml } from '../lib/richTextUtils';

export interface RichTextEditorProps {
  plainText: string;
  html: string;
  docStyle: ExtraTextStyle;
  onContentChange: (plainText: string, html: string) => void;
  onStyleChange: (partial: Partial<ExtraTextStyle>) => void;
}

const FONT_FAMILIES = [
  { label: 'Times New Roman', value: "'Times New Roman', Times, serif" },
  { label: 'Calibri', value: 'Calibri, Arial, sans-serif' },
  { label: 'Arial', value: 'Arial, Helvetica, sans-serif' },
  { label: 'Georgia', value: 'Georgia, serif' },
  { label: 'Verdana', value: 'Verdana, Geneva, sans-serif' },
  { label: 'Courier New', value: "'Courier New', Courier, monospace" },
];

const FONT_SIZES_PT = [10, 11, 12, 14, 16, 18, 20, 24, 28, 32];

const LINE_HEIGHTS = [1.0, 1.15, 1.5, 1.8, 2.0, 2.5];

const LETTER_SPACINGS = [
  { label: 'Tight', value: -0.3 },
  { label: 'Normal', value: 0 },
  { label: 'Wide', value: 0.6 },
  { label: 'Extra Wide', value: 1.3 },
];

const PARAGRAPH_GAPS = [
  { label: 'Compact', value: 4 },
  { label: 'Normal', value: 10 },
  { label: 'Relaxed', value: 16 },
  { label: 'Double', value: 24 },
];

const TEXT_COLORS = [
  '#0f172b',
  '#000000',
  '#334155',
  '#166534',
  '#1d4ed8',
  '#7c3aed',
  '#b91c1c',
  '#c2410c',
  '#a16207',
  '#0f766e',
];

const HIGHLIGHT_COLORS = [
  { label: 'None', value: 'transparent' },
  { label: 'Yellow', value: '#fef08a' },
  { label: 'Lime', value: '#d9f99d' },
  { label: 'Sky Blue', value: '#bae6fd' },
  { label: 'Rose Pink', value: '#fecdd3' },
  { label: 'Peach', value: '#fed7aa' },
  { label: 'Lavender', value: '#e9d5ff' },
];

type ListStyleOption =
  | 'disc'
  | 'decimal'
  | 'upper-roman'
  | 'lower-roman'
  | 'upper-alpha'
  | 'lower-alpha';

export function RichTextEditor({
  plainText,
  html,
  docStyle,
  onContentChange,
  onStyleChange,
}: RichTextEditorProps) {
  const editorRef = useRef<HTMLDivElement>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const internalUpdateRef = useRef(false);

  const [activePopover, setActivePopover] = useState<
    'color' | 'highlight' | 'spacing' | 'case' | null
  >(null);
  const [selectionFontPt, setSelectionFontPt] = useState<number>(docStyle.fontSizePt);
  const [selectionFontFamily, setSelectionFontFamily] = useState<string>(docStyle.fontFamily);
  const [selectionColor, setSelectionColor] = useState<string>('#0f172b');
  const [activeFormats, setActiveFormats] = useState({
    bold: false,
    italic: false,
    underline: false,
    strike: false,
    align: 'left' as 'left' | 'center' | 'right' | 'justify',
    listType: '' as ListStyleOption | '',
  });

  // Sync external initial value cleanly without breaking cursor during typing
  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    if (internalUpdateRef.current) {
      internalUpdateRef.current = false;
      return;
    }
    const target = html || (plainText ? `<p>${plainText.replace(/\n/g, '<br>')}</p>` : '');
    if (el.innerHTML !== target) {
      el.innerHTML = target;
    }
  }, [html, plainText]);

  // Close popovers when clicking outside
  useEffect(() => {
    if (!activePopover) return;
    const handleDocClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest('[data-editor-popover]')) {
        setActivePopover(null);
      }
    };
    document.addEventListener('mousedown', handleDocClick);
    return () => document.removeEventListener('mousedown', handleDocClick);
  }, [activePopover]);

  const emitChange = useCallback(() => {
    const el = editorRef.current;
    if (!el) return;
    internalUpdateRef.current = true;
    const rawText = (el.innerText || el.textContent || '').replace(/\u200B/g, '');
    const cleanText = rawText.trim().length === 0 ? '' : rawText;
    const cleanHtml = cleanText ? sanitizeRichHtml(el.innerHTML) : '';
    onContentChange(cleanText, cleanHtml);
  }, [onContentChange]);

  const saveSelection = useCallback(() => {
    const el = editorRef.current;
    const sel = window.getSelection();
    if (!el || !sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    if (el.contains(range.commonAncestorContainer)) {
      savedRangeRef.current = range.cloneRange();
    }
  }, []);

  const restoreSelection = useCallback(() => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    const sel = window.getSelection();
    if (!sel) return;
    if (savedRangeRef.current && el.contains(savedRangeRef.current.commonAncestorContainer)) {
      sel.removeAllRanges();
      sel.addRange(savedRangeRef.current);
    }
  }, []);

  const updateToolbarState = useCallback(() => {
    const el = editorRef.current;
    const sel = window.getSelection();
    if (!el || !sel || sel.rangeCount === 0) return;
    const anchor = sel.anchorNode;
    if (!anchor || !el.contains(anchor)) return;

    saveSelection();

    const align: 'left' | 'center' | 'right' | 'justify' =
      document.queryCommandState('justifyCenter')
        ? 'center'
        : document.queryCommandState('justifyRight')
          ? 'right'
          : document.queryCommandState('justifyFull')
            ? 'justify'
            : 'left';

    const anchorEl =
      anchor.nodeType === Node.ELEMENT_NODE
        ? (anchor as HTMLElement)
        : anchor.parentElement;

    let listType: ListStyleOption | '' = '';
    const closestList = anchorEl?.closest('ol, ul') as HTMLElement | null;
    if (closestList && el.contains(closestList)) {
      if (closestList.tagName === 'UL') {
        listType = 'disc';
      } else {
        const inlineListType = closestList.style.listStyleType as ListStyleOption;
        listType = inlineListType || 'decimal';
      }
    }

    if (anchorEl) {
      const computed = window.getComputedStyle(anchorEl);
      const px = parseFloat(computed.fontSize);
      if (!Number.isNaN(px) && px > 0) {
        const pt = Math.round((px * 72) / 96);
        setSelectionFontPt(pt);
      }
      if (computed.fontFamily) {
        const matched = FONT_FAMILIES.find((f) =>
          computed.fontFamily.toLowerCase().includes(f.label.toLowerCase()),
        );
        if (matched) setSelectionFontFamily(matched.value);
      }
    }

    setActiveFormats({
      bold: document.queryCommandState('bold'),
      italic: document.queryCommandState('italic'),
      underline: document.queryCommandState('underline'),
      strike: document.queryCommandState('strikeThrough'),
      align,
      listType,
    });
  }, [saveSelection]);

  const execCmd = (command: string, value?: string) => {
    restoreSelection();
    document.execCommand('styleWithCSS', false, 'true');
    document.execCommand(command, false, value);
    emitChange();
    updateToolbarState();
  };

  const applyInlineStyleToSelection = (cssProp: 'fontSize' | 'fontFamily' | 'letterSpacing', value: string) => {
    restoreSelection();
    const el = editorRef.current;
    const sel = window.getSelection();
    if (!el || !sel || sel.rangeCount === 0 || sel.getRangeAt(0).collapsed) {
      return false;
    }

    // Use execCommand fontSize sentinel so multi-block selections stay intact inside native undo stack
    document.execCommand('styleWithCSS', false, 'false');
    document.execCommand('fontSize', false, '7');
    const fonts = Array.from(el.querySelectorAll('font[size="7"]'));
    for (const fontNode of fonts) {
      const span = document.createElement('span');
      span.style[cssProp] = value;
      while (fontNode.firstChild) {
        span.appendChild(fontNode.firstChild);
      }
      fontNode.parentNode?.replaceChild(span, fontNode);
    }
    emitChange();
    updateToolbarState();
    return true;
  };

  const handleFontFamilyChange = (family: string) => {
    setSelectionFontFamily(family);
    const applied = applyInlineStyleToSelection('fontFamily', family);
    if (!applied) {
      onStyleChange({ fontFamily: family });
    }
  };

  const handleFontSizeChange = (pt: number) => {
    const clamped = Math.min(36, Math.max(8, pt));
    setSelectionFontPt(clamped);
    const applied = applyInlineStyleToSelection('fontSize', `${clamped}pt`);
    if (!applied) {
      onStyleChange({ fontSizePt: clamped });
    }
  };

  const handleApplyColor = (hex: string) => {
    setSelectionColor(hex);
    execCmd('foreColor', hex);
    setActivePopover(null);
  };

  const handleApplyHighlight = (hex: string) => {
    restoreSelection();
    document.execCommand('styleWithCSS', false, 'true');
    document.execCommand('hiliteColor', false, hex);
    emitChange();
    updateToolbarState();
    setActivePopover(null);
  };

  const handleListToggle = (styleType: ListStyleOption) => {
    restoreSelection();
    const el = editorRef.current;
    const sel = window.getSelection();
    if (!el || !sel) return;

    if (styleType === 'disc') {
      document.execCommand('insertUnorderedList');
      emitChange();
      updateToolbarState();
      return;
    }

    const anchorNode = sel.anchorNode;
    const anchorEl =
      anchorNode?.nodeType === Node.ELEMENT_NODE
        ? (anchorNode as HTMLElement)
        : anchorNode?.parentElement;
    const currentOl = anchorEl?.closest('ol') as HTMLOListElement | null;

    if (currentOl && el.contains(currentOl)) {
      const currentType = (currentOl.style.listStyleType || 'decimal') as ListStyleOption;
      if (currentType === styleType) {
        // Toggle list off
        document.execCommand('insertOrderedList');
      } else {
        // Switch existing list marker style (e.g. 1,2,3 -> I,II,III -> i,ii,iii)
        currentOl.style.listStyleType = styleType;
      }
    } else {
      document.execCommand('insertOrderedList');
      const nextSel = window.getSelection();
      const nextAnchor = nextSel?.anchorNode;
      const nextEl =
        nextAnchor?.nodeType === Node.ELEMENT_NODE
          ? (nextAnchor as HTMLElement)
          : nextAnchor?.parentElement;
      const newOl = nextEl?.closest('ol') as HTMLOListElement | null;
      if (newOl && el.contains(newOl)) {
        newOl.style.listStyleType = styleType;
      }
    }

    emitChange();
    updateToolbarState();
  };

  const handleTransformCase = (mode: 'upper' | 'lower' | 'title') => {
    restoreSelection();
    const el = editorRef.current;
    const sel = window.getSelection();
    if (!el || !sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    if (range.collapsed || !el.contains(range.commonAncestorContainer)) {
      setActivePopover(null);
      return;
    }

    const transformText = (str: string) => {
      if (mode === 'upper') return str.toUpperCase();
      if (mode === 'lower') return str.toLowerCase();
      return str.replace(/\b\w+/g, (w) => w[0].toUpperCase() + w.slice(1).toLowerCase());
    };

    const walker = document.createTreeWalker(
      range.commonAncestorContainer,
      NodeFilter.SHOW_TEXT,
    );
    const nodes: Text[] = [];
    if (range.commonAncestorContainer.nodeType === Node.TEXT_NODE) {
      nodes.push(range.commonAncestorContainer as Text);
    } else {
      let current = walker.nextNode();
      while (current) {
        if (range.intersectsNode(current)) nodes.push(current as Text);
        current = walker.nextNode();
      }
    }

    for (const txtNode of nodes) {
      const value = txtNode.nodeValue || '';
      const start = txtNode === range.startContainer ? range.startOffset : 0;
      const end = txtNode === range.endContainer ? range.endOffset : value.length;
      if (end > start) {
        txtNode.nodeValue =
          value.slice(0, start) + transformText(value.slice(start, end)) + value.slice(end);
      }
    }

    emitChange();
    updateToolbarState();
    setActivePopover(null);
  };

  const handleParagraphLineSpacing = (lh: number) => {
    restoreSelection();
    const el = editorRef.current;
    const sel = window.getSelection();
    if (el && sel && sel.rangeCount > 0 && !sel.getRangeAt(0).collapsed) {
      const range = sel.getRangeAt(0);
      const blocks = Array.from(el.querySelectorAll('p, div, li, h1, h2, h3, blockquote'));
      let touched = false;
      for (const blk of blocks) {
        if (range.intersectsNode(blk)) {
          (blk as HTMLElement).style.lineHeight = String(lh);
          touched = true;
        }
      }
      if (touched) {
        emitChange();
        return;
      }
    }
    onStyleChange({ lineHeight: lh });
  };

  const wordCount = useMemo(() => {
    const trimmed = plainText.trim();
    if (!trimmed) return 0;
    return trimmed.split(/\s+/).length;
  }, [plainText]);

  const charCount = plainText.length;

  const btnCls = (active = false) =>
    `inline-flex items-center justify-center h-7 min-w-[26px] sm:min-w-[28px] px-1.5 rounded-md text-[11px] sm:text-xs font-semibold transition border ${
      active
        ? 'bg-[#166534] dark:bg-[#84CC16] text-white dark:text-black border-[#166534] dark:border-[#84CC16] shadow-xs'
        : 'bg-white dark:bg-neutral-800 text-gray-700 dark:text-white border-gray-200 dark:border-neutral-700 hover:bg-[#ECFCCB] dark:hover:bg-neutral-700 hover:text-[#166534] dark:hover:text-[#A3E635] hover:border-[#A3E635] dark:hover:border-[#84CC16]'
    }`;

  return (
    <div className="mb-3 sm:mb-4 rounded-xl sm:rounded-2xl border border-[#A3E635] dark:border-[#84CC16]/70 bg-white dark:bg-neutral-950 shadow-sm overflow-hidden">
      {/* Header label bar */}
      <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2 px-3 sm:px-4 py-1.5 sm:py-2 bg-gradient-to-r from-[#F7FEE7] to-[#ECFCCB]/70 dark:from-neutral-900 dark:to-neutral-900 border-b border-[#A3E635]/50 dark:border-[#84CC16]/30">
        <div className="flex items-center gap-2">
          <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-[#166534] dark:text-[#A3E635]">
            Long Text — Document Editor
          </span>
        </div>
        <span className="hidden sm:inline text-[11px] text-[#65A30D] dark:text-white/75 font-medium">
          Added cleanly as formatted A4 pages after cover
        </span>
      </div>

      {/* Word-style Formatting Toolbar */}
      <div className="px-2 sm:px-3 py-1.5 sm:py-2 bg-gray-50/90 dark:bg-neutral-900 border-b border-gray-200 dark:border-neutral-800 space-y-1.5">
        {/* Row 1: History, Font Family, Font Size, Basic Formatting, Colors */}
        <div className="flex flex-wrap items-center gap-1 sm:gap-1.5">
          {/* Undo / Redo */}
          <div className="flex items-center gap-1 pr-1.5 border-r border-gray-200 dark:border-neutral-700">
            <button
              type="button"
              title="Undo"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execCmd('undo')}
              className={btnCls()}
            >
              <Undo2 size={14} />
            </button>
            <button
              type="button"
              title="Redo"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execCmd('redo')}
              className={btnCls()}
            >
              <Redo2 size={14} />
            </button>
          </div>

          {/* Font Family */}
          <select
            aria-label="Font family"
            title="Font family (select text or change document default)"
            value={selectionFontFamily}
            onChange={(e) => handleFontFamilyChange(e.target.value)}
            className="h-7 rounded-md border border-gray-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-1.5 sm:px-2 text-[11px] sm:text-xs font-medium text-gray-800 dark:text-white outline-none focus:border-[#65a30d] dark:focus:border-[#84CC16] max-w-[112px] sm:max-w-[138px]"
          >
            {FONT_FAMILIES.map((f) => (
              <option key={f.label} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>

          {/* Font Size + Quick A- / A+ */}
          <div className="flex items-center gap-0.5 pr-1.5 border-r border-gray-200 dark:border-neutral-700">
            <select
              aria-label="Font size in points"
              title="Font size"
              value={FONT_SIZES_PT.includes(selectionFontPt) ? selectionFontPt : docStyle.fontSizePt}
              onChange={(e) => handleFontSizeChange(Number(e.target.value))}
              className="h-7 rounded-md border border-gray-200 dark:border-neutral-700 bg-white dark:bg-neutral-800 px-1.5 text-xs font-medium text-gray-800 dark:text-white outline-none focus:border-[#65a30d] dark:focus:border-[#84CC16]"
            >
              {FONT_SIZES_PT.map((pt) => (
                <option key={pt} value={pt}>
                  {pt}pt
                </option>
              ))}
            </select>
            <button
              type="button"
              title="Decrease Font Size"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleFontSizeChange(selectionFontPt - 1)}
              className={btnCls()}
            >
              A-
            </button>
            <button
              type="button"
              title="Increase Font Size"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleFontSizeChange(selectionFontPt + 1)}
              className={btnCls()}
            >
              A+
            </button>
          </div>

          {/* Bold, Italic, Underline, Strikethrough */}
          <div className="flex items-center gap-1 pr-1.5 border-r border-gray-200 dark:border-neutral-700">
            <button
              type="button"
              title="Bold (Ctrl+B)"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execCmd('bold')}
              className={btnCls(activeFormats.bold)}
            >
              <Bold size={14} />
            </button>
            <button
              type="button"
              title="Italic (Ctrl+I)"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execCmd('italic')}
              className={btnCls(activeFormats.italic)}
            >
              <Italic size={14} />
            </button>
            <button
              type="button"
              title="Underline (Ctrl+U)"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execCmd('underline')}
              className={btnCls(activeFormats.underline)}
            >
              <Underline size={14} />
            </button>
            <button
              type="button"
              title="Strikethrough"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execCmd('strikeThrough')}
              className={btnCls(activeFormats.strike)}
            >
              <Strikethrough size={14} />
            </button>
          </div>

          {/* Text Color Popover */}
          <div className="relative" data-editor-popover>
            <button
              type="button"
              title="Text Color"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setActivePopover((p) => (p === 'color' ? null : 'color'))}
              className={btnCls(activePopover === 'color')}
            >
              <Palette size={14} />
              <span
                className="ml-1 w-2.5 h-2.5 rounded-full border border-gray-300"
                style={{ backgroundColor: selectionColor }}
              />
            </button>
            {activePopover === 'color' && (
              <div className="absolute left-0 top-8 z-30 w-48 rounded-xl border border-gray-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-2.5 shadow-lg">
                <p className="text-[10px] font-bold uppercase text-gray-500 dark:text-neutral-400 mb-1.5">
                  Font Color
                </p>
                <div className="grid grid-cols-5 gap-1.5 mb-2">
                  {TEXT_COLORS.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => handleApplyColor(hex)}
                      aria-label={`Color ${hex}`}
                      className="w-7 h-7 rounded-md border border-gray-200 dark:border-neutral-700 hover:scale-110 transition"
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
                <label className="flex items-center justify-between text-[11px] font-medium text-gray-700 dark:text-white pt-1.5 border-t border-gray-100 dark:border-neutral-800 cursor-pointer">
                  <span>Custom color</span>
                  <input
                    type="color"
                    value={selectionColor}
                    onChange={(e) => handleApplyColor(e.target.value)}
                    className="w-6 h-6 p-0 border-0 rounded cursor-pointer"
                  />
                </label>
              </div>
            )}
          </div>

          {/* Highlight Popover */}
          <div className="relative pr-1.5 border-r border-gray-200 dark:border-neutral-700" data-editor-popover>
            <button
              type="button"
              title="Text Highlight Color"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setActivePopover((p) => (p === 'highlight' ? null : 'highlight'))}
              className={btnCls(activePopover === 'highlight')}
            >
              <Highlighter size={14} />
            </button>
            {activePopover === 'highlight' && (
              <div className="absolute left-0 top-8 z-30 w-48 rounded-xl border border-gray-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-2.5 shadow-lg">
                <p className="text-[10px] font-bold uppercase text-gray-500 dark:text-neutral-400 mb-1.5">
                  Highlight Color
                </p>
                <div className="grid grid-cols-4 gap-1.5">
                  {HIGHLIGHT_COLORS.map((item) => (
                    <button
                      key={item.label}
                      type="button"
                      title={item.label}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => handleApplyHighlight(item.value)}
                      className="h-7 rounded-md border border-gray-300 dark:border-neutral-600 text-[10px] font-semibold text-gray-700 hover:scale-105 transition flex items-center justify-center"
                      style={{
                        backgroundColor:
                          item.value === 'transparent' ? '#ffffff' : item.value,
                      }}
                    >
                      {item.value === 'transparent' ? 'Off' : ''}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Text Case & Clear Formatting */}
          <div className="relative flex items-center gap-1" data-editor-popover>
            <button
              type="button"
              title="Change Text Case"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setActivePopover((p) => (p === 'case' ? null : 'case'))}
              className={btnCls(activePopover === 'case')}
            >
              <Type size={13} />
              <span className="ml-0.5">Aa</span>
            </button>
            {activePopover === 'case' && (
              <div className="absolute right-0 sm:left-0 top-8 z-30 w-36 rounded-xl border border-gray-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-1.5 shadow-lg space-y-1">
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleTransformCase('upper')}
                  className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium hover:bg-[#ECFCCB] dark:hover:bg-neutral-800 text-gray-800 dark:text-white"
                >
                  UPPERCASE
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleTransformCase('lower')}
                  className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium hover:bg-[#ECFCCB] dark:hover:bg-neutral-800 text-gray-800 dark:text-white"
                >
                  lowercase
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleTransformCase('title')}
                  className="w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium hover:bg-[#ECFCCB] dark:hover:bg-neutral-800 text-gray-800 dark:text-white"
                >
                  Title Case
                </button>
              </div>
            )}
            <button
              type="button"
              title="Clear Formatting"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execCmd('removeFormat')}
              className={btnCls()}
            >
              <RemoveFormatting size={14} />
            </button>
          </div>
        </div>

        {/* Row 2: Alignment, Lists (Bullet, 1-2-3, Roman, Alpha), Indent, Spacing */}
        <div className="flex flex-wrap items-center gap-1 sm:gap-1.5 pt-1 border-t border-gray-200/70 dark:border-neutral-800">
          {/* Alignment */}
          <div className="flex items-center gap-1 pr-1.5 border-r border-gray-200 dark:border-neutral-700">
            <button
              type="button"
              title="Align Left"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execCmd('justifyLeft')}
              className={btnCls(activeFormats.align === 'left')}
            >
              <AlignLeft size={14} />
            </button>
            <button
              type="button"
              title="Align Center"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execCmd('justifyCenter')}
              className={btnCls(activeFormats.align === 'center')}
            >
              <AlignCenter size={14} />
            </button>
            <button
              type="button"
              title="Align Right"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execCmd('justifyRight')}
              className={btnCls(activeFormats.align === 'right')}
            >
              <AlignRight size={14} />
            </button>
            <button
              type="button"
              title="Justify"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execCmd('justifyFull')}
              className={btnCls(activeFormats.align === 'justify')}
            >
              <AlignJustify size={14} />
            </button>
          </div>

          {/* Lists: Bullets, Numbers, Roman (I/II/III & i/ii/iii), Alphabet (A/B/C) */}
          <div className="flex flex-wrap items-center gap-1 pr-1.5 border-r border-gray-200 dark:border-neutral-700">
            <button
              type="button"
              title="Bulleted List"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleListToggle('disc')}
              className={btnCls(activeFormats.listType === 'disc')}
            >
              <List size={14} />
            </button>
            <button
              type="button"
              title="Numbered List (1, 2, 3)"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleListToggle('decimal')}
              className={btnCls(activeFormats.listType === 'decimal')}
            >
              <ListOrdered size={14} />
              <span className="ml-0.5 text-[10px]">123</span>
            </button>
            <button
              type="button"
              title="Upper Roman Numerals (I, II, III)"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleListToggle('upper-roman')}
              className={btnCls(activeFormats.listType === 'upper-roman')}
            >
              I. II.
            </button>
            <button
              type="button"
              title="Lower Roman Numerals (i, ii, iii)"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleListToggle('lower-roman')}
              className={btnCls(activeFormats.listType === 'lower-roman')}
            >
              i. ii.
            </button>
            <button
              type="button"
              title="Alphabetical List (A, B, C)"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleListToggle('upper-alpha')}
              className={btnCls(activeFormats.listType === 'upper-alpha')}
            >
              A. B.
            </button>
          </div>

          {/* Indent / Outdent */}
          <div className="flex items-center gap-1 pr-1.5 border-r border-gray-200 dark:border-neutral-700">
            <button
              type="button"
              title="Decrease Indent"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execCmd('outdent')}
              className={btnCls()}
            >
              <IndentDecrease size={14} />
            </button>
            <button
              type="button"
              title="Increase Indent"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => execCmd('indent')}
              className={btnCls()}
            >
              <IndentIncrease size={14} />
            </button>
          </div>

          {/* Line Spacing, Letter Spacing & Paragraph Spacing Popover */}
          <div className="relative" data-editor-popover>
            <button
              type="button"
              title="Line, Letter & Paragraph Spacing"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setActivePopover((p) => (p === 'spacing' ? null : 'spacing'))}
              className={btnCls(activePopover === 'spacing')}
            >
              <span>Spacing: {docStyle.lineHeight}x</span>
              <ChevronDown size={12} className="ml-0.5" />
            </button>
            {activePopover === 'spacing' && (
              <div className="absolute right-0 sm:left-0 top-8 z-30 w-64 rounded-xl border border-gray-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 p-3 shadow-xl space-y-3">
                <div>
                  <p className="text-[10px] font-bold uppercase text-gray-500 dark:text-neutral-400 mb-1.5">
                    Line Spacing
                  </p>
                  <div className="grid grid-cols-3 gap-1">
                    {LINE_HEIGHTS.map((lh) => (
                      <button
                        key={lh}
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => handleParagraphLineSpacing(lh)}
                        className={`py-1 rounded-md text-xs font-semibold border transition ${
                          docStyle.lineHeight === lh
                            ? 'bg-[#166534] dark:bg-[#84CC16] text-white dark:text-black border-[#166534] dark:border-[#84CC16]'
                            : 'bg-gray-50 dark:bg-neutral-800 text-gray-700 dark:text-white border-gray-200 dark:border-neutral-700 hover:bg-[#ECFCCB] dark:hover:bg-neutral-700'
                        }`}
                      >
                        {lh}x
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="text-[10px] font-bold uppercase text-gray-500 dark:text-neutral-400 mb-1.5">
                    Letter Spacing
                  </p>
                  <div className="grid grid-cols-2 gap-1">
                    {LETTER_SPACINGS.map((ls) => (
                      <button
                        key={ls.label}
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => onStyleChange({ letterSpacingPx: ls.value })}
                        className={`py-1 px-2 rounded-md text-xs font-semibold border transition ${
                          docStyle.letterSpacingPx === ls.value
                            ? 'bg-[#166534] dark:bg-[#84CC16] text-white dark:text-black border-[#166534] dark:border-[#84CC16]'
                            : 'bg-gray-50 dark:bg-neutral-800 text-gray-700 dark:text-white border-gray-200 dark:border-neutral-700 hover:bg-[#ECFCCB] dark:hover:bg-neutral-700'
                        }`}
                      >
                        {ls.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="text-[10px] font-bold uppercase text-gray-500 dark:text-neutral-400 mb-1.5">
                    Paragraph Spacing
                  </p>
                  <div className="grid grid-cols-2 gap-1">
                    {PARAGRAPH_GAPS.map((pg) => (
                      <button
                        key={pg.label}
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => onStyleChange({ paragraphGapPx: pg.value })}
                        className={`py-1 px-2 rounded-md text-xs font-semibold border transition ${
                          docStyle.paragraphGapPx === pg.value
                            ? 'bg-[#166534] dark:bg-[#84CC16] text-white dark:text-black border-[#166534] dark:border-[#84CC16]'
                            : 'bg-gray-50 dark:bg-neutral-800 text-gray-700 dark:text-white border-gray-200 dark:border-neutral-700 hover:bg-[#ECFCCB] dark:hover:bg-neutral-700'
                        }`}
                      >
                        {pg.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Rich ContentEditable Canvas */}
      <div className="relative bg-white dark:bg-black">
        {plainText.trim().length === 0 && (
          <div className="pointer-events-none absolute top-3.5 left-4 right-4 text-sm text-gray-400 dark:text-neutral-400">
            Write or paste your report content here — format headings, fonts, sizes, colors,
            Roman numerals (I, II, III), bullet lists, alignment, and spacing just like MS Word...
          </div>
        )}
        <div
          ref={editorRef}
          contentEditable
          suppressContentEditableWarning
          onInput={emitChange}
          onKeyUp={updateToolbarState}
          onMouseUp={updateToolbarState}
          onBlur={() => {
            saveSelection();
            emitChange();
          }}
          className="rich-doc-content min-h-[160px] sm:min-h-[220px] max-h-[380px] sm:max-h-[460px] overflow-y-auto px-3 sm:px-4 py-3 outline-none dark:text-white focus:bg-[#F7FEE7]/25 dark:focus:bg-neutral-950 transition-colors"
          style={{
            fontFamily: docStyle.fontFamily,
            fontSize: `${docStyle.fontSizePt}pt`,
            lineHeight: docStyle.lineHeight,
            letterSpacing: `${docStyle.letterSpacingPx}px`,
            ['--doc-para-gap' as string]: `${docStyle.paragraphGapPx}px`,
          }}
        />
      </div>

      {/* Live Word / Char Status Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 py-1.5 bg-gray-50 dark:bg-neutral-900 border-t border-gray-200 dark:border-neutral-800 text-[11px] text-gray-500 dark:text-white/75">
        <span>
          {wordCount} {wordCount === 1 ? 'word' : 'words'} · {charCount} characters
        </span>
        <span className="text-[#166534] dark:text-[#A3E635] font-medium">
          Default: {FONT_FAMILIES.find((f) => f.value === docStyle.fontFamily)?.label ?? 'Serif'} ·{' '}
          {docStyle.fontSizePt}pt · {docStyle.lineHeight}x spacing
        </span>
      </div>
    </div>
  );
}
