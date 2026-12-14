import JSZip from 'jszip';
import * as pdfjsLib from 'pdfjs-dist';
import type { ConvertedDocumentResult, ConvertedPreviewPage } from './docConverters';

const EMU_PER_POINT = 12700;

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

export async function convertPdfToPptx(
  file: File,
  onProgress?: (message: string) => void,
): Promise<ConvertedDocumentResult> {
  onProgress?.('Reading PDF document for presentation conversion...');
  const buffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;

  if (pdf.numPages === 0) {
    throw new Error('The selected PDF has no pages.');
  }

  const zip = new JSZip();
  const previewPages: ConvertedPreviewPage[] = [];
  const slideImageEntries: {
    index: number;
    bytes: Uint8Array;
    widthPx: number;
    heightPx: number;
    widthPt: number;
    heightPt: number;
    previewDataUrl: string;
  }[] = [];

  for (let pageNum = 1; pageNum <= pdf.numPages; pageNum++) {
    onProgress?.(`Rendering PDF page ${pageNum} of ${pdf.numPages} as slide...`);
    const page = await pdf.getPage(pageNum);
    const unscaledViewport = page.getViewport({ scale: 1 });
    const renderScale = Math.min(3.0, Math.max(2.0, 1800 / unscaledViewport.width));
    const viewport = page.getViewport({ scale: renderScale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) continue;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport, canvas }).promise;

    const previewDataUrl = canvas.toDataURL('image/jpeg', 0.94);
    const bytes = dataUrlToUint8Array(previewDataUrl);

    slideImageEntries.push({
      index: pageNum,
      bytes,
      widthPx: canvas.width,
      heightPx: canvas.height,
      widthPt: unscaledViewport.width,
      heightPt: unscaledViewport.height,
      previewDataUrl,
    });

    previewPages.push({
      pageNumber: pageNum,
      previewDataUrl,
      widthPx: canvas.width,
      heightPx: canvas.height,
      editableCount: 1,
    });
  }

  if (slideImageEntries.length === 0) {
    throw new Error('Could not render any PDF pages into slides.');
  }

  onProgress?.('Building PowerPoint (.pptx) package...');

  // Match PowerPoint slide size to the PDF page aspect ratio (clamped within PowerPoint limits)
  const firstEntry = slideImageEntries[0];
  let slideCxEmu = Math.round(firstEntry.widthPt * EMU_PER_POINT);
  let slideCyEmu = Math.round(firstEntry.heightPt * EMU_PER_POINT);
  const minEmu = 4572000; // 5 in
  const maxEmu = 24000000; // ~26.2 in
  if (Math.min(slideCxEmu, slideCyEmu) < minEmu) {
    const k = minEmu / Math.min(slideCxEmu, slideCyEmu);
    slideCxEmu = Math.round(slideCxEmu * k);
    slideCyEmu = Math.round(slideCyEmu * k);
  }
  if (Math.max(slideCxEmu, slideCyEmu) > maxEmu) {
    const k = maxEmu / Math.max(slideCxEmu, slideCyEmu);
    slideCxEmu = Math.round(slideCxEmu * k);
    slideCyEmu = Math.round(slideCyEmu * k);
  }

  // 1. [Content_Types].xml
  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Default Extension="jpeg" ContentType="image/jpeg"/>
  <Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation+xml"/>
  <Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>
  <Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>
  ${slideImageEntries
    .map(
      (_, i) =>
        `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`,
    )
    .join('\n  ')}
</Types>`;
  zip.file('[Content_Types].xml', contentTypesXml);

  // 2. _rels/.rels
  const relsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
</Relationships>`;
  zip.file('_rels/.rels', relsXml);

  // 3. ppt/_rels/presentation.xml.rels
  const slideRels = slideImageEntries
    .map(
      (_, i) =>
        `  <Relationship Id="rId${i + 2}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slide" Target="slides/slide${i + 1}.xml"/>`,
    )
    .join('\n');

  const presentationRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="slideMasters/slideMaster1.xml"/>
${slideRels}
</Relationships>`;
  zip.file('ppt/_rels/presentation.xml.rels', presentationRelsXml);

  // 4. ppt/presentation.xml
  const slideIdList = slideImageEntries
    .map(
      (_, i) =>
        `    <p:slideId id="${256 + i}" r:id="rId${i + 2}"/>`,
    )
    .join('\n');

  const presentationXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:presentation xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:sldMasterIdLst>
    <p:sldMasterId id="2147483648" r:id="rId1"/>
  </p:sldMasterIdLst>
  <p:sldIdLst>
${slideIdList}
  </p:sldIdLst>
  <p:sldSz cx="${slideCxEmu}" cy="${slideCyEmu}" type="custom"/>
  <p:notesSz cx="${Math.min(slideCxEmu, slideCyEmu)}" cy="${Math.max(slideCxEmu, slideCyEmu)}"/>
</p:presentation>`;
  zip.file('ppt/presentation.xml', presentationXml);

  // 5. Valid slideMaster & slideLayout OOXML hierarchy
  zip.file(
    'ppt/slideMasters/_rels/slideMaster1.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
</Relationships>`,
  );
  zip.file(
    'ppt/slideMasters/slideMaster1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldMaster xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:bg><p:bgPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:effectLst/></p:bgPr></p:bg>
    <p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree>
  </p:cSld>
  <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>
  <p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>
</p:sldMaster>`,
  );
  zip.file(
    'ppt/slideLayouts/_rels/slideLayout1.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideMaster" Target="../slideMasters/slideMaster1.xml"/>
</Relationships>`,
  );
  zip.file(
    'ppt/slideLayouts/slideLayout1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sldLayout xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" type="blank">
  <p:cSld name="Blank">
    <p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree>
  </p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sldLayout>`,
  );

  // 6. Slides and media images (fit proportionally centered inside slideCxEmu x slideCyEmu)
  for (let i = 0; i < slideImageEntries.length; i++) {
    const s = slideImageEntries[i];
    const imgName = `image${i + 1}.jpeg`;
    zip.file(`ppt/media/${imgName}`, s.bytes);

    const imgRatio = s.widthPx / Math.max(1, s.heightPx);
    const slideRatio = slideCxEmu / Math.max(1, slideCyEmu);
    let picCx = slideCxEmu;
    let picCy = slideCyEmu;
    let offX = 0;
    let offY = 0;
    if (Math.abs(imgRatio - slideRatio) > 0.005) {
      if (imgRatio > slideRatio) {
        picCx = slideCxEmu;
        picCy = Math.round(slideCxEmu / imgRatio);
        offY = Math.round((slideCyEmu - picCy) / 2);
      } else {
        picCy = slideCyEmu;
        picCx = Math.round(slideCyEmu * imgRatio);
        offX = Math.round((slideCxEmu - picCx) / 2);
      }
    }

    const slideXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld>
    <p:spTree>
      <p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>
      <p:grpSpPr><a:xfrm/></p:grpSpPr>
      <p:pic>
        <p:nvPicPr>
          <p:cNvPr id="2" name="Slide Page ${i + 1}"/>
          <p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr>
          <p:nvPr/>
        </p:nvPicPr>
        <p:blipFill>
          <a:blip r:embed="rId1"/>
          <a:stretch><a:fillRect/></a:stretch>
        </p:blipFill>
        <p:spPr>
          <a:xfrm>
            <a:off x="${offX}" y="${offY}"/>
            <a:ext cx="${picCx}" cy="${picCy}"/>
          </a:xfrm>
          <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
        </p:spPr>
      </p:pic>
    </p:spTree>
  </p:cSld>
  <p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>
</p:sld>`;
    zip.file(`ppt/slides/slide${i + 1}.xml`, slideXml);

    const slideRelXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="../media/${imgName}"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/>
</Relationships>`;
    zip.file(`ppt/slides/_rels/slide${i + 1}.xml.rels`, slideRelXml);
  }

  onProgress?.('Generating final .pptx file...');
  const pptxBlob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
    mimeType:
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  });

  return {
    blob: pptxBlob,
    filename: `${stripExtension(file.name)}.pptx`,
    fileSizeBytes: pptxBlob.size,
    outputExt: 'PPTX',
    pages: previewPages,
  };
}

