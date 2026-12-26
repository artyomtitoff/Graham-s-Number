// Six predefined six-color palettes.
// Colors are stored as hex strings; the renderer converts them to normalized RGB.

export const PALETTES = [
  {
    name: 'OCEAN',
    colors: ['#14213D', '#1D5D8F', '#2A9D8F', '#76C7B7', '#B8E0D2', '#E9CBA7'],
  },
  {
    name: 'SUNSET',
    colors: ['#4A1942', '#7B2D43', '#D65A50', '#F08A4B', '#F2C14E', '#F7D6BF'],
  },
  {
    name: 'FOREST',
    colors: ['#183A2E', '#285943', '#607C46', '#93A66B', '#C5B58A', '#E8DFC8'],
  },
  {
    name: 'NORDIC',
    colors: ['#202A44', '#465775', '#708DA6', '#A8C5D8', '#D2E0E8', '#F1F4F5'],
  },
  {
    name: 'NEON',
    colors: ['#7400B8', '#6930C3', '#4EA8DE', '#48BFE3', '#80FF72', '#FF4D9D'],
  },
  {
    name: 'EARTH',
    colors: ['#343A40', '#A44A3F', '#C66B3D', '#D9A441', '#87966B', '#D6C6AA'],
  },
];

// Convert a #RRGGBB hex string to a normalized [r, g, b] array (0..1).
export function hexToRgb(hex) {
  const h = hex.replace('#', '');
  const r = parseInt(h.slice(0, 2), 16) / 255;
  const g = parseInt(h.slice(2, 4), 16) / 255;
  const b = parseInt(h.slice(4, 6), 16) / 255;
  return [r, g, b];
}

// Return the palette colors as a flat Float32Array of 6 * 3 normalized values,
// in the order the shader expects (uPalette[0..5], each vec3).
export function paletteRgbArray(palette) {
  const arr = new Float32Array(18);
  for (let i = 0; i < 6; i++) {
    const [r, g, b] = hexToRgb(palette.colors[i]);
    arr[i * 3] = r;
    arr[i * 3 + 1] = g;
    arr[i * 3 + 2] = b;
  }
  return arr;
}

// Average of all six palette colors, used as the statistical aggregate when
// tiles become far smaller than a single pixel.
export function averagePaletteRgb(palette) {
  const rgb = paletteRgbArray(palette);
  let r = 0,
    g = 0,
    b = 0;
  for (let i = 0; i < 6; i++) {
    r += rgb[i * 3];
    g += rgb[i * 3 + 1];
    b += rgb[i * 3 + 2];
  }
  return [r / 6, g / 6, b / 6];
}
