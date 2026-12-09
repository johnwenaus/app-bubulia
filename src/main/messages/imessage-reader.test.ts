import { describe, expect, it } from 'vitest';
import {
  appleDateToUnixMilliseconds,
  getIMessageSourceId,
  getIMessageReadCutoffs,
} from './imessage-reader';

describe('getIMessageReadCutoffs', () => {
  const now = 1_800_000_000_000;

  it.each([
    ['past-24-hours', 24],
    ['past-week', 24 * 7],
    ['past-month', 24 * 30],
  ] as const)('uses the rolling %s range', (range, hours) => {
    const cutoffs = getIMessageReadCutoffs(range, now);

    expect(cutoffs.cutoffAppleMilliseconds).toBe(
      now - hours * 60 * 60 * 1000 - 978_307_200_000,
    );
    expect(cutoffs.cutoffAppleSeconds).toBe(
      Math.ceil(cutoffs.cutoffAppleMilliseconds / 1000),
    );
    expect(cutoffs.cutoffAppleNanoseconds).toBe(
      BigInt(cutoffs.cutoffAppleMilliseconds) * 1_000_000n,
    );
  });
});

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
