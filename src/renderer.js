// ---------------------------------------------------------------------------
// WebGL2 renderer. A single full-screen quad is drawn; the fragment shader
// procedurally generates the tile grid from tile coordinates. No tiles are
// stored or enumerated — everything is computed per-pixel on the GPU.
//
// Three rendering regimes driven by tiles-per-pixel:
//   * tilesPerPx <= 1  -> crisp single tile + subtle grid lines
//   * 1 < tilesPerPx < 50  -> statistical aggregation (3x3 sub-samples)
//   * tilesPerPx >= 50  -> global average color (full aggregation)
// ---------------------------------------------------------------------------

const VERT = `#version 300 es
in vec2 aPos;
void main() {
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

const FRAG = `#version 300 es
precision highp float;
precision highp int;

uniform vec2  uRes;        // device pixels (width, height)
uniform float uN;          // tiles across the viewport width (render-clamped)
uniform float uOffsetX;    // tile coord at the left edge
uniform float uOffsetY;    // tile coord at the bottom edge
uniform vec3  uPalette[6]; // six palette colors (normalized RGB)
uniform vec3  uGlobalAvg;  // precomputed average color for full aggregation

out vec4 fragColor;

// Deterministic, hierarchical, self-similar 6-color index from a tile
// coordinate. Each 2x2 block level (bit pair) contributes 2 bits; the result
// is reduced mod 6. Periodic with period 1024 (= 2^10) so panning stays
// consistent at any zoom. The same coordinate always yields the same color.
int colorIndex(vec2 tile) {
  int ix = int(mod(tile.x, 1024.0));
  int iy = int(mod(tile.y, 1024.0));
  int idx = 0;
  // Unrolled with CONSTANT shift amounts. GLSL ES requires the shift amount
  // of << and >> to be a constant expression; a loop variable is rejected by
  // several drivers (notably iOS/Metal). Unrolling keeps the identical pattern.
  idx = (idx << 2) | (((ix >> 0) & 1) | (((iy >> 0) & 1) << 1));
  idx = (idx << 2) | (((ix >> 1) & 1) | (((iy >> 1) & 1) << 1));
  idx = (idx << 2) | (((ix >> 2) & 1) | (((iy >> 2) & 1) << 1));
  idx = (idx << 2) | (((ix >> 3) & 1) | (((iy >> 3) & 1) << 1));
  idx = (idx << 2) | (((ix >> 4) & 1) | (((iy >> 4) & 1) << 1));
  idx = (idx << 2) | (((ix >> 5) & 1) | (((iy >> 5) & 1) << 1));
  idx = (idx << 2) | (((ix >> 6) & 1) | (((iy >> 6) & 1) << 1));
  idx = (idx << 2) | (((ix >> 7) & 1) | (((iy >> 7) & 1) << 1));
  idx = (idx << 2) | (((ix >> 8) & 1) | (((iy >> 8) & 1) << 1));
  idx = (idx << 2) | (((ix >> 9) & 1) | (((iy >> 9) & 1) << 1));
  return idx % 6;
}

vec3 tileColor(vec2 tile) {
  return uPalette[colorIndex(tile)];
}

void main() {
  vec2 uv = gl_FragCoord.xy / uRes;        // bottom-left origin, 0..1

  // Tile coordinates across the viewport. uN tiles span the width; the
  // height spans uN * (H/W) so tiles remain square.
  float tx = uOffsetX + uv.x * uN;
  float ty = uOffsetY + uv.y * uN * (uRes.y / uRes.x);

  float tilePx = uRes.x / uN;             // pixels per tile
  float tilesPerPx = 1.0 / tilePx;        // tiles per pixel

  vec3 col;

  if (tilesPerPx <= 1.0) {
    // Crisp single tile, with subtle grid lines at tile boundaries.
    vec3 c = tileColor(vec2(tx, ty));
    float fx = fract(tx);
    float fy = fract(ty);
    float edgeX = min(fx, 1.0 - fx) * tilePx;
    float edgeY = min(fy, 1.0 - fy) * tilePx;
    float edge = min(edgeX, edgeY);
    float line = 1.0 - smoothstep(0.0, 1.0, edge);
    c = mix(c, vec3(0.035, 0.035, 0.06), line * 0.5);
    col = c;
  } else if (tilesPerPx < 25.0) {
    // Statistical aggregation: average a 3x3 grid of sub-samples across the
    // tile range this pixel covers.
    float sx = floor(tx);
    float sy = floor(ty);
    float fx0 = fract(tx);
    float fy0 = fract(ty);
    vec3 sum = vec3(0.0);
    for (int j = 0; j < 3; j++) {
      for (int i = 0; i < 3; i++) {
        float ax = (float(i) + 0.5) / 3.0;
        float ay = (float(j) + 0.5) / 3.0;
        float px = sx + fx0 + ax * tilesPerPx;
        float py = sy + fy0 + ay * tilesPerPx;
        sum += tileColor(vec2(px, py));
      }
    }
    col = sum / 9.0;
  } else {
    // Far below a pixel: the honest statistical aggregate is the global mean.
    col = uGlobalAvg;
  }

  fragColor = vec4(col, 1.0);
}`;

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = canvas.getContext('webgl2', {
      antialias: false,
      alpha: false,
      premultipliedAlpha: false,
      powerPreference: 'high-performance',
    });
    if (!gl) {
      throw new Error('WebGL2 is not supported in this browser.');
    }
    this.gl = gl;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this._uniforms = {};
    this._initProgram();
    this._initGeometry();
    this.resize();
  }

  _compile(type, src) {
    const gl = this.gl;
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const log = gl.getShaderInfoLog(sh);
      gl.deleteShader(sh);
      throw new Error('Shader compile error: ' + log);
    }
    return sh;
  }

  _initProgram() {
    const gl = this.gl;
    const vs = this._compile(gl.VERTEX_SHADER, VERT);
    const fs = this._compile(gl.FRAGMENT_SHADER, FRAG);
    const prog = gl.createProgram();
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error('Program link error: ' + gl.getProgramInfoLog(prog));
    }
    this.program = prog;
    const u = this._uniforms;
    u.res = gl.getUniformLocation(prog, 'uRes');
    u.n = gl.getUniformLocation(prog, 'uN');
    u.offsetX = gl.getUniformLocation(prog, 'uOffsetX');
    u.offsetY = gl.getUniformLocation(prog, 'uOffsetY');
    u.palette = gl.getUniformLocation(prog, 'uPalette');
    u.globalAvg = gl.getUniformLocation(prog, 'uGlobalAvg');
  }

  _initGeometry() {
    const gl = this.gl;
    // Full-screen quad as two triangles.
    const verts = new Float32Array([
      -1, -1,
      1, -1,
      -1, 1,
      -1, 1,
      1, -1,
      1, 1,
    ]);
    this.buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
    this.vertCount = 6;
  }

  resize() {
    const dpr = this.dpr;
    const w = Math.max(1, Math.floor(this.canvas.clientWidth * dpr));
    const h = Math.max(1, Math.floor(this.canvas.clientHeight * dpr));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.gl.viewport(0, 0, this.canvas.width, this.canvas.height);
  }

  // Set the active palette. rgb: Float32Array(18) (6 vec3). avg: [r,g,b].
  setPalette(rgb, avg) {
    const gl = this.gl;
    gl.useProgram(this.program);
    gl.uniform3fv(this._uniforms.palette, rgb);
    gl.uniform3fv(this._uniforms.globalAvg, avg);
  }

  render(scale, offsetX, offsetY) {
    const gl = this.gl;
    gl.useProgram(this.program);
    // (Re)bind the fullscreen quad geometry and its attribute.
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    const loc = gl.getAttribLocation(this.program, 'aPos');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

    gl.uniform2f(this._uniforms.res, this.canvas.width, this.canvas.height);
    gl.uniform1f(this._uniforms.n, scale.Nrender);
    gl.uniform1f(this._uniforms.offsetX, offsetX);
    gl.uniform1f(this._uniforms.offsetY, offsetY);
    gl.drawArrays(gl.TRIANGLES, 0, this.vertCount);
  }
}
