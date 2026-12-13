import { describe, expect, it } from 'vitest';
import { describeUserAgent } from './user-agent';

const CHROME_WINDOWS =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
const EDGE_WINDOWS = `${CHROME_WINDOWS} Edg/130.0.0.0`;
const SAFARI_IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const CHROME_ANDROID =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36';
const FIREFOX_MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:132.0) Gecko/20100101 Firefox/132.0';

describe('describeUserAgent', () => {
  it.each([
    [CHROME_WINDOWS, 'Chrome · Windows'],
    [EDGE_WINDOWS, 'Edge · Windows'],
    [SAFARI_IPHONE, 'Safari · iOS'],
    [CHROME_ANDROID, 'Chrome · Android'],
    [FIREFOX_MAC, 'Firefox · macOS'],
  ])('names %s', (userAgent, expected) => {
    expect(describeUserAgent(userAgent)).toBe(expected);
  });

  it('gives up on something it does not recognise', () => {
    expect(describeUserAgent('curl/8.4.0')).toBeNull();
    expect(describeUserAgent(null)).toBeNull();
  });
});
