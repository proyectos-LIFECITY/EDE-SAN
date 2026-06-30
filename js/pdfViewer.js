// Visor PDF basado en PDF.js. Renderiza páginas y reconoce los enlaces
// internos del documento (hipervínculos entre planos) y externos.
import * as pdfjsLib from '../vendor/pdfjs/pdf.min.mjs';

pdfjsLib.GlobalWorkerOptions.workerSrc =
  new URL('../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;

export class PdfViewer {
  /**
   * @param {object} o
   * @param {HTMLCanvasElement} o.canvas
   * @param {HTMLElement} o.annotationLayer
   * @param {HTMLElement} o.scrollEl   contenedor con scroll
   * @param {(page:number)=>void} o.onPageChanged  notifica cambio de página (para sincronizar el panel)
   */
  constructor(o) {
    this.canvas = o.canvas;
    this.ctx = o.canvas.getContext('2d');
    this.annotationLayer = o.annotationLayer;
    this.scrollEl = o.scrollEl;
    this.onPageChanged = o.onPageChanged || (() => {});
    this.pdf = null;
    this.page = 1;
    this.scale = 1.2;
    this.numPages = 0;
    this._chain = null;
    this._rasterTask = null;
  }

  async load(url) {
    this.pdf = await pdfjsLib.getDocument({ url }).promise;
    this.numPages = this.pdf.numPages;
    return this.numPages;
  }

  async goToPage(n, { notify = true } = {}) {
    if (!this.pdf) return;
    n = Math.max(1, Math.min(this.numPages, n));
    this.page = n;
    await this._render();
    if (notify) this.onPageChanged(this.page);
  }

  async setScale(scale) {
    this.scale = Math.max(0.2, Math.min(6, scale));
    await this._render();
    return this.scale;
  }

  async fitToWidth() {
    if (!this.pdf) return;
    const pg = await this.pdf.getPage(this.page);
    const unscaled = pg.getViewport({ scale: 1 });
    const avail = this.scrollEl.clientWidth - 48; // padding
    return this.setScale(avail / unscaled.width);
  }

  // Los renders se ejecutan estrictamente en serie sobre el mismo canvas
  // (PDF.js no admite dos a la vez). Encadenamos cada petición tras la anterior.
  _render() {
    const page = this.page;
    const scale = this.scale;
    this._chain = (this._chain || Promise.resolve())
      .catch(() => {})
      .then(() => this._renderOnce(page, scale));
    return this._chain;
  }

  async _renderOnce(pageNum, scale) {
    const pg = await this.pdf.getPage(pageNum);
    const viewport = pg.getViewport({ scale });
    const ratio = window.devicePixelRatio || 1;

    this.canvas.width = Math.floor(viewport.width * ratio);
    this.canvas.height = Math.floor(viewport.height * ratio);
    this.canvas.style.width = Math.floor(viewport.width) + 'px';
    this.canvas.style.height = Math.floor(viewport.height) + 'px';
    this.annotationLayer.style.width = Math.floor(viewport.width) + 'px';
    this.annotationLayer.style.height = Math.floor(viewport.height) + 'px';

    // Los enlaces (capa de anotaciones) sólo dependen de la página, no del
    // rasterizado: se dibujan ya para que sean navegables de inmediato.
    await this._renderAnnotations(pg, viewport);
    this.scrollEl.scrollTop = 0;

    // Rasterizado de la página (best-effort). Se cancela el anterior para no
    // solapar operaciones sobre el mismo canvas; no se espera su promesa.
    if (this._rasterTask) { try { this._rasterTask.cancel(); } catch (e) { /* */ } }
    try {
      this._rasterTask = pg.render({
        canvasContext: this.ctx,
        viewport,
        transform: ratio !== 1 ? [ratio, 0, 0, ratio, 0, 0] : null,
      });
      this._rasterTask.promise.catch(() => { /* cancelado/superado */ });
    } catch (e) { /* canvas ocupado: se repinta en el siguiente render */ }
  }

  async _renderAnnotations(pg, viewport) {
    const annotations = await pg.getAnnotations({ intent: 'display' });
    this.annotationLayer.innerHTML = '';

    for (const a of annotations) {
      if (a.subtype !== 'Link') continue;
      const isInternal = a.dest != null;
      const isExternal = !!a.url;
      if (!isInternal && !isExternal) continue;

      const r = viewport.convertToViewportRectangle(a.rect);
      const el = document.createElement(isExternal ? 'a' : 'div');
      el.className = 'linkAnnotation';
      el.style.left = Math.min(r[0], r[2]) + 'px';
      el.style.top = Math.min(r[1], r[3]) + 'px';
      el.style.width = Math.abs(r[0] - r[2]) + 'px';
      el.style.height = Math.abs(r[1] - r[3]) + 'px';

      if (isExternal) {
        el.href = a.url;
        el.target = '_blank';
        el.rel = 'noopener noreferrer';
        el.title = a.url;
      } else {
        el.title = 'Ir al plano enlazado';
        el.addEventListener('click', async (ev) => {
          ev.preventDefault();
          const targetPage = await this._destToPage(a.dest);
          if (targetPage) this.goToPage(targetPage);
        });
      }
      this.annotationLayer.appendChild(el);
    }
  }

  // Resuelve un destino GoTo (array explícito o nombre) a número de página.
  async _destToPage(dest) {
    try {
      let explicit = dest;
      if (typeof dest === 'string') explicit = await this.pdf.getDestination(dest);
      if (!Array.isArray(explicit) || !explicit.length) return null;
      const ref = explicit[0];
      const idx = await this.pdf.getPageIndex(ref);
      return idx + 1;
    } catch (e) {
      console.warn('No se pudo resolver el enlace interno', e);
      return null;
    }
  }
}
