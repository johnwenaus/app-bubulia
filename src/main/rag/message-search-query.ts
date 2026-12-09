const DAY_IN_MILLISECONDS = 24 * 60 * 60 * 1000;
const MAX_SEARCH_TERMS = 32;
const MAX_CONTACT_FILTERS = 5;

const STOP_WORDS = new Set([
  'a',
  'an',
  'and',
  'back',
  'breakdown',
  'by',
  'did',
  'do',
  'does',
  'for',
  'from',
  'how',
  'include',
  'is',
  'it',
  'like',
  'many',
  'me',
  'month',
  'are',
  'was',
  'were',
  'of',
  'or',
  'often',
  'reported',
  'show',
  'something',
  'that',
  'the',
  'there',
  'to',
  'week',
  'last',
  'past',
  'day',
  'days',
  'she',
  'he',
  'they',
  'we',
  'you',
  'what',
  'when',
  'where',
  'which',
  'who',
  'with',
]);

const WEEKDAYS = new Set([
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
]);

export interface MessageSearchQueryPlan {
  terms: string[];
  contactNames: string[];
  afterMs?: number;
  beforeMs?: number;
  refreshRange?: 'past-week' | 'past-month';
}

function tokenize(value: string): string[] {
  return (
    value.match(/[\p{L}\p{N}]+(?:[.'’/-][\p{L}\p{N}]+)*/gu)?.map((word) =>
      word.toLowerCase(),
    ) ?? []
  );
}

function extractContactNames(
  query: string,
  knownContactNames: string[],
): string[] {
  const queryWords = new Set(tokenize(query));
  const matchingContacts = knownContactNames
    .filter((name) =>
      tokenize(name).some(
        (word) => queryWords.has(word) && !STOP_WORDS.has(word),
      ),
    )
    .map((name) => name.toLowerCase());
  if (matchingContacts.length > 0) {
    return [...new Set(matchingContacts)].slice(0, MAX_CONTACT_FILTERS);
  }

  const firstWord = query.match(/^\s*\p{L}+/u)?.[0]?.trim().toLowerCase();
  return [
    ...new Set(
      [...query.matchAll(/\b\p{Lu}\p{Ll}+(?:[-']\p{Lu}?\p{Ll}+)?\b/gu)]
        .map((match) => match[0].toLowerCase())
        .filter(
          (word) =>
            word !== firstWord &&
            !STOP_WORDS.has(word) &&
            !WEEKDAYS.has(word),
        ),
    ),
  ].slice(0, MAX_CONTACT_FILTERS);
}

export function parseMessageSearchQuery(
  query: string,
  now = Date.now(),
  knownContactNames: string[] = [],
): MessageSearchQueryPlan {
  const contactNames = extractContactNames(query, knownContactNames);
  const dateRange = /\b(?:last|past)\s+(?:week|7\s+days)\b/i.test(query)
    ? { milliseconds: 7 * DAY_IN_MILLISECONDS, refreshRange: 'past-week' as const }
    : /\b(?:last|past)\s+(?:month|30\s+days)\b/i.test(query)
      ? {
          milliseconds: 30 * DAY_IN_MILLISECONDS,
          refreshRange: 'past-month' as const,
        }
      : undefined;
  const contactWords = new Set(contactNames.flatMap(tokenize));
  const terms = [
    ...new Set(
      tokenize(query)
        .filter(
          (term) => !STOP_WORDS.has(term) && !contactWords.has(term),
        )
        .slice(0, MAX_SEARCH_TERMS),
    ),
  ];

  return {
    terms,
    contactNames,
    ...(dateRange === undefined
      ? {}
      : {
          afterMs: now - dateRange.milliseconds,
          beforeMs: now,
          refreshRange: dateRange.refreshRange,
        }),
    ...(contactNames.length > 0 && dateRange === undefined
      ? { refreshRange: 'past-month' as const }
      : {}),
  };
}
