// ---------------------------------------------------------------------------
// GRAHAM'S NUMBER — Infinite Scale Explorer
// Orchestrates the WebGL2 renderer, the hierarchical zoom state, and all
// interaction (pinch, wheel, drag, double-tap, buttons, slider, palette).
// ---------------------------------------------------------------------------

import { Renderer } from './renderer.js';
import { PALETTES, paletteRgbArray, averagePaletteRgb } from './palettes.js';
import {
  scaleFromZoom,
  clamp,
  ZOOM_SENSITIVITY,
} from './zoom.js';
import { formatScale } from './format.js';

const canvas = document.getElementById('grid');

let renderer;
try {
  renderer = new Renderer(canvas);
} catch (err) {
  // Show the REAL error, not a generic message, so any future issue is obvious.
  const msg = (err && err.message) ? err.message : String(err);
  const isWebGL = /WebGL2 is not supported/i.test(msg);
  document.body.innerHTML =
    '<div style="color:#eee;font-family:sans-serif;padding:24px;max-width:640px">' +
    '<h2 style="color:#ff6b6b;margin:0 0 8px">This visualization could not start</h2>' +
    '<p style="line-height:1.5">' +
    (isWebGL
      ? 'Your browser does not support WebGL2. Please use a recent version of ' +
        'Chrome, Safari, Firefox or Edge (WebGL2 is required for this GPU-based ' +
        'visualization).'
      : 'An error occurred while starting the renderer:<br><br>' +
        '<code style="color:#ffd479;word-break:break-word">' +
        msg.replace(/</g, '&lt;') +
        '</code>') +
    '</p></div>';
  console.error(err);
  throw err;
}

// ----- State -----------------------------------------------------------------
const state = {
  zoomU: 0.04, // ~10 tiles per side at start
  offsetX: 0,
  offsetY: 0,
  paletteIndex: 0,
};

const els = {
  scaleVisible: document.getElementById('scaleVisible'),
  scalePerPx: document.getElementById('scalePerPx'),
  scaleZoom: document.getElementById('scaleZoom'),
  scaleReadable: document.getElementById('scaleReadable'),
  fullgridBadge: document.getElementById('fullgridBadge'),
  zoomIn: document.getElementById('zoomIn'),
  zoomOut: document.getElementById('zoomOut'),
  zoomSlider: document.getElementById('zoomSlider'),
  fitBtn: document.getElementById('fitBtn'),
  resetBtn: document.getElementById('resetBtn'),
  fsBtn: document.getElementById('fsBtn'),
  paletteSelector: document.getElementById('paletteSelector'),
};

// ----- Palette UI -----------------------------------------------------------
function buildPaletteSelector() {
  els.paletteSelector.innerHTML = '';
  PALETTES.forEach((palette, i) => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'palette-chip' + (i === state.paletteIndex ? ' active' : '');
    chip.setAttribute('aria-label', palette.name + ' palette');
    chip.setAttribute('aria-pressed', i === state.paletteIndex ? 'true' : 'false');

    const swatch = document.createElement('span');
    swatch.className = 'swatch';
    palette.colors.forEach((c) => {
      const dot = document.createElement('span');
      dot.style.background = c;
      swatch.appendChild(dot);
    });

    const name = document.createElement('span');
    name.className = 'palette-name';
    name.textContent = palette.name;

    chip.appendChild(swatch);
    chip.appendChild(name);
    chip.addEventListener('click', () => selectPalette(i));
    els.paletteSelector.appendChild(chip);
  });
}

function selectPalette(i) {
  state.paletteIndex = i;
  const palette = PALETTES[i];
  renderer.setPalette(paletteRgbArray(palette), averagePaletteRgb(palette));
  // Update active highlight without rebuilding.
  Array.from(els.paletteSelector.children).forEach((chip, idx) => {
    const active = idx === i;
    chip.classList.toggle('active', active);
    chip.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
}

// ----- Scale / indicator ----------------------------------------------------
function currentScale() {
  const s = scaleFromZoom(state.zoomU);
  s._u = state.zoomU;
  return s;
}

function updateIndicator() {
  const s = currentScale();
  const fmt = formatScale(s, canvas.width);
  els.scaleVisible.textContent = fmt.visible;
  els.scalePerPx.textContent = fmt.perPx;
  els.scaleZoom.textContent = fmt.zoom;
  els.scaleReadable.textContent = fmt.readable;
  els.fullgridBadge.hidden = !s.fullGrid;
  // slider fill
  const pct = (state.zoomU * 100).toFixed(2);
  els.zoomSlider.style.setProperty('--slider-fill', pct + '%');
}

// ----- Zoom core ------------------------------------------------------------
// Set the zoom parameter while keeping the given screen anchor point fixed.
function applyZoom(newU, anchorPx, anchorPy) {
  const W = canvas.clientWidth;
  const H = canvas.clientHeight;
  const oldScale = currentScale();
  const N = oldScale.Nrender;
  const Nv = N * (H / W);

  // Tile coord under the anchor before the change.
  const tx0 = state.offsetX + (anchorPx / W) * N;
  const ty0 = state.offsetY + (anchorPy / H) * Nv;

  state.zoomU = clamp(newU, 0, 1);

  const newScale = currentScale();
  const N2 = newScale.Nrender;
  const Nv2 = N2 * (H / W);

  // Keep the anchor tile fixed.
  state.offsetX = tx0 - (anchorPx / W) * N2;
  state.offsetY = ty0 - (anchorPy / H) * Nv2;

  syncSlider();
  updateIndicator();
}

function zoomBy(factor, anchorPx, anchorPy) {
  const newU = state.zoomU + ZOOM_SENSITIVITY * Math.log(factor);
  applyZoom(newU, anchorPx, anchorPy);
}

function center() {
  return [canvas.clientWidth / 2, canvas.clientHeight / 2];
}

function syncSlider() {
  // Map zoomU (0..1) onto the slider range (0..1000).
  const v = Math.round(state.zoomU * 1000);
  if (document.activeElement !== els.zoomSlider) {
    els.zoomSlider.value = String(v);
  }
}

// ----- Interaction ----------------------------------------------------------
const pointers = new Map(); // pointerId -> {x, y}
let dragLast = null; // last position for single-pointer drag
let downInfo = null; // {x, y, time, moved} for the current single-pointer press
let pinchLastDist = null;
let lastTapTime = 0; // timestamp of the last completed tap

const TAP_MAX_MOVE = 10; // px
const TAP_MAX_TIME = 300; // ms

function pointerDist(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

canvas.addEventListener('pointerdown', (e) => {
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

  if (pointers.size === 1) {
    dragLast = { x: e.clientX, y: e.clientY };
    downInfo = { x: e.clientX, y: e.clientY, time: Date.now(), moved: false };
  } else if (pointers.size === 2) {
    const [a, b] = [...pointers.values()];
    pinchLastDist = pointerDist(a, b);
    dragLast = null;
    downInfo = null;
  }
});

canvas.addEventListener('pointermove', (e) => {
  if (!pointers.has(e.pointerId)) return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

  if (pointers.size >= 2) {
    // Pinch zoom around the midpoint.
    const [a, b] = [...pointers.values()];
    const dist = pointerDist(a, b);
    if (pinchLastDist != null && dist > 0) {
      const factor = dist / pinchLastDist;
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      zoomBy(factor, mx, my);
    }
    pinchLastDist = dist;
    return;
  }

  if (pointers.size === 1 && dragLast) {
    const dx = e.clientX - dragLast.x;
    const dy = e.clientY - dragLast.y;
    if (downInfo && Math.abs(dx) + Math.abs(dy) > TAP_MAX_MOVE) downInfo.moved = true;

    const scale = currentScale();
    const k = scale.Nrender / canvas.clientWidth; // tiles per pixel
    state.offsetX -= dx * k;
    state.offsetY += dy * k;

    dragLast = { x: e.clientX, y: e.clientY };
    updateIndicator();
  }
});

function endPointer(e) {
  if (!pointers.has(e.pointerId)) return;
  const wasPinch = pointers.size >= 2;
  pointers.delete(e.pointerId);

  if (wasPinch) {
    if (pointers.size < 2) pinchLastDist = null;
    if (pointers.size === 1) {
      // resume drag with the remaining pointer (mark as moved so it's not a tap)
      const p = [...pointers.values()][0];
      dragLast = { x: p.x, y: p.y };
      downInfo = { x: p.x, y: p.y, time: Date.now(), moved: true };
    }
    return;
  }

  // Single-pointer tap detection for double-tap zoom.
  if (downInfo && !downInfo.moved) {
    const now = Date.now();
    if (now - lastTapTime < TAP_MAX_TIME) {
      // double tap -> zoom in at the second tap point
      zoomBy(0.5, downInfo.x, downInfo.y);
      lastTapTime = 0;
    } else {
      lastTapTime = now;
    }
  }
  dragLast = null;
  downInfo = null;
}

canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);

// Mouse wheel zoom (desktop). Scroll down -> zoom out.
canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    const factor = Math.exp(e.deltaY * 0.0015);
    zoomBy(factor, e.clientX, e.clientY);
  },
  { passive: false }
);

// Buttons.
els.zoomIn.addEventListener('click', () => {
  const [cx, cy] = center();
  zoomBy(0.5, cx, cy); // zoom in = factor < 1
});
els.zoomOut.addEventListener('click', () => {
  const [cx, cy] = center();
  zoomBy(2, cx, cy);
});

els.zoomSlider.addEventListener('input', () => {
  const newU = parseFloat(els.zoomSlider.value) / 1000;
  const [cx, cy] = center();
  applyZoom(newU, cx, cy);
});

els.fitBtn.addEventListener('click', () => {
  applyZoom(1, canvas.clientWidth / 2, canvas.clientHeight / 2);
});
els.resetBtn.addEventListener('click', () => {
  state.offsetX = 0;
  state.offsetY = 0;
  applyZoom(0.04, canvas.clientWidth / 2, canvas.clientHeight / 2);
});
els.fsBtn.addEventListener('click', () => {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen?.();
  } else {
    document.exitFullscreen?.();
  }
});

// Prevent the browser from interpreting gestures as page zoom / scroll.
canvas.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
canvas.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
canvas.addEventListener('gesturestart', (e) => e.preventDefault());

// ----- Resize / orientation -------------------------------------------------
function handleResize() {
  renderer.resize();
  updateIndicator();
}
window.addEventListener('resize', handleResize);
window.addEventListener('orientationchange', () => setTimeout(handleResize, 200));

// ----- Render loop ----------------------------------------------------------
function frame() {
  const scale = currentScale();
  renderer.render(scale, state.offsetX, state.offsetY);
  requestAnimationFrame(frame);
}

// ----- Boot -----------------------------------------------------------------
buildPaletteSelector();
selectPalette(state.paletteIndex);
handleResize();
syncSlider();
updateIndicator();
requestAnimationFrame(frame);
