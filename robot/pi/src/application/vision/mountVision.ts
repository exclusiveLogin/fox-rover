/**
 * Сборка зрения на живой PCA и прокси CAM.
 */

import type { VisionConfig } from '../../infrastructure/config/loadVision.js';
import type { CamProxy } from '../../infrastructure/cam/camProxy.js';
import type { Pca9685 } from '../../infrastructure/i2c/pca9685.js';
import type { Logger } from '../../infrastructure/log/logger.js';
import { PanRig } from '../pan/panRig.js';
import { CamEye } from './camEye.js';
import { CamStream } from './camStream.js';
import { Vision } from './vision.js';

export function mountVision(opts: {
  pca: Pca9685;
  cam: CamProxy;
  cfg: VisionConfig;
  log: Logger;
  fake: boolean;
}): Vision {
  const stream = new CamStream(opts.cfg.cam.stream, opts.cam);
  const eye = new CamEye(opts.cfg.cam, stream);
  const pan = new PanRig(opts.pca, opts.cfg.pan, opts.log, opts.fake);
  return new Vision(eye, pan);
}
