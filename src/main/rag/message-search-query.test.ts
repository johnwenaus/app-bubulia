import { describe, expect, it } from 'vitest';
import { parseMessageSearchQuery } from './message-search-query';

describe('parseMessageSearchQuery', () => {
  it('extracts sender, trailing-week range, and meaningful search terms', () => {
    const now = 1_800_000_000_000;

    expect(
      parseMessageSearchQuery(
        'Show me how many IXL Margaret did last week, breakdown by day (include like Monday, Tuesday). She reported P.9.',
        now,
      ),
    ).toEqual({
      terms: ['ixl', 'monday', 'tuesday', 'p.9'],
      contactNames: ['margaret'],
      afterMs: now - 7 * 24 * 60 * 60 * 1000,
      beforeMs: now,
      refreshRange: 'past-week',
    });
  });

  it('supports a rolling 30-day range and leaves unbounded queries unfiltered', () => {
    const now = 1_800_000_000_000;

    expect(parseMessageSearchQuery('IXL last month', now)).toMatchObject({
      terms: ['ixl'],
      afterMs: now - 30 * 24 * 60 * 60 * 1000,
      beforeMs: now,
      refreshRange: 'past-month',
    });
    expect(parseMessageSearchQuery('What did Margaret say?', now)).toEqual({
      terms: ['say'],
      contactNames: ['margaret'],
      refreshRange: 'past-month',
    });
  });

  it('recognizes a lowercase partial contact name from local contact metadata', () => {
    expect(
      parseMessageSearchQuery('what did margaret say?', 1_800_000_000_000, [
        'Margaret Smith',
      ]),
    ).toEqual({
      terms: ['say'],
      contactNames: ['margaret smith'],
      refreshRange: 'past-month',
    });
  });

  it('recognizes a capitalized contact at the start of a query', () => {
    expect(
      parseMessageSearchQuery('Margaret did IXL?', 1_800_000_000_000, [
        'Margaret',
      ]),
    ).toMatchObject({
        terms: ['ixl'],
        contactNames: ['margaret'],
        refreshRange: 'past-month',
      });
  });
});
