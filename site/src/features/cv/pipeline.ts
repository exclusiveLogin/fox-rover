/**
 * Один кадр CV: Scene / Motion / POI. Mats удаляем сразу, иначе WASM течёт.
 */

import type { CvApi, CvMat } from './loadOpenCv';
import type { CvLayers, CvToggles, LayerId, MotionParams, PoiParams, SceneParams } from './cvTypes';

export type LayerPreviews = Partial<Record<LayerId, HTMLCanvasElement>>;

const PREVIEW_W = 120;
const PREVIEW_H = 90;

function previewCtx(canvas: HTMLCanvasElement): CanvasRenderingContext2D | null {
  if (canvas.width !== PREVIEW_W) canvas.width = PREVIEW_W;
  if (canvas.height !== PREVIEW_H) canvas.height = PREVIEW_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#111';
  ctx.fillRect(0, 0, PREVIEW_W, PREVIEW_H);
  return ctx;
}

function blitMask(canvas: HTMLCanvasElement, mask: CvMat): void {
  const ctx = previewCtx(canvas);
  if (!ctx) return;
  const img = ctx.createImageData(PREVIEW_W, PREVIEW_H);
  for (let y = 0; y < PREVIEW_H; y += 1) {
    const sy = Math.min(mask.rows - 1, Math.floor((y * mask.rows) / PREVIEW_H));
    for (let x = 0; x < PREVIEW_W; x += 1) {
      const sx = Math.min(mask.cols - 1, Math.floor((x * mask.cols) / PREVIEW_W));
      const on = mask.data[sy * mask.cols + sx] > 0;
      const p = (y * PREVIEW_W + x) * 4;
      img.data[p] = on ? 220 : 20;
      img.data[p + 1] = on ? 40 : 20;
      img.data[p + 2] = on ? 40 : 20;
      img.data[p + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
}

function blitDraw(
  canvas: HTMLCanvasElement,
  srcW: number,
  srcH: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
): void {
  const ctx = previewCtx(canvas);
  if (!ctx || !srcW || !srcH) return;
  ctx.save();
  ctx.scale(PREVIEW_W / srcW, PREVIEW_H / srcH);
  draw(ctx);
  ctx.restore();
}

export type PoiTrack = {
  x: number;
  y: number;
  w: number;
  h: number;
  seen: number;
  miss: number;
};

export type CvFrameResult = {
  motionCount: number;
  poiCount: number;
  horizonY: number | null;
};

type Line = { x1: number; y1: number; x2: number; y2: number; ang: number };

function odd(n: number): number {
  const v = Math.max(1, Math.round(n));
  return v % 2 === 0 ? v + 1 : v;
}

function readLines(mat: CvMat): Line[] {
  const out: Line[] = [];
  for (let i = 0; i < mat.rows; i += 1) {
    const x1 = mat.data32S[i * 4];
    const y1 = mat.data32S[i * 4 + 1];
    const x2 = mat.data32S[i * 4 + 2];
    const y2 = mat.data32S[i * 4 + 3];
    const ang = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
    out.push({ x1, y1, x2, y2, ang });
  }
  return out;
}

function ema(prev: number, next: number, a: number): number {
  return prev + (next - prev) * a;
}

/** Рисует включённые слои на overlay canvas. */
export function runCvFrame(opts: {
  cv: CvApi;
  source: HTMLCanvasElement;
  overlay: HTMLCanvasElement;
  toggles: CvToggles;
  layers: CvLayers;
  scene: SceneParams;
  motion: MotionParams;
  poi: PoiParams;
  colors: { horizon: string; grid: string; walls: string };
  prevGray: CvMat | null;
  tracks: PoiTrack[];
  previews?: LayerPreviews;
}): { result: CvFrameResult; gray: CvMat; tracks: PoiTrack[] } {
  const { cv, source, overlay } = opts;
  overlay.width = source.width;
  overlay.height = source.height;
  const ctx = overlay.getContext('2d');
  if (!ctx) throw new Error('нет 2d');
  ctx.clearRect(0, 0, overlay.width, overlay.height);

  const rgba = cv.imread(source);
  const gray = new cv.Mat();
  cv.cvtColor(rgba, gray, cv.COLOR_RGBA2GRAY);
  rgba.delete();

  const result: CvFrameResult = { motionCount: 0, poiCount: 0, horizonY: null };
  let lines: Line[] = [];

  const wantScenePrev = Boolean(
    opts.previews?.edges ||
      opts.previews?.lines ||
      opts.previews?.horizon ||
      opts.previews?.grid ||
      opts.previews?.walls,
  );
  if (opts.toggles.scene || wantScenePrev) {
    const blur = new cv.Mat();
    const k = odd(opts.scene.smooth);
    cv.GaussianBlur(gray, blur, new cv.Size(k, k), 0);
    const edges = new cv.Mat();
    cv.Canny(blur, edges, opts.scene.canny_low, opts.scene.canny_high);
    blur.delete();

    if (opts.toggles.scene && opts.layers.edges) {
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      for (let y = 0; y < edges.rows; y += 1) {
        for (let x = 0; x < edges.cols; x += 1) {
          if (edges.data[y * edges.cols + x] > 0) ctx.fillRect(x, y, 1, 1);
        }
      }
    }

    const segs = new cv.Mat();
    cv.HoughLinesP(
      edges,
      segs,
      1,
      Math.PI / 180,
      opts.scene.hough_thresh,
      opts.scene.hough_min_len,
      opts.scene.hough_max_gap,
    );
    lines = readLines(segs);
    segs.delete();

    if (opts.toggles.scene && opts.layers.lines) {
      ctx.strokeStyle = 'rgba(255, 220, 80, 0.9)';
      ctx.lineWidth = 1;
      for (const ln of lines) {
        ctx.beginPath();
        ctx.moveTo(ln.x1, ln.y1);
        ctx.lineTo(ln.x2, ln.y2);
        ctx.stroke();
      }
    }

    const horiz = lines.filter((ln) => Math.abs(ln.ang) <= opts.scene.horizon_deg);
    if (horiz.length) {
      const y = horiz.reduce((s, ln) => s + (ln.y1 + ln.y2) / 2, 0) / horiz.length;
      result.horizonY = y;
      if (opts.toggles.scene && opts.layers.horizon) {
        ctx.strokeStyle = opts.colors.horizon;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(overlay.width, y);
        ctx.stroke();
      }
    }

    if (opts.toggles.scene && opts.layers.grid) {
      ctx.strokeStyle = opts.colors.grid;
      ctx.lineWidth = 1;
      const hy = result.horizonY ?? overlay.height * 0.45;
      for (let i = 1; i <= 4; i += 1) {
        const y = hy + ((overlay.height - hy) * i) / 5;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(overlay.width, y);
        ctx.stroke();
      }
      for (let i = 1; i <= 6; i += 1) {
        const x = (overlay.width * i) / 7;
        ctx.beginPath();
        ctx.moveTo(overlay.width / 2, hy);
        ctx.lineTo(x, overlay.height);
        ctx.stroke();
      }
    }

    if (opts.toggles.scene && opts.layers.walls) {
      ctx.strokeStyle = opts.colors.walls;
      ctx.lineWidth = 2;
      for (const ln of lines) {
        if (Math.abs(Math.abs(ln.ang) - 90) <= opts.scene.wall_tol) {
          ctx.beginPath();
          ctx.moveTo(ln.x1, ln.y1);
          ctx.lineTo(ln.x2, ln.y2);
          ctx.stroke();
        }
      }
    }

    const prev = opts.previews;
    if (prev?.edges) {
      blitDraw(prev.edges, overlay.width, overlay.height, (pctx) => {
        pctx.fillStyle = 'rgba(255,255,255,0.9)';
        for (let y = 0; y < edges.rows; y += 1) {
          for (let x = 0; x < edges.cols; x += 1) {
            if (edges.data[y * edges.cols + x] > 0) pctx.fillRect(x, y, 1, 1);
          }
        }
      });
    }
    if (prev?.lines) {
      blitDraw(prev.lines, overlay.width, overlay.height, (pctx) => {
        pctx.strokeStyle = 'rgba(255, 220, 80, 0.95)';
        pctx.lineWidth = 1;
        for (const ln of lines) {
          pctx.beginPath();
          pctx.moveTo(ln.x1, ln.y1);
          pctx.lineTo(ln.x2, ln.y2);
          pctx.stroke();
        }
      });
    }
    if (prev?.horizon) {
      const y = result.horizonY;
      blitDraw(prev.horizon, overlay.width, overlay.height, (pctx) => {
        if (y === null) return;
        pctx.strokeStyle = opts.colors.horizon;
        pctx.lineWidth = 2;
        pctx.beginPath();
        pctx.moveTo(0, y);
        pctx.lineTo(overlay.width, y);
        pctx.stroke();
      });
    }
    if (prev?.grid) {
      blitDraw(prev.grid, overlay.width, overlay.height, (pctx) => {
        pctx.strokeStyle = opts.colors.grid;
        pctx.lineWidth = 1;
        const hy = result.horizonY ?? overlay.height * 0.45;
        for (let i = 1; i <= 4; i += 1) {
          const y = hy + ((overlay.height - hy) * i) / 5;
          pctx.beginPath();
          pctx.moveTo(0, y);
          pctx.lineTo(overlay.width, y);
          pctx.stroke();
        }
        for (let i = 1; i <= 6; i += 1) {
          const x = (overlay.width * i) / 7;
          pctx.beginPath();
          pctx.moveTo(overlay.width / 2, hy);
          pctx.lineTo(x, overlay.height);
          pctx.stroke();
        }
      });
    }
    if (prev?.walls) {
      blitDraw(prev.walls, overlay.width, overlay.height, (pctx) => {
        pctx.strokeStyle = opts.colors.walls;
        pctx.lineWidth = 2;
        for (const ln of lines) {
          if (Math.abs(Math.abs(ln.ang) - 90) <= opts.scene.wall_tol) {
            pctx.beginPath();
            pctx.moveTo(ln.x1, ln.y1);
            pctx.lineTo(ln.x2, ln.y2);
            pctx.stroke();
          }
        }
      });
    }
    edges.delete();
  }

  let tracks = opts.tracks;
  const wantMotionPrev = Boolean(
    opts.previews?.mask || opts.previews?.contours || opts.previews?.bb || opts.previews?.poi,
  );
  if ((opts.toggles.motion || opts.toggles.poi || wantMotionPrev) && opts.prevGray) {
    const blurN = odd(opts.motion.blur);
    const a = new cv.Mat();
    const b = new cv.Mat();
    cv.GaussianBlur(opts.prevGray, a, new cv.Size(blurN, blurN), 0);
    cv.GaussianBlur(gray, b, new cv.Size(blurN, blurN), 0);
    const diff = new cv.Mat();
    cv.absdiff(a, b, diff);
    a.delete();
    b.delete();
    const mask = new cv.Mat();
    cv.threshold(diff, mask, opts.motion.thresh, 255, cv.THRESH_BINARY);
    diff.delete();
    if (opts.motion.dilate > 0) {
      const kernel = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(opts.motion.dilate * 2 + 1, opts.motion.dilate * 2 + 1));
      cv.dilate(mask, mask, kernel);
      kernel.delete();
    }

    if (opts.toggles.motion && opts.layers.mask) {
      const img = ctx.createImageData(mask.cols, mask.rows);
      for (let i = 0, p = 0; i < mask.data.length; i += 1, p += 4) {
        if (mask.data[i] > 0) {
          img.data[p] = 220;
          img.data[p + 1] = 40;
          img.data[p + 2] = 40;
          img.data[p + 3] = 90;
        }
      }
      ctx.putImageData(img, 0, 0);
    }
    if (opts.previews?.mask) blitMask(opts.previews.mask, mask);

    const contours = new cv.MatVector();
    const hierarchy = new cv.Mat();
    cv.findContours(mask, contours, hierarchy, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE);
    mask.delete();
    hierarchy.delete();

    const boxes: { x: number; y: number; w: number; h: number }[] = [];
    for (let i = 0; i < contours.size(); i += 1) {
      const c = contours.get(i);
      const area = cv.contourArea(c);
      if (area < opts.motion.min_area) continue;
      const r = cv.boundingRect(c);
      boxes.push({ x: r.x, y: r.y, w: r.width, h: r.height });
    }
    contours.delete();
    result.motionCount = boxes.length;

    if (opts.toggles.motion && opts.layers.contours) {
      ctx.strokeStyle = '#7CFF6B';
      ctx.lineWidth = 1;
      for (const b of boxes) ctx.strokeRect(b.x, b.y, b.w, b.h);
    }
    if (opts.toggles.motion && opts.layers.bb) {
      ctx.strokeStyle = '#ff4d4d';
      ctx.lineWidth = 2;
      for (const b of boxes) ctx.strokeRect(b.x, b.y, b.w, b.h);
    }
    if (opts.previews?.contours) {
      blitDraw(opts.previews.contours, overlay.width, overlay.height, (pctx) => {
        pctx.strokeStyle = '#7CFF6B';
        pctx.lineWidth = 1;
        for (const b of boxes) pctx.strokeRect(b.x, b.y, b.w, b.h);
      });
    }
    if (opts.previews?.bb) {
      blitDraw(opts.previews.bb, overlay.width, overlay.height, (pctx) => {
        pctx.strokeStyle = '#ff4d4d';
        pctx.lineWidth = 2;
        for (const b of boxes) pctx.strokeRect(b.x, b.y, b.w, b.h);
      });
    }

    if (opts.toggles.poi || opts.previews?.poi) {
      const next: PoiTrack[] = [];
      const used = new Set<number>();
      for (const tr of tracks) {
        let best = -1;
        let bestD = opts.poi.radius;
        boxes.forEach((b, i) => {
          if (used.has(i)) return;
          const cx = b.x + b.w / 2;
          const cy = b.y + b.h / 2;
          const d = Math.hypot(cx - tr.x, cy - tr.y);
          if (d < bestD) {
            bestD = d;
            best = i;
          }
        });
        if (best >= 0) {
          used.add(best);
          const b = boxes[best];
          const size = Math.max(b.w, b.h);
          if (size < opts.poi.min_size || size > opts.poi.max_size) continue;
          next.push({
            x: ema(tr.x, b.x + b.w / 2, opts.poi.ema_pos),
            y: ema(tr.y, b.y + b.h / 2, opts.poi.ema_pos),
            w: ema(tr.w, b.w, opts.poi.ema_size),
            h: ema(tr.h, b.h, opts.poi.ema_size),
            seen: tr.seen + 1,
            miss: 0,
          });
        } else if (tr.miss + 1 <= opts.poi.hold) {
          next.push({ ...tr, miss: tr.miss + 1 });
        }
      }
      boxes.forEach((b, i) => {
        if (used.has(i)) return;
        const size = Math.max(b.w, b.h);
        if (size < opts.poi.min_size || size > opts.poi.max_size) return;
        if (Math.hypot(b.w, b.h) < opts.poi.noise) return;
        next.push({ x: b.x + b.w / 2, y: b.y + b.h / 2, w: b.w, h: b.h, seen: 1, miss: 0 });
      });
      tracks = next.slice(0, opts.poi.max_zones);
      const visible = tracks.filter((t) => t.seen >= opts.poi.min_frames);
      result.poiCount = visible.length;
      if (opts.toggles.poi && opts.layers.poi) {
        ctx.strokeStyle = '#66d9ff';
        ctx.fillStyle = '#66d9ff';
        ctx.lineWidth = 2;
        for (const t of visible) {
          ctx.beginPath();
          ctx.arc(t.x, t.y, Math.max(6, Math.max(t.w, t.h) / 2), 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      if (opts.previews?.poi) {
        blitDraw(opts.previews.poi, overlay.width, overlay.height, (pctx) => {
          pctx.strokeStyle = '#66d9ff';
          pctx.lineWidth = 2;
          for (const t of visible) {
            pctx.beginPath();
            pctx.arc(t.x, t.y, Math.max(6, Math.max(t.w, t.h) / 2), 0, Math.PI * 2);
            pctx.stroke();
          }
        });
      }
    }
  }

  return { result, gray, tracks };
}
