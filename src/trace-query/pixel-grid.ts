import sharp from 'sharp';
import type { ReadPixelGrid } from '@wdio/devtools-trace-query';

/** Shrinks a screenshot to the grid trace_open checks for a blank screen, as RGB bytes row by row. */
export const readPixelGrid: ReadPixelGrid = async (image, grid) =>
  new Uint8Array(
    await sharp(image).removeAlpha().resize(grid.width, grid.height, { fit: 'fill' }).raw().toBuffer(),
  );
