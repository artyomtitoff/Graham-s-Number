// ---------------------------------------------------------------------------
// Formatting of the scale indicator. Distinguishes exact symbolic values from
// numeric approximations. Never fabricates a precise value for G.
// ---------------------------------------------------------------------------

// Format a mantissa for display: integers when close to one, else one decimal.
function fmtM(m) {
  const r = Math.round(m);
  if (Math.abs(m - r) < 0.05) return String(r);
  return m.toFixed(1);
}

// Comma-separated integer for reasonably small exact counts.
function formatInteger(n) {
  if (!isFinite(n)) return '∞';
  return Math.round(n)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

// A power tower string for a (level, mantissa): 10^m, 10^(10^m), ...
function towerString(level, mantissa) {
  const inner = `10^${fmtM(mantissa)}`;
  if (level <= 0) return inner;
  let s = inner;
  for (let i = 0; i < level; i++) s = `10^(${s})`;
  return s;
}

// Format a ratio (tiles per pixel) that may be tiny or enormous.
function formatRatio(r) {
  if (!isFinite(r)) return '∞';
  if (r === 0) return '0';
  if (r >= 0.01 && r < 1e6) {
    // tabular-friendly: trim trailing zeros
    return parseFloat(r.toFixed(3)).toString();
  }
  // very small or very large -> scientific
  return r.toExponential(2).replace('e', '×10^');
}

// Produce the four indicator strings from a scale descriptor.
// pixelWidth: canvas width in device pixels (for tiles/px).
export function formatScale(scale, pixelWidth) {
  let visible, readable, perPxStr;

  if (scale.fullGrid) {
    visible = 'G × G tiles';
    readable = 'Graham’s Number · G';
    perPxStr = '≈ G / px';
  } else if (scale.regime === 'feel') {
    const N = scale.Ntrue;
    visible = `${formatInteger(N)} × ${formatInteger(N)} tiles`;
    readable = formatInteger(N);
    // Use the true N (not the render-clamped value) so the indicator is honest.
    const perPxTrue = pixelWidth > 0 ? N / pixelWidth : 0;
    perPxStr = `≈ ${formatRatio(perPxTrue)} / px`;
  } else if (scale.approaching) {
    visible = '→ G × G tiles';
    readable = '→ G (approaching)';
    perPxStr = `≈ ${towerString(scale.level, scale.mantissa)} / px`;
  } else {
    // symbolic power-tower regime
    const tower = towerString(scale.level, scale.mantissa);
    visible = `${tower} × ${tower} tiles`;
    readable = tower;
    perPxStr = `≈ ${tower} / px`;
  }

  const zoom = `${Math.round(scale._u != null ? scale._u * 100 : 0)}%`;

  return { visible, perPx: perPxStr, zoom, readable };
}
