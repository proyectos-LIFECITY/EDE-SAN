import { PdfViewer } from './pdfViewer.js?v=9';
import { ModelViewer } from './modelViewer.js?v=9';

const $ = (id) => document.getElementById(id);

const state = {
  manifest: null,
  sheets: [],
  pageToSheet: new Map(), // nº de página PDF -> índice de plano
  current: 0,             // índice del plano actual
  returnSheet: 0,         // plano al que volver desde la vista 3D
  in3D: false,
};

let pdf, model;

async function main() {
  const manifest = await fetch('data/manifest.json').then((r) => {
    if (!r.ok) throw new Error('No se encontró data/manifest.json');
    return r.json();
  });
  state.manifest = manifest;
  state.sheets = manifest.sheets || [];

  $('project-title').textContent = manifest.project || 'Planos';
  $('sheet-count').textContent = state.sheets.length + ' planos';
  $('project-meta').textContent = manifest.exportedAt
    ? 'Exportado: ' + manifest.exportedAt
    : '';

  state.sheets.forEach((s, i) => { if (s.page) state.pageToSheet.set(s.page, i); });

  buildSidebar();
  wireToolbar();

  pdf = new PdfViewer({
    canvas: $('pdf-canvas'),
    annotationLayer: $('annotation-layer'),
    scrollEl: $('pdf-scroll'),
    onPageChanged: syncSheetFromPage,
  });
  model = new ModelViewer($('model-canvas-wrap'));

  $('pdf-loading').textContent = 'Cargando documento…';
  await pdf.load(manifest.pdf || 'data/planos.pdf');
  $('pdf-loading').hidden = true;

  await showSheet(0);
  await pdf.fitToWidth();
}

/* ---------- Panel de planos (izquierda, siempre visible) ---------- */
function buildSidebar() {
  const ul = $('sheet-list');
  ul.innerHTML = '';
  state.sheets.forEach((s, i) => {
    const li = document.createElement('li');
    li.className = 'sheet-item';
    li.dataset.index = i;
    li.innerHTML =
      `<span class="num">${escapeHtml(s.number || '')}</span>` +
      `<span class="name">${escapeHtml(s.name || s.id || ('Plano ' + (i + 1)))}</span>`;
    li.addEventListener('click', () => onSheetClick(i));
    ul.appendChild(li);
  });

  $('search').addEventListener('input', (e) => {
    const q = e.target.value.toLowerCase().trim();
    [...ul.children].forEach((li) => {
      const s = state.sheets[+li.dataset.index];
      const hay = ((s.number || '') + ' ' + (s.name || '') + ' ' + (s.id || '')).toLowerCase();
      li.style.display = !q || hay.includes(q) ? '' : 'none';
    });
  });
}

function onSheetClick(i) {
  // Si estábamos en 3D, volvemos a la vista de planos al elegir uno.
  if (state.in3D) exit3D({ restore: false });
  showSheet(i);
}

function highlightSidebar(i) {
  const ul = $('sheet-list');
  [...ul.children].forEach((li) =>
    li.classList.toggle('active', +li.dataset.index === i));
  const active = ul.querySelector('.sheet-item.active');
  if (active) active.scrollIntoView({ block: 'nearest' });
}

/* ---------- Navegación de planos ---------- */
async function showSheet(i, { keepZoom = true } = {}) {
  if (i < 0 || i >= state.sheets.length) return;
  state.current = i;
  const s = state.sheets[i];
  highlightSidebar(i);
  $('sheet-label').textContent = (s.number ? s.number + ' · ' : '') + (s.name || s.id || '');
  $('prev').disabled = i === 0;
  $('next').disabled = i === state.sheets.length - 1;
  await pdf.goToPage(s.page || (i + 1), { notify: false });
  updateZoomLabel();
}

// Cuando un enlace interno del PDF salta a otra página, sincroniza el panel.
function syncSheetFromPage(pageNum) {
  const idx = state.pageToSheet.get(pageNum);
  if (idx != null) {
    state.current = idx;
    const s = state.sheets[idx];
    highlightSidebar(idx);
    $('sheet-label').textContent = (s.number ? s.number + ' · ' : '') + (s.name || s.id || '');
    $('prev').disabled = idx === 0;
    $('next').disabled = idx === state.sheets.length - 1;
  }
}

/* ---------- Barra de herramientas ---------- */
function wireToolbar() {
  $('prev').addEventListener('click', () => showSheet(state.current - 1));
  $('next').addEventListener('click', () => showSheet(state.current + 1));
  $('zoom-in').addEventListener('click', async () => { await pdf.setScale(pdf.scale * 1.2); updateZoomLabel(); });
  $('zoom-out').addEventListener('click', async () => { await pdf.setScale(pdf.scale / 1.2); updateZoomLabel(); });
  $('zoom-fit').addEventListener('click', async () => { await pdf.fitToWidth(); updateZoomLabel(); });
  $('btn-3d').addEventListener('click', enter3D);
  $('btn-back').addEventListener('click', () => exit3D({ restore: true }));

  document.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT') return;
    if (state.in3D) { if (e.key === 'Escape') exit3D({ restore: true }); return; }
    if (e.key === 'ArrowDown' || e.key === 'PageDown') showSheet(state.current + 1);
    if (e.key === 'ArrowUp' || e.key === 'PageUp') showSheet(state.current - 1);
  });
}

function updateZoomLabel() { $('zoom-level').textContent = Math.round(pdf.scale * 100) + '%'; }

/* ---------- Vista 3D ---------- */
async function enter3D() {
  state.returnSheet = state.current;   // recordamos el plano para el botón "Volver"
  state.in3D = true;
  $('pdf-stage').hidden = true;
  $('model-stage').hidden = false;
  $('btn-3d').disabled = true;

  const s = state.sheets[state.current];
  const url = (s && s.model) || state.manifest.model || 'data/model.glb';
  $('model-info').textContent = '3D · vista por defecto de Revit';
  $('model-loading').hidden = false;
  try {
    await model.load(url);
    model.start();
  } catch (e) {
    $('model-info').textContent = 'No se pudo cargar el modelo 3D';
    console.error(e);
  }
  $('model-loading').hidden = true;
}

function exit3D({ restore }) {
  state.in3D = false;
  model.stop();
  $('model-stage').hidden = true;
  $('pdf-stage').hidden = false;
  $('btn-3d').disabled = false;
  if (restore) showSheet(state.returnSheet);
}

/* ---------- util ---------- */
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

main().catch((e) => {
  console.error(e);
  $('pdf-loading').hidden = false;
  $('pdf-loading').textContent = 'Error: ' + e.message;
});
