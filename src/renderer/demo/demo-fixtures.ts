import type {
  IMessageAnswerResult,
  IMessagePreview,
  IMessageReadResult,
  IRetrievedMessageChunk,
} from '../../shared/contracts/app-api';

const DEMO_START_DATE = new Date(2026, 11, 2);

const DEMO_MESSAGES: IMessagePreview[] = [
  [17329, 5, 9, 'DD.2 English'],
  [17410, 5, 10, 'P.2 Math'],
  [17560, 7, 9, 'P.5 Math'],
  [17561, 7, 10, 'P.6 Math'],
  [17562, 7, 11, 'PP.2 English'],
  [17566, 7, 12, 'PP.2 English'],
  [17644, 8, 9, 'P.7 Math'],
  [17648, 8, 10, 'QQ.2 English'],
  [17781, 9, 9, 'P.9 Math'],
  [17783, 9, 10, 'P.10 Math'],
  [17793, 9, 11, 'O.1 English'],
  [17795, 9, 12, 'IXL'],
].map(([id, day, hour, text]) => {
  if (
    typeof id !== 'number' ||
    typeof day !== 'number' ||
    typeof hour !== 'number' ||
    typeof text !== 'string'
  ) {
    throw new Error('Invalid synthetic message fixture.');
  }

  const date = new Date(2026, 11, day, hour);
  return {
    id,
    sourceId: `imessage:${id}`,
    text,
    isFromMe: false,
    appleDate: date.getTime(),
    handle: 'margaret@example.invalid',
    contactName: 'Margaret',
    chatName: 'Margaret',
    conversationId: 'demo-margaret',
  };
});

function countUnitCodes(text: string): number {
  return [...text.matchAll(/\b[A-Z]{1,3}\.\d+\s+[A-Z][A-Z0-9-]*\b/gi)].length;
}

export const DEMO_MESSAGE_READ_RESULT: IMessageReadResult = {
  status: 'connected',
  messages: DEMO_MESSAGES,
};

const DEMO_CHUNKS: IRetrievedMessageChunk[] = DEMO_MESSAGES
  .filter((message) => countUnitCodes(message.text ?? '') > 0)
  .map((message) => ({
    chunkId: `demo-${message.sourceId}`,
    sourceId: message.sourceId,
    chunkIndex: 0,
    text: message.text ?? '',
    contactName: message.contactName,
    messageDateMs: message.appleDate,
    feedback: null,
  }));

function formatDemoDay(date: Date): string {
  const day = String(date.getDate()).padStart(2, '0');
  const month = new Intl.DateTimeFormat('en', { month: 'short' }).format(date);
  const year = date.getFullYear();
  const weekday = new Intl.DateTimeFormat('en', { weekday: 'short' }).format(
    date,
  );
  return `${day} ${month} ${year} (${weekday})`;
}

function createDemoAnswer(includeSources: boolean): string {
  const countsByDay = new Map<
    number,
    { date: Date; count: number; sourceIds: Set<string> }
  >();
  const startOfRange = new Date(
    DEMO_START_DATE.getFullYear(),
    DEMO_START_DATE.getMonth(),
    DEMO_START_DATE.getDate(),
  ).getTime();

  for (const message of DEMO_MESSAGES) {
    if (message.appleDate === null || message.appleDate < startOfRange) {
      continue;
    }

    const count = countUnitCodes(message.text ?? '');
    if (count === 0) {
      continue;
    }

    const messageDate = new Date(message.appleDate);
    const day = new Date(
      messageDate.getFullYear(),
      messageDate.getMonth(),
      messageDate.getDate(),
    );
    const dayKey = day.getTime();
    const entry = countsByDay.get(dayKey);
    countsByDay.set(dayKey, {
      date: day,
      count: (entry?.count ?? 0) + count,
      sourceIds: new Set([...(entry?.sourceIds ?? []), message.sourceId]),
    });
  }

  const dailyCounts = [...countsByDay.values()].sort(
    (left, right) => left.date.getTime() - right.date.getTime(),
  );
  const total = dailyCounts.reduce((sum, entry) => sum + entry.count, 0);
  const rows = dailyCounts.map(
    ({ date, count }) =>
      `| ${formatDemoDay(date)} | ${count} |`,
  );

  const answer = [
    '| Day | Count |',
    '|:---|---:|',
    ...rows,
    `| Total | ${total} |`,
  ];

  if (includeSources) {
    answer.push(
      '',
      `Sources: ${dailyCounts
        .flatMap(({ sourceIds }) => [...sourceIds])
        .map((sourceId) => `[${sourceId}]`)
        .join(' ')}`,
    );
  }

  return answer.join('\n');
}

export function getDemoAnswer(query: string): IMessageAnswerResult {
  const includeSources = !/no need to cite(?: the)? (?:data|(?:message )?source)/i.test(
    query,
  );
  return {
    answer: createDemoAnswer(includeSources),
    retrievalQuery: 'IXL Margaret since 2 December 2026',
    chunks: DEMO_CHUNKS,
  };
}
