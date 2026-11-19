/**
 * DirectTransfer Zero-Dependency Client-Side Image to PDF Builder
 * Generates valid PDF 1.4 documents containing embedded JPEG images
 * directly in the browser using HTML5 Canvas & Web standard binary buffers.
 */

export interface PdfImageSource {
  dataUrl: string;
  width: number;
  height: number;
  rotation?: number; // 0, 90, 180, 270
}

export interface PdfBuilderOptions {
  pageSize: 'a4' | 'letter' | 'fit';
  orientation: 'auto' | 'portrait' | 'landscape';
  marginMm: number; // in millimeters (0, 5, 10)
  onProgress?: (current: number, total: number) => void;
}

// 1 millimeter = 72 / 25.4 points ≈ 2.83465 points
const MM_TO_POINTS = 72 / 25.4;

const PAGE_DIMS_POINTS = {
  a4: { width: 595.28, height: 841.89 },
  letter: { width: 612.0, height: 792.0 },
};

/**
 * Renders an image with optional rotation to a JPEG byte array
 */
async function renderImageToJpeg(
  source: PdfImageSource,
  quality = 0.92
): Promise<{ jpegBytes: Uint8Array; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const rotation = ((source.rotation || 0) % 360 + 360) % 360;
      const isSideways = rotation === 90 || rotation === 270;

      const naturalW = img.naturalWidth || img.width || source.width;
      const naturalH = img.naturalHeight || img.height || source.height;

      const canvasW = isSideways ? naturalH : naturalW;
      const canvasH = isSideways ? naturalW : naturalH;

      const canvas = document.createElement('canvas');
      canvas.width = canvasW;
      canvas.height = canvasH;
      const ctx = canvas.getContext('2d');

      if (!ctx) {
        reject(new Error('Canvas 2D context unavailable'));
        return;
      }

      // Fill white background (handles transparent PNGs gracefully)
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvasW, canvasH);

      if (rotation !== 0) {
        ctx.translate(canvasW / 2, canvasH / 2);
        ctx.rotate((rotation * Math.PI) / 180);
        ctx.drawImage(img, -naturalW / 2, -naturalH / 2);
      } else {
        ctx.drawImage(img, 0, 0, naturalW, naturalH);
      }

      canvas.toBlob(
        async (blob) => {
          if (!blob) {
            reject(new Error('Failed to encode canvas to JPEG'));
            return;
          }
          const arrayBuffer = await blob.arrayBuffer();
          resolve({
            jpegBytes: new Uint8Array(arrayBuffer),
            width: canvasW,
            height: canvasH,
          });
        },
        'image/jpeg',
        quality
      );
    };
    img.onerror = () => reject(new Error('Failed to load image for PDF conversion'));
    img.src = source.dataUrl;
  });
}

/**
 * Creates a standard PDF 1.4 document Blob from a list of images
 */
export async function buildPdfFromImages(
  images: PdfImageSource[],
  options: PdfBuilderOptions
): Promise<Blob> {
  if (!images || images.length === 0) {
    throw new Error('No images provided for PDF generation.');
  }

  const { pageSize, orientation, marginMm, onProgress } = options;
  const marginPoints = (pageSize === 'fit' ? 0 : marginMm) * MM_TO_POINTS;

  // Process all images to JPEGs
  const processedImages: Array<{
    jpegBytes: Uint8Array;
    width: number;
    height: number;
  }> = [];

  for (let i = 0; i < images.length; i++) {
    onProgress?.(i + 1, images.length);
    const result = await renderImageToJpeg(images[i]);
    processedImages.push(result);
  }

  // PDF Structure:
  // Obj 1: Catalog
  // Obj 2: Pages
  // For each page i (0-based):
  //   Obj (3 + i*3): Page Object
  //   Obj (4 + i*3): Content Stream
  //   Obj (5 + i*3): Image XObject
  const numPages = processedImages.length;
  const totalObjects = 2 + numPages * 3;

  const chunks: BlobPart[] = [];
  const textEncoder = new TextEncoder();
  const offsets: number[] = new Array(totalObjects + 1).fill(0);

  let currentOffset = 0;
  function writeString(str: string) {
    const bytes = textEncoder.encode(str);
    chunks.push(bytes as unknown as BlobPart);
    currentOffset += bytes.length;
  }

  function writeBytes(bytes: Uint8Array) {
    chunks.push(bytes as unknown as BlobPart);
    currentOffset += bytes.length;
  }

  function markObject(id: number) {
    offsets[id] = currentOffset;
  }

  // 1. PDF Header (with binary comment for binary detection)
  writeString('%PDF-1.4\n%\xFF\xFF\xFF\xFF\n');

  // 2. Catalog (Obj 1)
  markObject(1);
  writeString('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  // 3. Pages (Obj 2)
  markObject(2);
  const pageKidsRefs = [];
  for (let i = 0; i < numPages; i++) {
    pageKidsRefs.push(`${3 + i * 3} 0 R`);
  }
  writeString(`2 0 obj\n<< /Type /Pages /Kids [${pageKidsRefs.join(' ')}] /Count ${numPages} >>\nendobj\n`);

  // 4. Individual Pages
  for (let i = 0; i < numPages; i++) {
    const imgData = processedImages[i];
    const pageObjId = 3 + i * 3;
    const contentObjId = 4 + i * 3;
    const imageObjId = 5 + i * 3;

    // Calculate Page Dimensions in points (72 points = 1 inch)
    let pageW = 595.28;
    let pageH = 841.89;

    if (pageSize === 'fit') {
      // 1 px ≈ 0.75 points (at standard 96 DPI screen resolution)
      pageW = Math.max(72, imgData.width * 0.75);
      pageH = Math.max(72, imgData.height * 0.75);
    } else {
      const standard = PAGE_DIMS_POINTS[pageSize] || PAGE_DIMS_POINTS.a4;
      const isImageLandscape = imgData.width > imgData.height;

      if (orientation === 'landscape' || (orientation === 'auto' && isImageLandscape)) {
        pageW = standard.height;
        pageH = standard.width;
      } else {
        pageW = standard.width;
        pageH = standard.height;
      }
    }

    // Available drawing area inside margins
    const availableW = Math.max(10, pageW - marginPoints * 2);
    const availableH = Math.max(10, pageH - marginPoints * 2);

    const aspect = imgData.width / imgData.height;
    let drawW = availableW;
    let drawH = availableW / aspect;

    if (drawH > availableH) {
      drawH = availableH;
      drawW = availableH * aspect;
    }

    // Centered coordinates on page
    const posX = marginPoints + (availableW - drawW) / 2;
    const posY = marginPoints + (availableH - drawH) / 2;

    // Content Stream draws the image matrix: q <w> 0 0 <h> <x> <y> cm /Im0 Do Q
    const contentStream = `q ${drawW.toFixed(3)} 0 0 ${drawH.toFixed(3)} ${posX.toFixed(3)} ${posY.toFixed(3)} cm /Im${i} Do Q\n`;
    const contentBytes = textEncoder.encode(contentStream);

    // Write Page Object
    markObject(pageObjId);
    writeString(
      `${pageObjId} 0 obj\n<<\n  /Type /Page\n  /Parent 2 0 R\n  /MediaBox [0 0 ${pageW.toFixed(3)} ${pageH.toFixed(3)}]\n  /Contents ${contentObjId} 0 R\n  /Resources <<\n    /ProcSet [/PDF /ImageC]\n    /XObject << /Im${i} ${imageObjId} 0 R >>\n  >>\n>>\nendobj\n`
    );

    // Write Content Stream Object
    markObject(contentObjId);
    writeString(
      `${contentObjId} 0 obj\n<< /Length ${contentBytes.length} >>\nstream\n`
    );
    writeBytes(contentBytes);
    writeString('\nendstream\nendobj\n');

    // Write Image XObject
    markObject(imageObjId);
    writeString(
      `${imageObjId} 0 obj\n<<\n  /Type /XObject\n  /Subtype /Image\n  /Width ${imgData.width}\n  /Height ${imgData.height}\n  /ColorSpace /DeviceRGB\n  /BitsPerComponent 8\n  /Filter /DCTDecode\n  /Length ${imgData.jpegBytes.length}\n>>\nstream\n`
    );
    writeBytes(imgData.jpegBytes);
    writeString('\nendstream\nendobj\n');
  }

  // 5. Cross Reference Table (xref)
  const xrefOffset = currentOffset;
  writeString(`xref\n0 ${totalObjects + 1}\n`);
  writeString('0000000000 65535 f \n');
  for (let i = 1; i <= totalObjects; i++) {
    const offsetStr = String(offsets[i]).padStart(10, '0');
    writeString(`${offsetStr} 00000 n \n`);
  }

  // 6. Trailer & EOF
  writeString(
    `trailer\n<<\n  /Size ${totalObjects + 1}\n  /Root 1 0 R\n>>\nstartxref\n${xrefOffset}\n%%EOF\n`
  );

  return new Blob(chunks, { type: 'application/pdf' });
}
