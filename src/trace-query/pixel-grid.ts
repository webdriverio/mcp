import sharp from 'sharp';
import { MAX_BLANK_CHECK_PIXELS, type ReadPixelGrid } from '@wdio/devtools-trace-query';

/** Shrinks a screenshot to the grid trace_open checks for a blank screen, as RGB bytes row by row; the decoder holds the pixel limit too, whatever the header claims. */
export const readPixelGrid: ReadPixelGrid = async (image, grid) =>
  new Uint8Array(
    await sharp(image, { limitInputPixels: MAX_BLANK_CHECK_PIXELS })
      .removeAlpha()
      .resize(grid.width, grid.height, { fit: 'fill' })
      .raw()
      .toBuffer(),
  );
