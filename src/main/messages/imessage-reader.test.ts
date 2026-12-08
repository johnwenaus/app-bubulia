import { describe, expect, it } from 'vitest';
import {
  appleDateToUnixMilliseconds,
  getIMessageSourceId,
} from './imessage-reader';

describe('appleDateToUnixMilliseconds', () => {
  it('converts iMessage seconds to Unix milliseconds', () => {
    expect(appleDateToUnixMilliseconds(0)).toBe(978307200000);
  });

  it('converts nanosecond iMessage dates', () => {
    expect(appleDateToUnixMilliseconds(788000000000000000)).toBe(1766307200000);
  });

  it('converts large nanosecond timestamps without losing milliseconds', () => {
    expect(appleDateToUnixMilliseconds(818407189401000064n)).toBe(
      1796714389401,
    );
  });

  it('returns null for missing dates', () => {
    expect(appleDateToUnixMilliseconds(null)).toBeNull();
  });
});

describe('getIMessageSourceId', () => {
  it('creates a stable, namespaced ID from a Messages database row ID', () => {
    expect(getIMessageSourceId(123n)).toBe('imessage:123');
    expect(getIMessageSourceId(123)).toBe('imessage:123');
  });
});
