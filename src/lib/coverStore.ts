import { useSyncExternalStore } from 'react';
import type { ScanMode } from './docScanner';

export type CoverType =
  | 'lab-report'
  | 'assignment'
  | 'lab-final'
  | 'lab-project-assignment'
  | 'lab-performance'
  | 'theory-presentation';

export interface ExtraStudent {
  id: string;
  name: string;
  studentId: string;
}

export interface CoverForm {
  semester: string;
  studentName: string;
  studentId: string;
  batch: string;
  section: string;
  courseCode: string;
  courseName: string;
  teacherName: string;
  designation: string;
  submissionDate: string;
}

export interface AttachedImage {
  id: string;
  originalDataUrl: string;
  dataUrl: string;
  name: string;
  sourceType: 'image' | 'pdf' | 'pptx';
}

export interface ExtraTextStyle {
  fontFamily: string;
  fontSizePt: number;
  lineHeight: number;
  letterSpacingPx: number;
  paragraphGapPx: number;
}

export const DEFAULT_EXTRA_TEXT_STYLE: ExtraTextStyle = {
  fontFamily: "'Times New Roman', Times, serif",
  fontSizePt: 12,
  lineHeight: 1.6,
  letterSpacingPx: 0,
  paragraphGapPx: 10,
};

export interface GeneratedCover extends CoverForm {
  type: CoverType;
  titleVariant?: string;
  extraStudents: ExtraStudent[];
  extraText: string;
  extraTextHtml: string;
  extraTextStyle: ExtraTextStyle;
  images: AttachedImage[];
  scanMode: ScanMode;
}

export interface CoverStoreState {
  selected: CoverType | null;
  titleVariant: string;
  form: CoverForm;
  extraStudents: ExtraStudent[];
  extraText: string;
  extraTextHtml: string;
  extraTextStyle: ExtraTextStyle;
  images: AttachedImage[];
  scanMode: ScanMode;
  generated: GeneratedCover | null;
}

const initialForm: CoverForm = {
  semester: '',
  studentName: '',
  studentId: '',
  batch: '',
  section: '',
  courseCode: '',
  courseName: '',
  teacherName: '',
  designation: '',
  submissionDate: '',
};

let state: CoverStoreState = {
  selected: null,
  titleVariant: '',
  form: initialForm,
  extraStudents: [],
  extraText: '',
  extraTextHtml: '',
  extraTextStyle: { ...DEFAULT_EXTRA_TEXT_STYLE },
  images: [],
  scanMode: 'camscanner-clear',
  generated: null,
};

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

export const coverStore = {
  get: () => state,
  setSelected(selected: CoverType | null) {
    state = { ...state, selected, titleVariant: '' };
    notify();
  },
  setTitleVariant(titleVariant: string) {
    state = { ...state, titleVariant };
    notify();
  },
  setForm(form: CoverForm) {
    state = { ...state, form };
    notify();
  },
  updateField(field: keyof CoverForm, value: string) {
    state = { ...state, form: { ...state.form, [field]: value } };
    notify();
  },
  addExtraStudent() {
    const newStudent: ExtraStudent = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      name: '',
      studentId: '',
    };
    state = { ...state, extraStudents: [...state.extraStudents, newStudent] };
    notify();
  },
  updateExtraStudent(id: string, field: 'name' | 'studentId', value: string) {
    state = {
      ...state,
      extraStudents: state.extraStudents.map((s) =>
        s.id === id ? { ...s, [field]: value } : s,
      ),
    };
    notify();
  },
  removeExtraStudent(id: string) {
    state = {
      ...state,
      extraStudents: state.extraStudents.filter((s) => s.id !== id),
    };
    notify();
  },
  setExtraText(extraText: string) {
    state = { ...state, extraText };
    notify();
  },
  setExtraTextContent(extraText: string, extraTextHtml: string) {
    state = { ...state, extraText, extraTextHtml };
    notify();
  },
  setExtraTextStyle(partial: Partial<ExtraTextStyle>) {
    state = {
      ...state,
      extraTextStyle: { ...state.extraTextStyle, ...partial },
    };
    notify();
  },
  setScanMode(scanMode: ScanMode) {
    state = { ...state, scanMode };
    notify();
  },
  addImages(newImages: AttachedImage[]) {
    state = { ...state, images: [...state.images, ...newImages] };
    notify();
  },
  replaceImages(images: AttachedImage[]) {
    state = { ...state, images };
    notify();
  },
  removeImage(id: string) {
    state = { ...state, images: state.images.filter((img) => img.id !== id) };
    notify();
  },
  clearImages() {
    state = { ...state, images: [] };
    notify();
  },
  setGenerated(generated: GeneratedCover | null) {
    state = { ...state, generated };
    notify();
  },
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};

export function useCoverStore(): CoverStoreState {
  return useSyncExternalStore(coverStore.subscribe, coverStore.get, coverStore.get);
}
