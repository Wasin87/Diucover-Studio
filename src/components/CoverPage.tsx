import diuLogo from '../assets/diu-logo.png';
import {
  type CoverType,
  DEFAULT_EXTRA_TEXT_STYLE,
  type ExtraTextStyle,
  type GeneratedCover,
} from '../lib/coverStore';
import { sanitizeRichHtml } from '../lib/richTextUtils';

export const COVER_TITLES: Record<CoverType, string> = {
  'lab-report': 'Lab Report',
  assignment: 'Course Assignment Report',
  'lab-final': 'Lab Final',
  'lab-project-assignment': 'Lab/Project Assignment Report',
  'lab-performance': 'Lab Performance Report',
  'theory-presentation': 'Theory Presentation Assessment',
};

export const TITLE_VARIANTS: Partial<Record<CoverType, string[]>> = {
  'lab-report': ['Lab Report', 'Project Report'],
  'lab-final': ['Lab Final', 'Project Final'],
  'lab-project-assignment': [
    'Lab/Project Assignment Report',
    'Lab Assignment Report',
    'Project Assignment Report',
  ],
  'theory-presentation': [
    'Theory Presentation Assessment',
    'Theory Presentation Assignment',
  ],
};

export const resolveCoverTitle = (data: Pick<GeneratedCover, 'type' | 'titleVariant'>): string => {
  const variants = TITLE_VARIANTS[data.type];
  if (data.titleVariant && (!variants || variants.includes(data.titleVariant))) {
    return data.titleVariant;
  }
  return COVER_TITLES[data.type];
};

export const formatSubmissionDate = (raw: string, slashFormat = false): string => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec((raw || '').trim());
  if (!match) return raw;
  if (slashFormat) {
    return `${match[3]} / ${match[2]} / ${match[1]}`;
  }
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (Number.isNaN(date.getTime())) return raw;
  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
};

export interface StudentEntry {
  name: string;
  studentId: string;
}

export function getAllStudents(data: GeneratedCover): StudentEntry[] {
  const extra = (data.extraStudents || []).filter(
    (s) => s.name.trim().length > 0 || s.studentId.trim().length > 0,
  );
  return [{ name: data.studentName, studentId: data.studentId }, ...extra];
}

export interface CriterionRow {
  label: string;
  mark: number;
}

export const CRITERIA: Record<CoverType, CriterionRow[]> = {
  'lab-report': [
    { label: 'Understanding/Analysis', mark: 7 },
    { label: 'Implementation', mark: 8 },
    { label: 'Report Writing', mark: 10 },
  ],
  assignment: [
    { label: 'Content Quality', mark: 2 },
    { label: 'Clarity', mark: 1 },
    { label: 'Spelling & Grammar', mark: 1 },
    { label: 'Organization and Formatting', mark: 1 },
  ],
  'lab-final': [
    { label: 'Understanding', mark: 10 },
    { label: 'Analysis', mark: 15 },
    { label: 'Implementation', mark: 10 },
    { label: 'Report Writing', mark: 5 },
  ],
  'lab-project-assignment': [
    { label: 'Creativity', mark: 1 },
    { label: 'Content Development', mark: 2 },
    { label: 'Problem solving', mark: 1 },
    { label: 'Organization and Formatting', mark: 1 },
  ],
  'lab-performance': [
    { label: 'Lab Work', mark: 10 },
    { label: 'Lab Assignment', mark: 10 },
    { label: 'Viva', mark: 5 },
  ],
  'theory-presentation': [
    { label: 'Delivery', mark: 3 },
    { label: 'Content/Organization', mark: 3 },
    { label: 'Enthusiasm/ Audience Awareness', mark: 2 },
  ],
};

export const TOTAL_MARKS: Record<CoverType, number> = {
  'lab-report': 25,
  assignment: 5,
  'lab-final': 40,
  'lab-project-assignment': 5,
  'lab-performance': 25,
  'theory-presentation': 8,
};

const PAGE_HEIGHT = 1123;
const PAD_TOP = 90;
const PAD_BOTTOM = 80;
const PAD_X = 80;
const TEXT_MAX_HEIGHT = PAGE_HEIGHT - PAD_TOP - PAD_BOTTOM;
const MAX_CHARS = 2200;

export function splitExtraTextPages(text: string): string[] {
  if (!text || !text.trim()) return [];
  const paragraphs = text.split(/\n{2,}/);
  const pages: string[] = [];
  let current = '';

  const flush = () => {
    if (current.trim()) {
      pages.push(current.trim());
    }
    current = '';
  };

  for (const para of paragraphs) {
    let remaining = para;
    while (remaining.length > MAX_CHARS) {
      const slice = remaining.slice(0, MAX_CHARS);
      const lastSpace = slice.lastIndexOf(' ');
      const cut = lastSpace > MAX_CHARS * 0.7 ? lastSpace : slice.length;
      if (current) flush();
      pages.push(remaining.slice(0, cut).trim());
      remaining = remaining.slice(cut).trim();
    }
    if (current.length + remaining.length + 2 > MAX_CHARS) {
      flush();
    }
    current += (current ? '\n\n' : '') + remaining;
  }

  flush();
  return pages;
}

export function CoverPage({ data }: { data: GeneratedCover }) {
  const criteriaRows = CRITERIA[data.type];
  const totalMark = TOTAL_MARKS[data.type];
  const teacherLabel = data.type === 'lab-final' ? 'Teacher Name' : 'Course Teacher Name';
  const students = getAllStudents(data);
  const isTheoryPresentation = data.type === 'theory-presentation';

  return (
    <div id="cover-page" className="a4-page doc-page">
      <div style={{ textAlign: 'center', marginBottom: -60, marginTop: -40 }}>
        <img
          src={diuLogo}
          alt="Daffodil International University"
          style={{ height: 235, margin: '0 auto', display: 'block' }}
          crossOrigin="anonymous"
        />
      </div>

      <h1
        style={{
          textAlign: 'center',
          fontSize: isTheoryPresentation ? 34 : 38,
          fontWeight: 400,
          lineHeight: 1.5,
          margin: '0 0 8px',
          fontFamily: "'Times New Roman', serif",
        }}
      >
        {resolveCoverTitle(data)}
      </h1>

      {isTheoryPresentation ? (
        <table className="a4-table">
          <tbody>
            <tr>
              <td colSpan={7} style={{ textAlign: 'center', fontWeight: 700 }}>
                Only for course Teacher
              </td>
            </tr>
            <tr style={{ fontWeight: 700, textAlign: 'center' }}>
              <td colSpan={2} style={{ width: '28%' }} />
              <td style={{ width: '16%' }}>Needs Improvement</td>
              <td style={{ width: '14%' }}>Developing</td>
              <td style={{ width: '13%' }}>Sufficient</td>
              <td style={{ width: '15%' }}>Above Average</td>
              <td style={{ width: '14%' }}>Total Mark</td>
            </tr>
            <tr style={{ textAlign: 'center', fontWeight: 700 }}>
              <td colSpan={2}>Allocate mark &amp; Percentage</td>
              <td>25%</td>
              <td>50%</td>
              <td>75%</td>
              <td>100%</td>
              <td>{totalMark}</td>
            </tr>
            {criteriaRows.map((row) => (
              <tr key={row.label}>
                <td style={{ fontWeight: 700, width: '23%' }}>{row.label}</td>
                <td style={{ textAlign: 'center', fontWeight: 700, width: '5%' }}>
                  {row.mark}
                </td>
                <td />
                <td />
                <td />
                <td />
                <td />
              </tr>
            ))}
            <tr>
              <td colSpan={6} style={{ textAlign: 'right', fontWeight: 700 }}>
                Total obtained mark
              </td>
              <td />
            </tr>
            <tr>
              <td
                colSpan={2}
                style={{ fontWeight: 700, height: 70, verticalAlign: 'bottom' }}
              >
                Comments
              </td>
              <td colSpan={5} />
            </tr>
          </tbody>
        </table>
      ) : (
        <table className="a4-table">
          <tbody>
            <tr>
              <td colSpan={6} style={{ textAlign: 'center', fontWeight: 700 }}>
                Only for course Teacher
              </td>
            </tr>
            <tr style={{ fontWeight: 700, textAlign: 'center' }}>
              <td style={{ width: '22%' }} />
              <td>Needs Improvement</td>
              <td>Developing</td>
              <td>Sufficient</td>
              <td>Above Average</td>
              <td>Total Mark</td>
            </tr>
            <tr style={{ textAlign: 'center', fontWeight: 700 }}>
              <td>Allocate mark &amp; Percentage</td>
              <td>25%</td>
              <td>50%</td>
              <td>75%</td>
              <td>100%</td>
              <td>{totalMark}</td>
            </tr>
            {criteriaRows.map((row) => (
              <tr key={row.label}>
                <td style={{ fontWeight: 700 }}>{row.label}</td>
                <td style={{ textAlign: 'center', fontWeight: 700 }}>{row.mark}</td>
                <td />
                <td />
                <td />
                <td />
              </tr>
            ))}
            <tr>
              <td colSpan={5} style={{ textAlign: 'right', fontWeight: 700 }}>
                Total obtained mark
              </td>
              <td />
            </tr>
            <tr>
              <td style={{ fontWeight: 700, height: 70 }}>Comments</td>
              <td colSpan={5} />
            </tr>
          </tbody>
        </table>
      )}

      <div
        style={{
          marginTop: 22,
          fontSize: 15,
          lineHeight: isTheoryPresentation ? 1.85 : 1.5,
        }}
      >
        <div style={{ fontWeight: 700, fontSize: 18, marginBottom: 4 }}>
          Semester: {data.semester}
        </div>

        {students.length === 1 ? (
          <>
            <div>
              <strong>Student Name:</strong> {students[0].name}
            </div>
            <div>
              <strong>Student ID:</strong> {students[0].studentId}
            </div>
          </>
        ) : (
          <div>
            {students.map((st, idx) => (
              <div
                key={idx}
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'minmax(0, 1.45fr) minmax(0, 1fr)',
                  columnGap: 20,
                  alignItems: 'baseline',
                }}
              >
                <div>
                  {st.name.trim() ? (
                    <>
                      <strong>Student Name:</strong> {st.name.trim()}
                    </>
                  ) : null}
                </div>
                <div>
                  {st.studentId.trim() ? (
                    <>
                      <strong>Student ID:</strong> {st.studentId.trim()}
                    </>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        )}

        {isTheoryPresentation ? (
          <>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.45fr)',
                columnGap: 20,
                alignItems: 'baseline',
              }}
            >
              <div>
                <strong>Batch:</strong> {data.batch}
              </div>
              <div>
                <strong>Section:</strong> {data.section}
              </div>
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.45fr)',
                columnGap: 20,
                alignItems: 'baseline',
              }}
            >
              <div>
                <strong>Course Code:</strong> {data.courseCode}
              </div>
              <div>
                <strong>Course Name:</strong> {data.courseName}
              </div>
            </div>
          </>
        ) : (
          <>
            <div>
              <strong>Batch:</strong> {data.batch}
            </div>
            <div>
              <strong>Section:</strong> {data.section}
            </div>
            <div>
              <strong>Course Code:</strong> {data.courseCode}
            </div>
            <div>
              <strong>Course Name:</strong> {data.courseName}
            </div>
          </>
        )}

        <div>
          <strong>{teacherLabel}:</strong> {data.teacherName}
        </div>
        <div>
          <strong>Designation:</strong> {data.designation}
        </div>
        <div>
          <strong>Submission Date:</strong>{' '}
          {formatSubmissionDate(data.submissionDate, isTheoryPresentation)}
        </div>
      </div>
    </div>
  );
}

export function ImageAttachmentPage({
  src,
  index,
  pageNumber,
}: {
  src: string;
  index: number;
  pageNumber: number;
}) {
  return (
    <div
      id={`doc-page-${pageNumber}`}
      className="a4-page doc-page image-doc-page"
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 0,
        width: 794,
        height: PAGE_HEIGHT,
        minHeight: PAGE_HEIGHT,
        overflow: 'hidden',
        backgroundColor: '#ffffff',
      }}
    >
      <img
        src={src}
        alt={`Document page ${index + 1}`}
        crossOrigin="anonymous"
        style={{
          width: '100%',
          height: '100%',
          objectFit: 'contain',
          display: 'block',
        }}
      />
    </div>
  );
}

export function TextAttachmentPage({
  content,
  pageNumber,
  isHtml = false,
  docStyle = DEFAULT_EXTRA_TEXT_STYLE,
}: {
  content: string;
  pageNumber: number;
  isHtml?: boolean;
  docStyle?: ExtraTextStyle;
}) {
  const safeHtml = isHtml ? sanitizeRichHtml(content) : '';
  return (
    <div
      id={`doc-page-${pageNumber}`}
      className="a4-page doc-page text-doc-page"
      style={{
        padding: `${PAD_TOP}px ${PAD_X}px ${PAD_BOTTOM}px`,
        fontFamily: docStyle.fontFamily,
        fontSize: `${docStyle.fontSizePt}pt`,
        lineHeight: docStyle.lineHeight,
        letterSpacing: `${docStyle.letterSpacingPx}px`,
        color: '#0f172b',
        ['--doc-para-gap' as string]: `${docStyle.paragraphGapPx}px`,
      }}
    >
      {isHtml ? (
        <div
          className="rich-doc-content"
          style={{ maxHeight: TEXT_MAX_HEIGHT, overflow: 'hidden' }}
          dangerouslySetInnerHTML={{ __html: safeHtml }}
        />
      ) : (
        <div
          style={{
            maxHeight: TEXT_MAX_HEIGHT,
            overflow: 'hidden',
            textAlign: 'justify',
            whiteSpace: 'pre-wrap',
            wordBreak: 'break-word',
          }}
        >
          {content}
        </div>
      )}
    </div>
  );
}
