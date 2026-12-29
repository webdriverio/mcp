import { describe, expect, it } from 'vitest';
import sharp from 'sharp';
import { MAX_BLANK_CHECK_PIXELS } from '@wdio/devtools-trace-query';
import { readPixelGrid } from '../../src/trace-query/pixel-grid';

describe('readPixelGrid', () => {
  it('shrinks a screenshot to the grid asked for, as RGB bytes', async () => {
    const image = await sharp({ create: { width: 108, height: 240, channels: 4, background: '#102030ff' } }).png().toBuffer();
    const rgb = await readPixelGrid(image, { width: 24, height: 48 });
    expect(rgb).toHaveLength(24 * 48 * 3);
    expect([...rgb.slice(0, 3)]).toEqual([0x10, 0x20, 0x30]);
  });

  it('refuses in the decoder an image over the pixel limit', async () => {
    const side = Math.ceil(Math.sqrt(MAX_BLANK_CHECK_PIXELS)) + 1;
    const image = await sharp({ create: { width: side, height: side, channels: 3, background: '#000000' } }).png().toBuffer();
    await expect(readPixelGrid(image, { width: 24, height: 48 })).rejects.toThrow(/pixel limit/i);
  });
});
