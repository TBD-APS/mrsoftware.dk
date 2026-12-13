import * as pdfjs from '/offline/pdf/pdf.mjs';
// PDF.js uses a fake worker inside this dedicated worker. Import the worker
// module locally before getDocument so nested workers and blob URLs are unnecessary.
globalThis.pdfjsWorker = await import('/offline/pdf/pdf.worker.mjs');
pdfjs.GlobalWorkerOptions.workerSrc = '/offline/pdf/pdf.worker.mjs';

self.onmessage = async ({ data: { bytes, maxPages, maxChars } }) => {
  const task = pdfjs.getDocument({
    data: new Uint8Array(bytes), isEvalSupported: false, useWasm: false, disableFontFace: true,
    useSystemFonts: false, cMapUrl: '/offline/pdf/cmaps/', cMapPacked: true,
    standardFontDataUrl: '/offline/pdf/standard_fonts/', useWorkerFetch: false, stopAtErrors: true,
  });
  // Password-protected PDFs have no interactive password prompt in this pilot.
  task.onPassword = () => { void task.destroy(); };
  try {
    const pdf = await task.promise;
    if (pdf.numPages > maxPages) throw new RangeError('This PDF has more than 40 pages.');
    const pages = [];
    let total = 0;
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      try {
        const { items } = await page.getTextContent();
        const text = items.map(item => 'str' in item ? item.str : '').join(' ').replace(/\s+/gu, ' ').trim();
        total += text.length;
        if (total > maxChars) throw new RangeError('The extracted text is too large for this pilot.');
        pages.push(text);
      } finally { page.cleanup(); }
    }
    if (!total) throw new RangeError('No selectable text found. Run OCR before importing scanned pages.');
    self.postMessage({ pages });
  } catch (error) {
    self.postMessage({ error: error instanceof RangeError ? error.message : 'Could not read the PDF. It may be damaged or password-protected.' });
  } finally { void task.destroy().catch(() => {}); }
};
