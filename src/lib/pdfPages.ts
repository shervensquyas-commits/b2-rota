// Converte um PDF (ex.: CAF enviada pelo WhatsApp) em imagens de página, no próprio telemóvel.
export async function pdfToImages(file: Blob, maxPages = 6, width = 2000, onPage?: (done: number, total: number) => void): Promise<Blob[]> {
  const pdfjs = await import('pdfjs-dist');
  const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  pdfjs.GlobalWorkerOptions.workerSrc = worker;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const out: Blob[] = [];
  for (let i = 1; i <= Math.min(doc.numPages, maxPages); i++) {
    const page = await doc.getPage(i);
    const base = page.getViewport({ scale: 1 });
    const vp = page.getViewport({ scale: Math.min(3, width / base.width) });
    const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    const ctx = c.getContext('2d')!; ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    out.push(await new Promise<Blob>((res, rej) => c.toBlob(b => (b ? res(b) : rej(new Error('pdf'))), 'image/jpeg', 0.88)));
    onPage?.(i, Math.min(doc.numPages, maxPages));
  }
  await doc.destroy();
  return out;
}
