import type { HangarUiState, PaletteDefinition, RgbaTuple } from '../contracts/render';
import type {
  EnemyEntity,
  ParticleEntity,
  ProjectileEntity,
  SimSnapshot,
} from '../contracts/sim';
import type { EnemyKind } from '../contracts/vault';
import {
  HANGAR_LAYOUT,
  PAUSE_MENU_OPTIONS,
  getSelectedPauseAction,
} from './hangar-hud-pass';

type V3 = [number, number, number];

const PHI = (1 + Math.sqrt(5)) / 2;
const DISPLAY = '"Iowan Old Style", Palatino, "Palatino Linotype", Georgia, serif';
const UI = '"Avenir Next", "Segoe UI", "Gill Sans", sans-serif';

let glowBudget = 8;

const DAWN = {
  night: '#12324F',
  sky: '#7EB6D9',
  horizon: '#F6C56B',
  gold: '#E39B3B',
  goldDeep: '#C47A2C',
  cream: '#FFF6E4',
  white: '#FFFFFF',
  coral: '#FF6F61',
  coralDeep: '#E25B4C',
  sea: '#2E6F97',
  seaDeep: '#163E5C',
  ink: '#1A3350',
};

export interface SacredImpulseStatus {
  cooldown: number;
  max: number;
  active: boolean;
}

export interface SacredFrame {
  snapshot: SimSnapshot;
  prev: SimSnapshot;
  alpha: number;
  hangar: HangarUiState | null;
  elapsed: number;
  impulse: SacredImpulseStatus;
  palette: PaletteDefinition;
  ceremony: boolean;
  shakeScale: number;
}

interface Edge {
  a: number;
  b: number;
}

function normalize(v: V3): V3 {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

function buildEdges(verts: readonly V3[], minD: number, maxD: number): Edge[] {
  const edges: Edge[] = [];
  for (let i = 0; i < verts.length; i++) {
    for (let j = i + 1; j < verts.length; j++) {
      const d = Math.hypot(
        verts[i]![0] - verts[j]![0],
        verts[i]![1] - verts[j]![1],
        verts[i]![2] - verts[j]![2],
      );
      if (d >= minD && d <= maxD) edges.push({ a: i, b: j });
    }
  }
  return edges;
}

const ICOSA_VERTS: readonly V3[] = (
  [
    [-1, PHI, 0],
    [1, PHI, 0],
    [-1, -PHI, 0],
    [1, -PHI, 0],
    [0, -1, PHI],
    [0, 1, PHI],
    [0, -1, -PHI],
    [0, 1, -PHI],
    [PHI, 0, -1],
    [PHI, 0, 1],
    [-PHI, 0, -1],
    [-PHI, 0, 1],
  ] as const
).map((v) => normalize([v[0], v[1], v[2]]));

const TETRA_A: readonly V3[] = (
  [
    [1, 1, 1],
    [1, -1, -1],
    [-1, 1, -1],
    [-1, -1, 1],
  ] as const
).map((v) => normalize([v[0], v[1], v[2]]));

const TETRA_B: readonly V3[] = TETRA_A.map((v) => [-v[0], -v[1], -v[2]]);

const ICOSA_EDGES = buildEdges(ICOSA_VERTS, 0.9, 1.2);
const TETRA_EDGES: readonly Edge[] = [
  { a: 0, b: 1 },
  { a: 0, b: 2 },
  { a: 0, b: 3 },
  { a: 1, b: 2 },
  { a: 1, b: 3 },
  { a: 2, b: 3 },
];
const TETRA_FACES: readonly [number, number, number][] = [
  [0, 1, 2],
  [0, 1, 3],
  [0, 2, 3],
  [1, 2, 3],
];

function buildFaces(edges: readonly Edge[], count: number): [number, number, number][] {
  const linked = new Set(edges.map((edge) => (edge.a < edge.b ? `${edge.a},${edge.b}` : `${edge.b},${edge.a}`)));
  const has = (a: number, b: number): boolean =>
    linked.has(a < b ? `${a},${b}` : `${b},${a}`);
  const faces: [number, number, number][] = [];
  for (let i = 0; i < count; i++) {
    for (let j = i + 1; j < count; j++) {
      if (!has(i, j)) continue;
      for (let k = j + 1; k < count; k++) {
        if (has(j, k) && has(i, k)) faces.push([i, j, k]);
      }
    }
  }
  return faces;
}

const ICOSA_FACES = buildFaces(ICOSA_EDGES, ICOSA_VERTS.length);

export function sacredMeshStats(): { icosahedronEdges: number; tetrahedronEdges: number } {
  return {
    icosahedronEdges: ICOSA_EDGES.length,
    tetrahedronEdges: TETRA_EDGES.length,
  };
}

function rotX(v: V3, a: number): V3 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [v[0], v[1] * c - v[2] * s, v[1] * s + v[2] * c];
}

function rotY(v: V3, a: number): V3 {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return [v[0] * c + v[2] * s, v[1], -v[0] * s + v[2] * c];
}

function project(v: V3, spin: number, tilt: number): [number, number, number] {
  const r = rotY(rotX(v, tilt), spin);
  const z = r[2] + 2.6;
  const p = 2.15 / z;
  return [r[0] * p, r[1] * p, z];
}

function mixRgb(a: RgbaTuple, hex: string, t: number): string {
  const n = parseInt(hex.slice(1), 16);
  const br = (n >> 16) & 255;
  const bg = (n >> 8) & 255;
  const bb = n & 255;
  const r = Math.round((a[0] * 255) * t + br * (1 - t));
  const g = Math.round((a[1] * 255) * t + bg * (1 - t));
  const b = Math.round((a[2] * 255) * t + bb * (1 - t));
  return `rgb(${r}, ${g}, ${b})`;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + 180) % 360 + 360) % 360 - 180;
  if (diff < -180) diff += 360;
  return a + diff * t;
}

function fillMesh(
  ctx: CanvasRenderingContext2D,
  verts: readonly V3[],
  faces: readonly [number, number, number][],
  cx: number,
  cy: number,
  radius: number,
  spin: number,
  tilt: number,
  color: string,
  highlight: string,
): void {
  const pts = verts.map((v) => project(v, spin, tilt));
  const ordered = faces
    .map((face) => {
      const z =
        ((pts[face[0]]?.[2] ?? 0) + (pts[face[1]]?.[2] ?? 0) + (pts[face[2]]?.[2] ?? 0)) / 3;
      return { face, z };
    })
    .sort((a, b) => a.z - b.z);
  ctx.save();
  ctx.lineJoin = 'round';
  for (const { face, z } of ordered) {
    const a = pts[face[0]];
    const b = pts[face[1]];
    const c = pts[face[2]];
    if (!a || !b || !c) continue;
    const light = Math.max(0, Math.min(1, (z - 1.7) / 1.8));
    ctx.beginPath();
    ctx.moveTo(cx + a[0] * radius, cy + a[1] * radius);
    ctx.lineTo(cx + b[0] * radius, cy + b[1] * radius);
    ctx.lineTo(cx + c[0] * radius, cy + c[1] * radius);
    ctx.closePath();
    ctx.globalAlpha = 0.72 + light * 0.28;
    ctx.fillStyle = color;
    ctx.fill();
    ctx.globalAlpha = 0.08 + light * 0.42;
    ctx.fillStyle = highlight;
    ctx.fill();
  }
  ctx.restore();
}

function strokeMesh(
  ctx: CanvasRenderingContext2D,
  verts: readonly V3[],
  edges: readonly Edge[],
  cx: number,
  cy: number,
  radius: number,
  spin: number,
  tilt: number,
  color: string,
  glow: string,
  width: number,
): void {
  const pts = verts.map((v) => project(v, spin, tilt));
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (glowBudget > 0) {
    ctx.shadowColor = glow;
    ctx.shadowBlur = Math.min(glowBudget, Math.max(4, radius * 0.28));
  }
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  for (const edge of edges) {
    const p = pts[edge.a];
    const q = pts[edge.b];
    if (!p || !q) continue;
    ctx.moveTo(cx + p[0] * radius, cy + p[1] * radius);
    ctx.lineTo(cx + q[0] * radius, cy + q[1] * radius);
  }
  ctx.stroke();
  ctx.restore();
}

function drawMerkaba(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  spin: number,
  color: string,
  second: string,
  width: number,
): void {
  fillMesh(ctx, TETRA_A, TETRA_FACES, x, y, radius, spin, 0.55, color, DAWN.white);
  fillMesh(ctx, TETRA_B, TETRA_FACES, x, y, radius * 0.92, spin + 0.15, 0.55, second, DAWN.cream);
  strokeMesh(ctx, TETRA_A, TETRA_EDGES, x, y, radius, spin, 0.55, DAWN.white, color, Math.max(1.1, width * 0.7));
  strokeMesh(ctx, TETRA_B, TETRA_EDGES, x, y, radius * 0.92, spin + 0.15, 0.55, color, color, Math.max(1, width * 0.55));
}

function drawIcosa(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  spin: number,
  color: string,
  width: number,
  highlight = DAWN.sky,
): void {
  fillMesh(ctx, ICOSA_VERTS, ICOSA_FACES, x, y, radius, spin, 0.4, color, highlight);
  strokeMesh(ctx, ICOSA_VERTS, ICOSA_EDGES, x, y, radius, spin, 0.4, highlight, color, Math.max(1, width * 0.65));
}

function drawHalo(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  rotation: number,
  color: string,
  width: number,
  alpha = 0.9,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rotation);
  ctx.beginPath();
  ctx.ellipse(0, 0, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2);
  ctx.strokeStyle = color;
  ctx.globalAlpha *= alpha;
  ctx.lineWidth = width;
  if (glowBudget > 0) {
    ctx.shadowColor = color;
    ctx.shadowBlur = Math.min(glowBudget, 12);
  }
  ctx.stroke();
  ctx.restore();
}

function drawTorusField(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  spin: number,
  color: string,
  alpha: number,
): void {
  const rings = glowBudget > 0 ? 5 : 3;
  for (let i = 0; i < rings; i++) {
    const tilt = spin + i * 0.55;
    drawHalo(
      ctx,
      x,
      y,
      radius,
      radius * (0.28 + i * 0.08),
      tilt,
      color,
      1.25,
      alpha * (0.35 + i * 0.08),
    );
  }
}

function drawBurst(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  spin: number,
  color: string,
): void {
  drawHalo(ctx, x, y, radius, radius, 0, color, 2, 0.85);
  drawHalo(ctx, x, y, radius * 0.62, radius * 0.62, spin, DAWN.cream, 1.2, 0.7);
  drawMerkaba(ctx, x, y, radius * 0.45, spin, color, DAWN.cream, 1.3);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(spin);
  ctx.strokeStyle = color;
  ctx.globalAlpha = 0.8;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    ctx.moveTo(Math.cos(a) * radius * 0.2, Math.sin(a) * radius * 0.2);
    ctx.lineTo(Math.cos(a) * radius, Math.sin(a) * radius);
  }
  ctx.stroke();
  ctx.restore();
}

export class SacredStage {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private camX = 0;
  private camY = -180;
  private camReady = false;
  private cssW = 1;
  private cssH = 1;
  private scale = 1;
  private worldScale = 1;
  private originX = 0;
  private originY = 0;
  private dpr = 1;
  private compact = false;
  private portrait = false;
  private safe = { top: 0, right: 0, bottom: 0, left: 0 };

  constructor(parent: HTMLElement = document.body) {
    const canvas = document.createElement('canvas');
    canvas.id = 'sacred-stage';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText = [
      'position:fixed',
      'inset:0',
      'width:100vw',
      'height:100dvh',
      'z-index:4',
      'pointer-events:none',
      'background:transparent',
    ].join(';');
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Sacred stage needs a 2D canvas');
    this.canvas = canvas;
    this.ctx = ctx;
    parent.appendChild(canvas);
    this.resize();
  }

  resize(): void {
    const cssW = Math.max(1, window.innerWidth);
    const cssH = Math.max(1, window.innerHeight);
    this.compact = Math.min(cssW, cssH) < 760;
    this.portrait = cssH > cssW + 40;
    const dprCap = this.compact ? 2 : 2.5;
    const dpr = Math.min(dprCap, Math.max(1, window.devicePixelRatio || 1));
    this.dpr = dpr;
    this.cssW = cssW;
    this.cssH = cssH;
    this.safe = readSafeArea();
    this.canvas.width = Math.floor(cssW * dpr);
    this.canvas.height = Math.floor(cssH * dpr);
    this.scale = Math.min(cssW / 600, cssH / 400);
    this.worldScale = this.compact
      ? Math.max(this.scale, Math.min(cssW, cssH) / 230)
      : this.scale;
    this.originX = (cssW - 600 * this.scale) * 0.5;
    this.originY = (cssH - 400 * this.scale) * 0.5;
  }

  render(frame: SacredFrame): void {
    if (
      Math.abs(window.innerWidth - this.cssW) > 0.5 ||
      Math.abs(window.innerHeight - this.cssH) > 0.5 ||
      Math.abs((window.devicePixelRatio || 1) - this.dpr) > 0.01
    ) {
      this.resize();
    }
    glowBudget = this.compact ? 0 : 8;
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.cssW, this.cssH);

    const gold = mixRgb(frame.palette.colors[1], DAWN.gold, frame.ceremony ? 0 : 0.42);
    const coral = mixRgb(frame.palette.colors[2], DAWN.coral, frame.ceremony ? 0 : 0.38);
    const snap = frame.snapshot;
    this.followCamera(snap, frame.shakeScale, frame.elapsed);

    this.drawHeaven(frame.elapsed, gold, !frame.ceremony && frame.snapshot.phase !== 'hangar');
    if (frame.ceremony) {
      this.drawCeremony(frame.elapsed, gold, coral);
      return;
    }

    if (snap.phase === 'hangar' && frame.hangar) {
      this.drawHangar(frame.hangar, frame.elapsed, gold, coral);
      return;
    }

    this.drawSortie(frame, gold, coral);
  }

  private followCamera(snap: SimSnapshot, shakeScale: number, elapsed: number): void {
    const leadX = snap.player.x + Math.max(-110, Math.min(110, snap.player.vx * 13));
    const leadY = snap.player.y + Math.max(-70, Math.min(70, snap.player.vy * 9));
    if (!this.camReady || snap.phase === 'hangar') {
      this.camX = leadX;
      this.camY = leadY;
      this.camReady = true;
    } else {
      this.camX = lerp(this.camX, leadX, 0.14);
      this.camY = lerp(this.camY, leadY, 0.12);
    }
    const amp = Math.min(16, snap.screenShake * 2.4 * shakeScale);
    this.camX += Math.sin(elapsed * 73 + snap.tick) * amp;
    this.camY += Math.cos(elapsed * 91 + snap.tick) * amp * 0.65;
  }

  private world(wx: number, wy: number): [number, number] {
    const s = this.worldScale;
    const ox = (this.cssW - 600 * s) * 0.5;
    const oy = (this.cssH - 400 * s) * 0.5;
    const vx = 300 + (wx - this.camX);
    const vy = 200 + (wy - this.camY);
    return [ox + vx * s, oy + vy * s];
  }

  private px(virtual: number, axis: 'x' | 'y'): number {
    return axis === 'x'
      ? this.originX + virtual * this.scale
      : this.originY + virtual * this.scale;
  }

  private drawHeaven(elapsed: number, gold: string, reserveHud = false): void {
    const ctx = this.ctx;
    const sky = ctx.createLinearGradient(0, 0, 0, this.cssH);
    sky.addColorStop(0, '#12324F');
    sky.addColorStop(0.42, '#7EB6D9');
    sky.addColorStop(0.72, '#F7D7A1');
    sky.addColorStop(1, '#F6C56B');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, this.cssW, this.cssH);

    const sunX = this.cssW * 0.62;
    const sunY = this.cssH * 0.62;
    const sun = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, this.cssW * 0.38);
    sun.addColorStop(0, 'rgba(255,255,255,0.95)');
    sun.addColorStop(0.18, 'rgba(246,197,107,0.85)');
    sun.addColorStop(0.45, 'rgba(255,111,97,0.18)');
    sun.addColorStop(1, 'rgba(255,111,97,0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, this.cssW, this.cssH);

    for (let i = 0; i < 48; i++) {
      const sx = ((i * 97) % 1000) / 1000 * this.cssW;
      const sy = ((i * 53) % 700) / 1000 * this.cssH * 0.62;
      const tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(elapsed * 1.4 + i));
      ctx.globalAlpha = tw * 0.75;
      ctx.fillStyle = i % 4 === 0 ? DAWN.gold : DAWN.white;
      ctx.fillRect(sx, sy, i % 5 === 0 ? 2.2 : 1.3, i % 5 === 0 ? 2.2 : 1.3);
    }
    ctx.globalAlpha = 1;

    if (!reserveHud) {
      drawTorusField(ctx, this.cssW * 0.22, this.cssH * 0.24, 70 + this.scale * 18, elapsed * 0.25, DAWN.cream, 0.45);
      if (!this.compact) {
        drawTorusField(ctx, this.cssW * 0.78, this.cssH * 0.3, 90 + this.scale * 16, -elapsed * 0.18, gold, 0.35);
        drawIcosa(ctx, this.cssW * 0.14, this.cssH * 0.16, 34 + this.scale * 6, elapsed * 0.4, DAWN.cream, 1.1);
      }
      drawIcosa(ctx, this.cssW * 0.86, this.cssH * 0.18, 46 + this.scale * 8, -elapsed * 0.3, DAWN.cream, 1.15, DAWN.white);
      drawMerkaba(ctx, this.cssW * 0.5, this.cssH * 0.2, 58 + this.scale * 10, elapsed * 0.22, gold, DAWN.cream, 1.3);
    }

    this.drawCloudBand(this.cssH * 0.5, 1.35, elapsed * 0.35 + this.camX * 0.004, 0.16);
    this.drawCloudBand(this.cssH * 0.62, 1.05, elapsed * 0.7 + this.camX * 0.01, 0.28);
    if (!this.compact) this.drawCloudBand(this.cssH * 0.72, 0.85, elapsed * 1.1 + this.camX * 0.02, 0.4);
  }

  private drawCloudBand(y: number, scale: number, elapsed: number, alpha: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = alpha;
    for (let i = -1; i < 8; i++) {
      const x = ((i * 220 + elapsed * 18 * scale) % (this.cssW + 280)) - 140;
      const puff = ctx.createRadialGradient(x, y, 4, x, y, 78 * scale);
      puff.addColorStop(0, 'rgba(255,255,255,0.95)');
      puff.addColorStop(0.55, 'rgba(255,246,228,0.55)');
      puff.addColorStop(1, 'rgba(255,246,228,0)');
      ctx.fillStyle = puff;
      ctx.beginPath();
      ctx.ellipse(x, y, 90 * scale, 28 * scale, 0, 0, Math.PI * 2);
      ctx.ellipse(x + 46 * scale, y + 6, 64 * scale, 22 * scale, 0, 0, Math.PI * 2);
      ctx.ellipse(x - 40 * scale, y + 8, 54 * scale, 18 * scale, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawDistantRings(elapsed: number, gold: string): void {
    const rings = [
      { x: -520, y: -760, r: 120, depth: 0.18 },
      { x: 640, y: -540, r: 86, depth: 0.28 },
      { x: -180, y: -980, r: 150, depth: 0.12 },
      { x: 260, y: -360, r: 64, depth: 0.4 },
    ];
    const top = 156 + this.safe.top;
    const bottom = this.cssH - this.safe.bottom - 150;
    for (const ring of rings) {
      const [sx, sy] = this.parallaxPoint(ring.x, ring.y, ring.depth);
      if (sy < top || sy > bottom) continue;
      drawHalo(
        this.ctx,
        sx,
        sy,
        ring.r * (0.55 + ring.depth),
        ring.r * (0.18 + ring.depth * 0.2),
        elapsed * 0.15 + ring.depth,
        gold,
        1.4,
        0.22 + ring.depth * 0.25,
      );
    }
  }

  private parallaxPoint(wx: number, wy: number, depth: number): [number, number] {
    const s = this.worldScale * (0.35 + depth);
    const ox = (this.cssW - 600 * s) * 0.5;
    const oy = (this.cssH - 400 * s) * 0.5;
    const vx = 300 + (wx - this.camX * depth);
    const vy = 200 + (wy - this.camY * depth);
    return [ox + vx * s, oy + vy * s];
  }

  private drawSea(seaY: number, elapsed: number, gold: string): void {
    if (seaY > this.cssH + 40) return;
    const ctx = this.ctx;
    const top = Math.max(-20, seaY);
    const sea = ctx.createLinearGradient(0, top, 0, this.cssH);
    sea.addColorStop(0, 'rgba(126,182,217,0.2)');
    sea.addColorStop(0.18, '#2E6F97');
    sea.addColorStop(1, '#0E2A43');
    ctx.fillStyle = sea;
    ctx.fillRect(0, top, this.cssW, this.cssH - top + 20);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, top, this.cssW, this.cssH);
    ctx.clip();
    for (let i = 0; i < 4; i++) {
      drawTorusField(
        ctx,
        this.cssW * (0.2 + i * 0.22),
        top + 36 + (i % 2) * 28,
        40 + i * 10,
        elapsed * 0.4 + i,
        i % 2 === 0 ? gold : DAWN.cream,
        0.28,
      );
    }
    ctx.restore();
    const glow = ctx.createLinearGradient(0, top - 18, 0, top + 22);
    glow.addColorStop(0, 'rgba(255,246,228,0)');
    glow.addColorStop(0.5, 'rgba(255,246,228,0.95)');
    glow.addColorStop(1, 'rgba(246,197,107,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, top - 18, this.cssW, 40);
  }

  private drawCeremony(elapsed: number, gold: string, coral: string): void {
    const ctx = this.ctx;
    const x = this.cssW * 0.5;
    const y = this.portrait
      ? this.cssH * 0.16
      : this.cssH < 520
        ? this.cssH * 0.78
        : this.cssH * 0.58;
    drawTorusField(ctx, x, y, Math.min(this.cssW, this.cssH) * 0.22, elapsed * 0.35, DAWN.cream, 0.55);
    drawMerkaba(ctx, x, y, Math.min(this.cssW, this.cssH) * 0.16, elapsed * 0.45, gold, DAWN.white, 1.8);
    drawHalo(ctx, x, y, Math.min(this.cssW, this.cssH) * 0.2, 18, elapsed * 0.2, coral, 1.5, 0.7);
    for (let i = 0; i < 6; i++) {
      const a = elapsed * 0.3 + (i / 6) * Math.PI * 2;
      const r = Math.min(this.cssW, this.cssH) * 0.28;
      drawIcosa(
        ctx,
        x + Math.cos(a) * r,
        y + Math.sin(a) * r * 0.38,
        16,
        elapsed + i,
        DAWN.cream,
        1,
      );
    }
  }

  private drawSortie(frame: SacredFrame, gold: string, coral: string): void {
    const snap = frame.snapshot;
    const prev = frame.prev;
    const t = frame.alpha;
    const sea = this.world(this.camX, snap.seaLevel);
    this.drawDistantRings(frame.elapsed, gold);
    this.drawCloudBand(sea[1] - 150 * this.worldScale, 1.45, frame.elapsed * 0.4 + this.camX * 0.006, 0.2);
    this.drawCloudBand(sea[1] - 70 * this.worldScale, 1.05, frame.elapsed * 0.85 + this.camX * 0.016, 0.38);
    this.drawSea(sea[1], frame.elapsed, gold);

    for (const layer of snap.parallax) {
      const [x, y] = this.world(layer.x, layer.y);
      drawIcosa(this.ctx, x, y, 10 + layer.depth * 4, frame.elapsed * 0.2, 'rgba(255,246,228,0.45)', 1);
    }

    const particles = snap.particles;
    for (const part of particles) {
      if (part.isExplosion) continue;
      this.drawParticle(part, frame.elapsed, gold);
    }

    for (const enemy of snap.enemies) {
      if (!enemy.active) continue;
      const prevE = prev.enemies.find((e) => e.id === enemy.id);
      const x = prevE ? lerp(prevE.x, enemy.x, t) : enemy.x;
      const y = prevE ? lerp(prevE.y, enemy.y, t) : enemy.y;
      const ang = prevE ? lerpAngle(prevE.angleDeg, enemy.angleDeg, t) : enemy.angleDeg;
      const [sx, sy] = this.world(x, y);
      this.drawEnemy(enemy, sx, sy, (ang * Math.PI) / 180, frame.elapsed, coral, gold);
    }

    for (const shot of snap.projectiles) {
      const prevS = prev.projectiles.find((p) => p.id === shot.id);
      const x = prevS ? lerp(prevS.x, shot.x, t) : shot.x;
      const y = prevS ? lerp(prevS.y, shot.y, t) : shot.y;
      const [sx, sy] = this.world(x, y);
      this.drawShot(shot, sx, sy, frame.elapsed, gold, coral);
    }

    for (const part of particles) {
      if (!part.isExplosion) continue;
      const [sx, sy] = this.world(part.x, part.y);
      const life = part.maxTtl > 0 ? 1 - part.ttl / part.maxTtl : 0.5;
      drawBurst(this.ctx, sx, sy, (18 + life * 46) * this.worldScale, frame.elapsed * 2 + part.id, gold);
    }

    if (snap.ghostPose?.alive) {
      const [gx, gy] = this.world(snap.ghostPose.x, snap.ghostPose.y);
      drawMerkaba(this.ctx, gx, gy, 16 * this.worldScale, frame.elapsed, 'rgba(255,255,255,0.45)', DAWN.cream, 1);
    }

    this.drawPilot(snap, prev, t, frame, gold, coral, 1);
    if (snap.player2?.alive) this.drawPilot(snap, prev, t, frame, coral, gold, 2);

    this.drawFlightHud(snap, frame, gold, coral);
    if (snap.paused) this.drawPause(gold);
    if (snap.phase === 'gameover') this.drawDebrief(snap, gold, coral);
  }

  private drawPilot(
    snap: SimSnapshot,
    prev: SimSnapshot,
    alpha: number,
    frame: SacredFrame,
    gold: string,
    coral: string,
    slot: 1 | 2,
  ): void {
    const curr = slot === 1 ? snap.player : snap.player2;
    const previous = slot === 1 ? prev.player : prev.player2;
    if (!curr?.alive) return;
    const x = previous ? lerp(previous.x, curr.x, alpha) : curr.x;
    const y = previous ? lerp(previous.y, curr.y, alpha) : curr.y;
    const ang = previous ? lerpAngle(previous.angleDeg, curr.angleDeg, alpha) : curr.angleDeg;
    const [sx, sy] = this.world(x, y);
    const radius = (slot === 1 ? 40 : 32) * this.worldScale * (0.92 + curr.loadout.body * 0.02);
    const spin = frame.elapsed * (curr.boosting ? 1.4 : 0.55);
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate((ang * Math.PI) / 180);
    const plume = ctx.createRadialGradient(-radius * 0.2, 0, 4, -radius * 0.9, 0, radius * (curr.boosting ? 1.8 : 1.05));
    plume.addColorStop(0, 'rgba(255,255,255,0.95)');
    plume.addColorStop(0.35, curr.boosting ? coral : 'rgba(246,197,107,0.55)');
    plume.addColorStop(1, 'rgba(246,197,107,0)');
    ctx.fillStyle = plume;
    ctx.beginPath();
    ctx.ellipse(-radius * 0.85, 0, radius * (curr.boosting ? 1.35 : 0.75), radius * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
    drawHalo(ctx, -radius * 0.15, 0, radius * 1.15, radius * 0.38, spin * 0.6, DAWN.cream, 2.2, curr.boosting ? 0.9 : 0.45);
    drawHalo(ctx, 0, 0, radius * 1.45, radius * 1.45, 0, gold, 1.6, 0.35);
    const savedGlow = glowBudget;
    glowBudget = Math.max(glowBudget, 8);
    drawMerkaba(ctx, radius * 0.08, 0, radius, spin, gold, DAWN.white, 2.2);
    glowBudget = savedGlow;
    if (curr.weaponSpec.id === 1 && curr.firing) {
      this.ctx.strokeStyle = DAWN.white;
      this.ctx.lineWidth = 3;
      this.ctx.shadowColor = gold;
      this.ctx.beginPath();
      this.ctx.moveTo(radius, 0);
      this.ctx.lineTo(radius + 220 * this.worldScale, 0);
      this.ctx.stroke();
    }
    this.ctx.restore();
    if (slot === 1 && frame.impulse.active) {
      drawBurst(this.ctx, sx, sy, radius * 2.4, spin, gold);
    }
  }

  private drawEnemy(
    enemy: EnemyEntity,
    x: number,
    y: number,
    angle: number,
    elapsed: number,
    coral: string,
    gold: string,
  ): void {
    const kind = enemy.kind;
    const flashing = enemy.flashTicks > 0;
    const radius = enemyRadius(kind) * this.worldScale * (flashing ? 1.18 : 1);
    const spin = elapsed * 0.8 + enemy.id * 0.1;
    const flash = flashing ? DAWN.white : coral;
    const shade = flashing ? DAWN.white : DAWN.sky;
    if (flashing) {
      drawHalo(this.ctx, x, y, radius * 1.35, radius * 1.35, 0, DAWN.white, 3, 0.85);
    }
    if (kind === 'Boat' || kind === 'BigBoat' || kind === 'AceMarine') {
      drawHalo(this.ctx, x, y, radius * 1.4, radius * 0.45, 0, flash, 1.6, 0.9);
      drawMerkaba(this.ctx, x, y - radius * 0.2, radius * 0.7, spin, gold, flash, 1.3);
      return;
    }
    if (kind === 'Blimp') {
      drawTorusField(this.ctx, x, y, radius, spin * 0.4, flash, 0.85);
      drawIcosa(this.ctx, x, y, radius * 0.45, spin, gold, 1.2, shade);
      return;
    }
    if (kind === 'Dreadnought' || kind === 'SkyCarrier') {
      drawTorusField(this.ctx, x, y, radius * 1.15, spin * 0.35, gold, 0.55);
      drawMerkaba(this.ctx, x, y, radius, spin, flash, DAWN.white, 1.8);
      if (kind === 'SkyCarrier') {
        for (let i = 0; i < 3; i++) {
          const a = spin + (i / 3) * Math.PI * 2;
          drawIcosa(
            this.ctx,
            x + Math.cos(a) * radius * 1.3,
            y + Math.sin(a) * radius * 0.6,
            radius * 0.22,
            spin,
            DAWN.cream,
            1,
          );
        }
      }
      return;
    }
    this.ctx.save();
    this.ctx.translate(x, y);
    this.ctx.rotate(angle);
    drawIcosa(this.ctx, 0, 0, radius, spin, flash, kind === 'Ace' || kind === 'LaserAce' ? 1.8 : 1.35, shade);
    if (kind === 'Ace' || kind === 'LaserAce' || kind === 'Jet') {
      drawMerkaba(this.ctx, 0, 0, radius * 0.55, -spin, gold, DAWN.white, 1.1);
    }
    this.ctx.restore();
  }

  private drawShot(
    shot: ProjectileEntity,
    x: number,
    y: number,
    elapsed: number,
    gold: string,
    coral: string,
  ): void {
    const friendly = shot.owner === 'player';
    const color = friendly ? gold : coral;
    const r = (shot.kind === 'bomb' || shot.kind === 'flakshell' ? 10 : 6) * this.worldScale;
    if (shot.kind === 'laser' || shot.kind === 'elaser') {
      const len = (shot.beamLength ?? 80) * this.worldScale;
      const a = (shot.angleDeg * Math.PI) / 180;
      this.ctx.save();
      this.ctx.strokeStyle = friendly ? DAWN.white : coral;
      this.ctx.shadowColor = color;
      this.ctx.shadowBlur = 12;
      this.ctx.lineWidth = 2.4;
      this.ctx.beginPath();
      this.ctx.moveTo(x, y);
      this.ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
      this.ctx.stroke();
      this.ctx.restore();
      return;
    }
    if (shot.kind === 'lightningarc' && shot.arcPoints && shot.arcPoints.length > 1) {
      this.ctx.beginPath();
      shot.arcPoints.forEach((pt, i) => {
        const [px, py] = this.world(pt.x, pt.y);
        if (i === 0) this.ctx.moveTo(px, py);
        else this.ctx.lineTo(px, py);
      });
      this.ctx.strokeStyle = DAWN.cream;
      this.ctx.lineWidth = 1.6;
      this.ctx.stroke();
      return;
    }
    if (shot.kind === 'missile' || shot.kind === 'bomb') {
      drawMerkaba(this.ctx, x, y, r, elapsed * 3 + shot.id, color, DAWN.white, 1.2);
      return;
    }
    drawHalo(this.ctx, x, y, r, r * 0.55, elapsed * 2, color, 1.3, 0.95);
    this.ctx.save();
    this.ctx.translate(x, y);
    this.ctx.rotate(elapsed * 4 + shot.id);
    this.ctx.strokeStyle = color;
    this.ctx.lineWidth = 1.2;
    this.ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      this.ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    this.ctx.closePath();
    this.ctx.stroke();
    this.ctx.restore();
  }

  private drawParticle(part: ParticleEntity, elapsed: number, gold: string): void {
    const [x, y] = this.world(part.x, part.y);
    const life = part.maxTtl > 0 ? part.ttl / part.maxTtl : 0.5;
    this.ctx.globalAlpha = Math.max(0.15, life);
    drawHalo(this.ctx, x, y, 4 + (1 - life) * 10, 3 + (1 - life) * 6, elapsed, gold, 1, life);
    this.ctx.globalAlpha = 1;
  }

  private drawFlightHud(
    snap: SimSnapshot,
    frame: SacredFrame,
    gold: string,
    coral: string,
  ): void {
    const ctx = this.ctx;
    const margin = 16 + this.safe.left;
    const top = 74 + this.safe.top;
    const right = this.cssW - this.safe.right - 16;
    ctx.save();
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.font = `600 11px ${UI}`;
    ctx.fillStyle = DAWN.seaDeep;
    ctx.fillText('SCORE', margin, top);
    ctx.font = `700 ${this.compact ? 22 : 26}px ${DISPLAY}`;
    ctx.fillStyle = DAWN.ink;
    ctx.fillText(formatScore(snap.score), margin, top + 24);

    const hp = snap.player.maxHealth > 0 ? Math.max(0, snap.player.health / snap.player.maxHealth) : 0;
    const barW = this.compact ? 108 : 140;
    const barY = top + 32;
    roundRect(ctx, margin, barY, barW, 7, 4);
    ctx.fillStyle = 'rgba(22,62,92,0.28)';
    ctx.fill();
    roundRect(ctx, margin, barY, Math.max(4, barW * hp), 7, 4);
    ctx.fillStyle = hp < 0.34 ? coral : gold;
    ctx.fill();

    ctx.textAlign = 'right';
    ctx.font = `700 ${this.compact ? 18 : 22}px ${DISPLAY}`;
    ctx.fillStyle = snap.comboWarning ? coral : DAWN.ink;
    ctx.fillText(`x${snap.combo}`, right - (this.compact ? 96 : 120), top + 22);
    ctx.textAlign = 'left';

    const mission = snap.activeMissions[0];
    if (mission) {
      const progress = snap.missionProgress[mission.id];
      ctx.font = `600 11px ${UI}`;
      ctx.fillStyle = DAWN.seaDeep;
      const label = progress
        ? `${mission.title.toUpperCase()}  ${Math.floor(progress.current)}/${Math.floor(progress.target)}`
        : mission.title.toUpperCase();
      ctx.fillText(label.slice(0, this.compact ? 26 : 42), margin, top + 54);
    }

    const max = Math.max(1, frame.impulse.max);
    const ready = frame.impulse.cooldown <= 0;
    const ratio = ready ? 1 : 1 - frame.impulse.cooldown / max;
    const meterW = this.compact ? 132 : 168;
    const meterX = (this.cssW - meterW) * 0.5;
    const meterY = this.cssH - this.safe.bottom - (this.compact ? 132 : 108);
    ctx.textAlign = 'center';
    ctx.font = `600 10px ${UI}`;
    ctx.fillStyle = DAWN.ink;
    ctx.fillText(frame.impulse.active ? 'BURST' : ready ? 'BURST READY' : 'BURST', this.cssW * 0.5, meterY);
    roundRect(ctx, meterX, meterY + 6, meterW, 6, 3);
    ctx.fillStyle = 'rgba(255,246,228,0.45)';
    ctx.fill();
    roundRect(ctx, meterX, meterY + 6, meterW * ratio, 6, 3);
    ctx.fillStyle = gold;
    ctx.fill();
    ctx.restore();
  }

  private drawHangar(
    hangar: HangarUiState,
    elapsed: number,
    gold: string,
    coral: string,
  ): void {
    if (this.portrait) {
      this.drawHangarPortrait(hangar, elapsed, gold, coral);
      return;
    }
    const ctx = this.ctx;
    const s = this.scale;
    ctx.save();
    roundRect(
      ctx,
      this.px(HANGAR_LAYOUT.projectorX, 'x'),
      this.px(HANGAR_LAYOUT.projectorY, 'y'),
      HANGAR_LAYOUT.projectorWidth * s,
      HANGAR_LAYOUT.projectorHeight * s,
      18,
    );
    ctx.fillStyle = 'rgba(255,246,228,0.82)';
    ctx.strokeStyle = gold;
    ctx.lineWidth = 1.5;
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = DAWN.ink;
    ctx.font = `700 ${Math.max(18, 22 * s)}px ${DISPLAY}`;
    ctx.textAlign = 'center';
    ctx.fillText('IMPULSE SKYBREAKER', this.px(300, 'x'), this.px(48, 'y'));
    ctx.font = `600 ${Math.max(11, 12 * s)}px ${UI}`;
    ctx.fillStyle = DAWN.sea;
    ctx.fillText('CELESTIAL HANGAR', this.px(300, 'x'), this.px(64, 'y'));

    const previewX = this.px(438, 'x');
    const previewY = this.px(130, 'y');
    drawHalo(ctx, previewX, previewY, 70 * s, 24 * s, elapsed * 0.4, gold, 1.4, 0.7);
    drawMerkaba(ctx, previewX, previewY, 34 * s, elapsed * 0.8, gold, coral, 1.6);
    ctx.font = `700 ${Math.max(14, 16 * s)}px ${DISPLAY}`;
    ctx.fillStyle = DAWN.ink;
    ctx.fillText(hangar.planeName.toUpperCase(), previewX, this.px(188, 'y'));

    if (hangar.modDeckOpen && hangar.modFlags) {
      this.drawModDeck(hangar, gold);
    } else if (hangar.paletteStudio?.open) {
      this.drawStudio(hangar, gold);
    } else {
      const rows: Array<[string, string]> = [
        ['WEAPON', hangar.weaponSpec.name],
        ['BODY', hangar.bodySpec.name],
        ['ENGINE', hangar.engineSpec.name],
        ['PALETTE', hangar.paletteName],
        ['ASSETS', hangar.assetMode === 'steam-local' ? 'STEAM LOCAL' : 'SKYBREAKER'],
        ['MODE', hangar.mode === 'sfmt' ? 'OVERDRIVE' : 'NORMAL'],
        ['LAUNCH', 'ENTER THE SKY'],
      ];
      const active = ['weapon', 'body', 'engine', 'palette', 'assets', 'mode', 'launch'].indexOf(
        hangar.activeRow,
      );
      rows.forEach((row, i) => {
        const y = HANGAR_LAYOUT.rowStartY + i * HANGAR_LAYOUT.rowStep;
        const x = this.px(HANGAR_LAYOUT.rowX, 'x');
        const yy = this.px(y, 'y');
        if (i === active) {
          roundRect(ctx, x, yy, HANGAR_LAYOUT.rowWidth * s, HANGAR_LAYOUT.rowHeight * s, 8);
          ctx.fillStyle = 'rgba(227,155,59,0.2)';
          ctx.fill();
          drawHalo(ctx, x + 16 * s, yy + 14 * s, 7 * s, 7 * s, elapsed, gold, 1.2, 0.9);
        }
        ctx.textAlign = 'left';
        ctx.font = `700 ${Math.max(11, 12 * s)}px ${UI}`;
        ctx.fillStyle = DAWN.sea;
        ctx.fillText(row[0], x + 28 * s, yy + 18 * s);
        ctx.font = `600 ${Math.max(12, 13 * s)}px ${DISPLAY}`;
        ctx.fillStyle = DAWN.ink;
        ctx.fillText(row[1].toUpperCase(), x + 108 * s, yy + 18 * s);
      });
      const descr = (hangar.activeRow === 'weapon'
        ? hangar.weaponSpec.descr
        : hangar.activeRow === 'body'
          ? hangar.bodySpec.descr
          : hangar.activeRow === 'engine'
            ? hangar.engineSpec.descr
            : 'Arrows cycle the rite. Enter launches.'
      ).split('\n')[0] ?? '';
      ctx.font = `500 ${Math.max(11, 12 * s)}px ${UI}`;
      ctx.fillStyle = DAWN.seaDeep;
      ctx.fillText(descr.slice(0, 42), this.px(HANGAR_LAYOUT.descrX, 'x'), this.px(HANGAR_LAYOUT.descrY + 16, 'y'));
    }

    ctx.textAlign = 'left';
    ctx.font = `600 ${Math.max(11, 12 * s)}px ${UI}`;
    ctx.fillStyle = DAWN.ink;
    ctx.fillText(
      `BEST ${formatScore(hangar.highScore)}   MISSIONS ${hangar.completedMissionsCount}/${hangar.totalMissionsCount}`,
      this.px(42, 'x'),
      this.px(HANGAR_LAYOUT.footerY + 8, 'y'),
    );
    const mission = hangar.activeMissions[0];
    if (mission && !hangar.modDeckOpen && !hangar.paletteStudio?.open) {
      const progress = hangar.missionProgress[mission.id];
      ctx.textAlign = 'left';
      ctx.fillStyle = DAWN.ink;
      ctx.font = `700 ${Math.max(12, 13 * s)}px ${DISPLAY}`;
      ctx.fillText(mission.title.toUpperCase(), this.px(330, 'x'), this.px(230, 'y'));
      ctx.font = `500 ${Math.max(11, 12 * s)}px ${UI}`;
      ctx.fillStyle = DAWN.sea;
      if (progress) {
        ctx.fillText(`${Math.floor(progress.current)} / ${Math.floor(progress.target)}`, this.px(330, 'x'), this.px(250, 'y'));
      }
    }
    ctx.restore();
  }

  private drawHangarPortrait(
    hangar: HangarUiState,
    elapsed: number,
    gold: string,
    coral: string,
  ): void {
    const ctx = this.ctx;
    const x = 16 + this.safe.left;
    const y = 12 + this.safe.top;
    const w = this.cssW - x - 16 - this.safe.right;
    const h = this.cssH - y - this.safe.bottom - 168;
    ctx.save();
    roundRect(ctx, x, y, w, Math.max(220, h), 18);
    ctx.fillStyle = 'rgba(255,246,228,0.9)';
    ctx.strokeStyle = gold;
    ctx.lineWidth = 1.5;
    ctx.fill();
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = DAWN.ink;
    ctx.font = `700 22px ${DISPLAY}`;
    ctx.fillText('IMPULSE', x + w * 0.5, y + 32);
    ctx.font = `600 11px ${UI}`;
    ctx.fillStyle = DAWN.sea;
    ctx.fillText('SKYBREAKER', x + w * 0.5, y + 50);
    drawMerkaba(ctx, x + w * 0.5, y + 96, 28, elapsed * 0.8, gold, coral, 1.5);
    ctx.font = `700 16px ${DISPLAY}`;
    ctx.fillStyle = DAWN.ink;
    ctx.fillText(hangar.planeName.toUpperCase(), x + w * 0.5, y + 148);
    const rows: Array<[string, string]> = [
      ['WEAPON', hangar.weaponSpec.name],
      ['BODY', hangar.bodySpec.name],
      ['ENGINE', hangar.engineSpec.name],
      ['PALETTE', hangar.paletteName],
      ['MODE', hangar.mode === 'sfmt' ? 'OVERDRIVE' : 'NORMAL'],
      ['LAUNCH', 'ENTER THE SKY'],
    ];
    const active = ['weapon', 'body', 'engine', 'palette', 'assets', 'mode', 'launch'].indexOf(
      hangar.activeRow,
    );
    ctx.textAlign = 'left';
    rows.forEach((row, i) => {
      const ry = y + 180 + i * 34;
      if (i === active || (hangar.activeRow === 'assets' && i === 4)) {
        roundRect(ctx, x + 12, ry - 18, w - 24, 32, 10);
        ctx.fillStyle = 'rgba(227,155,59,0.22)';
        ctx.fill();
      }
      ctx.font = `700 12px ${UI}`;
      ctx.fillStyle = DAWN.sea;
      ctx.fillText(row[0], x + 22, ry);
      ctx.font = `600 14px ${DISPLAY}`;
      ctx.fillStyle = DAWN.ink;
      ctx.fillText(row[1].toUpperCase().slice(0, 18), x + 110, ry);
    });
    ctx.restore();
  }

  private drawModDeck(hangar: HangarUiState, gold: string): void {
    const flags = hangar.modFlags;
    if (!flags) return;
    const ctx = this.ctx;
    const lines = [
      ['PROFILE', flags.moddedEnabled ? 'MODDED' : 'VANILLA'],
      ['ARSENAL', flags.arsenalBosses ? 'OPEN' : 'SEALED'],
      ['GHOST', flags.replayGhost ? 'ON' : 'OFF'],
      ['DAILY', flags.dailySeed ? 'ON' : 'OFF'],
      ['CRT', flags.shaderFx.crtScanlines ? 'ON' : 'OFF'],
      ['BLOOM', flags.shaderFx.phosphorBloom ? 'ON' : 'OFF'],
      ['WARP', flags.shaderFx.speedWarp ? 'ON' : 'OFF'],
      ['SHOCK', flags.shaderFx.shockwaves ? 'ON' : 'OFF'],
      ['WINGS', flags.multiplayerMode.toUpperCase()],
      ['PARTNER', flags.p2BotEnabled ? 'ACE BOT' : 'HUMAN'],
      ['STUDIO', 'PALETTE'],
      ['BACK', 'HANGAR'],
    ];
    ctx.textAlign = 'left';
    lines.forEach((line, i) => {
      const y = 78 + i * 20;
      ctx.font = `600 13px ${UI}`;
      ctx.fillStyle = hangar.activeModRow === modRowId(i) ? gold : DAWN.ink;
      ctx.fillText(`${line[0]}  ${line[1]}`, this.px(56, 'x'), this.px(y, 'y'));
    });
  }

  private drawStudio(hangar: HangarUiState, gold: string): void {
    const studio = hangar.paletteStudio;
    if (!studio) return;
    const ctx = this.ctx;
    ctx.textAlign = 'left';
    ctx.font = `700 16px ${DISPLAY}`;
    ctx.fillStyle = DAWN.ink;
    ctx.fillText('PALETTE STUDIO', this.px(56, 'x'), this.px(96, 'y'));
    studio.palette.colors.forEach((color, i) => {
      const y = this.px(120 + i * 26, 'y');
      ctx.fillStyle = `rgba(${Math.round(color[0] * 255)}, ${Math.round(color[1] * 255)}, ${Math.round(color[2] * 255)}, 1)`;
      ctx.fillRect(this.px(56, 'x'), y, 36 * this.scale, 16 * this.scale);
      ctx.strokeStyle = i === studio.selectedSlot ? gold : DAWN.ink;
      ctx.strokeRect(this.px(56, 'x'), y, 36 * this.scale, 16 * this.scale);
      ctx.fillStyle = DAWN.ink;
      ctx.font = `600 12px ${UI}`;
      ctx.fillText(i === 0 ? 'SKY' : `SLOT ${i}`, this.px(110, 'x'), y + 12 * this.scale);
    });
  }

  private drawPause(gold: string): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = 'rgba(18, 50, 79, 0.45)';
    ctx.fillRect(0, 0, this.cssW, this.cssH);
    const selected = getSelectedPauseAction();
    ctx.textAlign = 'center';
    ctx.font = `700 28px ${DISPLAY}`;
    ctx.fillStyle = DAWN.cream;
    ctx.fillText('PAUSED', this.cssW * 0.5, this.cssH * 0.38);
    PAUSE_MENU_OPTIONS.forEach((opt, i) => {
      const y = this.cssH * 0.48 + i * 36;
      ctx.font = `600 16px ${UI}`;
      ctx.fillStyle = opt.action === selected ? gold : DAWN.white;
      ctx.fillText(opt.label, this.cssW * 0.5, y);
    });
    ctx.restore();
  }

  private drawDebrief(snap: SimSnapshot, gold: string, coral: string): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = 'rgba(18, 50, 79, 0.5)';
    ctx.fillRect(0, 0, this.cssW, this.cssH);
    drawMerkaba(ctx, this.cssW * 0.5, this.cssH * 0.34, 48, 0.6, gold, DAWN.white, 1.5);
    ctx.textAlign = 'center';
    ctx.font = `700 ${this.compact ? 26 : 32}px ${DISPLAY}`;
    ctx.fillStyle = DAWN.cream;
    const title = snap.dogfight?.winner === 1
      ? 'PLAYER 1 WINS'
      : snap.dogfight?.winner === 2
        ? 'PLAYER 2 WINS'
        : 'RETURNED TO SKY';
    ctx.fillText(title, this.cssW * 0.5, this.cssH * 0.48);
    ctx.font = `600 ${this.compact ? 13 : 16}px ${UI}`;
    ctx.fillStyle = coral;
    ctx.fillText(`SCORE ${formatScore(snap.score)}`, this.cssW * 0.5, this.cssH * 0.56);
    ctx.fillStyle = DAWN.white;
    ctx.fillText('SPACE RELAUNCHES', this.cssW * 0.5, this.cssH * 0.63);
    ctx.fillText('H RETURNS TO THE HANGAR', this.cssW * 0.5, this.cssH * 0.69);
    ctx.restore();
  }
}

function readSafeArea(): { top: number; right: number; bottom: number; left: number } {
  if (typeof document === 'undefined') return { top: 0, right: 0, bottom: 0, left: 0 };
  const probe = document.createElement('div');
  probe.style.cssText =
    'position:fixed;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
  document.body.appendChild(probe);
  const cs = getComputedStyle(probe);
  const read = (value: string): number => {
    const n = parseFloat(value);
    return Number.isFinite(n) ? n : 0;
  };
  const box = {
    top: read(cs.paddingTop),
    right: read(cs.paddingRight),
    bottom: read(cs.paddingBottom),
    left: read(cs.paddingLeft),
  };
  probe.remove();
  return box;
}

function enemyRadius(kind: EnemyKind): number {
  switch (kind) {
    case 'Missile':
      return 10;
    case 'Fighter':
      return 16;
    case 'Jet':
      return 18;
    case 'Submarine':
      return 20;
    case 'Ace':
    case 'LaserAce':
      return 24;
    case 'AceMarine':
      return 26;
    case 'Boat':
      return 30;
    case 'Blimp':
      return 40;
    case 'BigBoat':
      return 44;
    case 'SkyCarrier':
      return 58;
    case 'Dreadnought':
      return 64;
    default:
      return 18;
  }
}

function formatScore(score: number): string {
  return Math.max(0, Math.floor(score)).toLocaleString('en-US');
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function modRowId(index: number): string {
  return [
    'modprofile',
    'modarsenal',
    'modghost',
    'moddaily',
    'modshader_crt',
    'modshader_bloom',
    'modshader_warp',
    'modshader_shock',
    'modmulti',
    'modp2bot',
    'palettestudio',
    'modback',
  ][index] ?? 'modback';
}
