/** Грузим локальный OpenCV.js: AP ровера без CDN. Сборка 4.13 отдаёт Promise. */

export type CvMat = {
  delete: () => void;
  rows: number;
  cols: number;
  data: Uint8Array;
  data32S: Int32Array;
};

export type CvApi = {
  Mat: new () => CvMat;
  MatVector: new () => { size: () => number; get: (i: number) => CvMat; delete: () => void };
  Size: new (w: number, h: number) => unknown;
  imread: (src: HTMLCanvasElement | HTMLImageElement) => CvMat;
  imshow: (dst: HTMLCanvasElement, mat: CvMat) => void;
  cvtColor: (src: CvMat, dst: CvMat, code: number) => void;
  Canny: (src: CvMat, dst: CvMat, low: number, high: number) => void;
  HoughLinesP: (
    src: CvMat,
    dst: CvMat,
    rho: number,
    theta: number,
    thresh: number,
    minLen: number,
    maxGap: number,
  ) => void;
  GaussianBlur: (src: CvMat, dst: CvMat, ksize: unknown, sigma: number) => void;
  absdiff: (a: CvMat, b: CvMat, dst: CvMat) => void;
  threshold: (src: CvMat, dst: CvMat, thresh: number, max: number, type: number) => void;
  dilate: (src: CvMat, dst: CvMat, kernel: CvMat) => void;
  findContours: (src: CvMat, contours: unknown, hierarchy: CvMat, mode: number, method: number) => void;
  contourArea: (c: CvMat) => number;
  boundingRect: (c: CvMat) => { x: number; y: number; width: number; height: number };
  getStructuringElement: (shape: number, size: unknown) => CvMat;
  COLOR_RGBA2GRAY: number;
  THRESH_BINARY: number;
  RETR_EXTERNAL: number;
  CHAIN_APPROX_SIMPLE: number;
  MORPH_RECT: number;
  onRuntimeInitialized?: () => void;
};

declare global {
  interface Window {
    cv?: CvApi | Promise<CvApi> | ((mod?: unknown) => Promise<CvApi> | CvApi);
  }
}

let pending: Promise<CvApi> | null = null;

function isNativePromise(value: unknown): value is Promise<CvApi> {
  return value instanceof Promise;
}

/**
 * Module.then после init зовёт колбэк синхронно.
 * Если отдать сам cv в resolve/await, будет вечный microtask loop.
 */
function detachThenable(api: CvApi): CvApi {
  const boxed = api as CvApi & { then?: unknown };
  try {
    delete boxed.then;
  } catch {
    boxed.then = undefined;
  }
  return api;
}

async function unwrapCv(raw: Window['cv']): Promise<CvApi> {
  let cur: unknown = raw;
  if (typeof cur === 'function') cur = (cur as (mod?: unknown) => unknown)();
  if (isNativePromise(cur)) cur = await cur;

  const started = Date.now();
  while (!(cur as CvApi | undefined)?.Mat && Date.now() - started < 60000) {
    await new Promise((r) => setTimeout(r, 40));
    cur = window.cv;
    if (typeof cur === 'function') cur = (cur as (mod?: unknown) => unknown)();
    if (isNativePromise(cur)) cur = await cur;
  }

  const api = cur as CvApi;
  if (!api?.Mat) throw new Error('OpenCV.js без Mat');
  detachThenable(api);
  window.cv = api;
  return api;
}

/** Один промис на вкладку: скрипт /opencv.js из site/public. */
export function loadOpenCv(): Promise<CvApi> {
  if (pending) return pending;
  pending = new Promise((resolve, reject) => {
    const finish = () => {
      void unwrapCv(window.cv)
        .then((api) => resolve(detachThenable(api)))
        .catch(reject);
    };
    if (window.cv) {
      finish();
      return;
    }
    const script = document.createElement('script');
    script.src = '/opencv.js';
    script.async = true;
    script.charset = 'utf-8';
    script.dataset.foxCv = '1';
    script.onload = finish;
    script.onerror = () => reject(new Error('opencv.js не загрузился'));
    document.body.appendChild(script);
  });
  return pending;
}
