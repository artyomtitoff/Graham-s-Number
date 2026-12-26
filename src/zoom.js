// ---------------------------------------------------------------------------
// Hierarchical scale representation for Graham's number scale range.
//
// Graham's number G cannot be stored or computed as a number. Instead of using
// conventional floating-point coordinates across the whole range, we model the
// zoom as a single continuous parameter `u` in [0, 1] and map it to a
// "tower" scale representation:
//
//   Scale is described as a power tower of tens:
//       T_0(m) = 10^m
//       T_1(m) = 10^(10^m)
//       T_2(m) = 10^(10^(10^m))   ...
//
//   where `level` is the number of exponentiations and `mantissa` m is a float.
//   The mantissa ranges are chosen so that adjacent levels connect continuously:
//   T_L(m_lo) == T_{L-1}(M), i.e. the scale is continuous across level changes.
//
// The slider is split into two regimes:
//
//   1. "feel" regime  (u in [0, FEEL_U)): N grows as a normal number, roughly
//      from 2 to 1e9. Here the visual actually changes as you zoom (tiles shrink,
//      aggregates form). The mapping is log-distributed so equal slider steps
//      give equal multiplicative N changes -> natural zoom feel.
//
//   2. "symbolic" regime (u in [FEEL_U, 1]): N exceeds any renderable number.
//      The visual is a fixed statistical aggregate (mathematically correct: the
//      grid really is that large). The display walks through increasingly tall
//      power towers (10^100, 10^(10^100), ...) and finally the symbolic G state.
//
// For RENDERING we never need the true N once it is astronomically large: we
// only need tiles-per-pixel, which becomes "infinitely many" (full aggregation).
// So we clamp the render value to RENDER_MAX. The exact (symbolic) N is carried
// only for the on-screen indicator.
// ---------------------------------------------------------------------------

export const RENDER_MAX = 2e6; // clamp for rendering; above this, pure aggregation
export const M = 308; // max mantissa (10^M ~ float max)
export const FEEL_U = 0.5; // half the slider = interactive (visually changing) regime

// Feel regime bounds (N from N_FEEL_MIN to N_FEEL_MAX).
export const N_FEEL_MIN = 2;
export const N_FEEL_MAX = 1e9;

// Lower mantissa bound for each tower level so levels connect continuously.
// T_L(m_lo(L)) must equal T_{L-1}(M).
function mLo(level) {
  if (level === 0) return Math.log10(N_FEEL_MIN); // connects to feel regime
  return Math.log10(M); // 10^(log10 M) = M
}

// Evaluate the tower T_level(m) as a (possibly clamped) float for rendering.
// Returns RENDER_MAX for any level/mantissa whose value overflows or exceeds
// the renderable range — in that regime the visual is a statistical aggregate.
function towerRender(level, mantissa) {
  if (level === 0) {
    return Math.min(Math.pow(10, mantissa), RENDER_MAX);
  }
  return RENDER_MAX; // tower value overflows float -> clamp for rendering
}

// Describe the scale for a given zoom parameter u in [0,1].
// Returns an object used by both the renderer (Nrender) and the indicator.
export function scaleFromZoom(u) {
  u = clamp(u, 0, 1);

  // --- Full-grid symbolic state ---
  if (u >= 1 - 1e-7) {
    return {
      regime: 'symbolic',
      phase: 'full',
      level: 6,
      mantissa: 0,
      isSymbolic: true,
      approaching: false,
      fullGrid: true,
      Nrender: RENDER_MAX,
      Ntrue: null, // symbolic G
    };
  }

  // --- Feel regime: normal, visually-changing numbers ---
  if (u < FEEL_U) {
    const t = u / FEEL_U; // 0..1
    const logN =
      Math.log10(N_FEEL_MIN) +
      t * (Math.log10(N_FEEL_MAX) - Math.log10(N_FEEL_MIN));
    const N = Math.pow(10, logN);
    return {
      regime: 'feel',
      phase: 'feel',
      level: 0,
      mantissa: logN,
      isSymbolic: false,
      approaching: false,
      fullGrid: false,
      Nrender: Math.min(N, RENDER_MAX),
      Ntrue: N,
    };
  }

  // --- Symbolic regime: walk through power towers toward G ---
  const t = (u - FEEL_U) / (1 - FEEL_U); // 0..1

  // Split the symbolic regime into tower phases plus a final "approaching G".
  // phases: [0]=level0 continued (10^m, m 9..308), [1..4]=tower levels 1..4,
  // [5]=approaching G.
  const PHASE_COUNT = 6;
  const phase = Math.min(Math.floor(t * PHASE_COUNT), PHASE_COUNT - 1);
  const ft = (t * PHASE_COUNT) - phase; // fractional position within phase

  // Phase 0: continue level 0, mantissa from log10(N_FEEL_MAX)=9 up to M=308.
  if (phase === 0) {
    const m = 9 + ft * (M - 9);
    return {
      regime: 'symbolic',
      phase: 'tower',
      level: 0,
      mantissa: m,
      isSymbolic: true,
      approaching: false,
      fullGrid: false,
      Nrender: RENDER_MAX,
      Ntrue: null,
    };
  }

  // Phases 1..4: tower levels 1..4. mantissa from mLo(level) to M.
  if (phase >= 1 && phase <= 4) {
    const level = phase;
    const m = mLo(level) + ft * (M - mLo(level));
    return {
      regime: 'symbolic',
      phase: 'tower',
      level,
      mantissa: m,
      isSymbolic: true,
      approaching: false,
      fullGrid: false,
      Nrender: RENDER_MAX,
      Ntrue: null,
    };
  }

  // Final phase: approaching G.
  return {
    regime: 'symbolic',
    phase: 'approach',
    level: 5,
    mantissa: M,
    isSymbolic: true,
    approaching: true,
    fullGrid: false,
    Nrender: RENDER_MAX,
    Ntrue: null,
  };
}

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

// The natural multiplicative zoom step (per unit of ln(factor)) used by
// wheel / pinch / buttons. Tuned so a factor of ~1.2 feels like a small,
// smooth step in the interactive regime.
export const ZOOM_SENSITIVITY = 0.05;
