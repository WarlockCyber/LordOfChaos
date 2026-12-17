// Shared unit name label: a small canvas with the unit name on a dark rounded
// plate outlined in the owner's colour. Used by both the 3D view (as a sprite
// texture) and the 2D view (as a Pixi texture) while the Alt key is held.

const SCALE = 2;
const FONT_PX = 20;
const PAD_X = 10;
const PAD_Y = 5;

export interface NameLabelCanvas {
  canvas: HTMLCanvasElement;
  /** CSS-pixel size (canvas is rendered at SCALE× for crisp text). */
  width: number;
  height: number;
}

function cssColor(hex: number): string {
  return `#${(hex & 0xffffff).toString(16).padStart(6, '0')}`;
}

export function makeNameLabel(text: string, ownerColor: number): NameLabelCanvas {
  const label = text.length > 0 ? text : '—';
  const measure = document.createElement('canvas');
  const mctx = measure.getContext('2d');
  const font = `700 ${FONT_PX * SCALE}px system-ui, -apple-system, 'Segoe UI', sans-serif`;
  let textW = label.length * FONT_PX * 0.62;
  if (mctx) {
    mctx.font = font;
    textW = mctx.measureText(label).width;
  }
  const width = Math.ceil(textW / SCALE + PAD_X * 2);
  const height = FONT_PX + PAD_Y * 2;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(width * SCALE);
  canvas.height = Math.ceil(height * SCALE);
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const w = canvas.width;
    const h = canvas.height;
    const r = h * 0.32;
    // Rounded plate.
    ctx.beginPath();
    ctx.moveTo(r, 0);
    ctx.lineTo(w - r, 0);
    ctx.quadraticCurveTo(w, 0, w, r);
    ctx.lineTo(w, h - r);
    ctx.quadraticCurveTo(w, h, w - r, h);
    ctx.lineTo(r, h);
    ctx.quadraticCurveTo(0, h, 0, h - r);
    ctx.lineTo(0, r);
    ctx.quadraticCurveTo(0, 0, r, 0);
    ctx.closePath();
    ctx.fillStyle = 'rgba(10, 8, 20, 0.86)';
    ctx.fill();
    ctx.lineWidth = 2 * SCALE;
    ctx.strokeStyle = cssColor(ownerColor);
    ctx.stroke();
    // Text.
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f4f1e6';
    ctx.fillText(label, w / 2, h / 2 + SCALE);
  }
  return { canvas, width, height };
}
