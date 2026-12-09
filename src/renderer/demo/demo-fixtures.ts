import type {
  IMessageAnswerResult,
  IMessagePreview,
  IMessageReadResult,
  IRetrievedMessageChunk,
} from '../../shared/contracts/app-api';

const DEMO_MESSAGES: IMessagePreview[] = [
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

export const DEMO_MESSAGE_READ_RESULT: IMessageReadResult = {
  status: 'connected',
  messages: DEMO_MESSAGES,
};

const DEMO_CHUNKS: IRetrievedMessageChunk[] = DEMO_MESSAGES
  .filter((message) => message.text !== 'IXL')
  .map((message) => ({
    chunkId: `demo-${message.sourceId}`,
    sourceId: message.sourceId,
    chunkIndex: 0,
    text: message.text ?? '',
    contactName: message.contactName,
    messageDateMs: message.appleDate,
    feedback: null,
  }));

const ANSWER_WITH_SOURCES = `### IXL units reported by Margaret since 2 December 2026

| Day and reported units | Count |
|:---|---:|
| Monday, 7 December — P.5 Math [imessage:17560]; P.6 Math [imessage:17561]; PP.2 English [imessage:17562, imessage:17566] | 4 |
| Tuesday, 8 December — P.7 Math [imessage:17644]; QQ.2 English [imessage:17648] | 2 |
| Wednesday, 9 December — P.9 Math [imessage:17781]; P.10 Math [imessage:17783]; O.1 English [imessage:17793] | 3 |

**Total: 9 reported units across 3 days.** The standalone “IXL” message was excluded because it did not identify a unit.`;

const ANSWER_WITHOUT_SOURCES = `### IXL units reported by Margaret since 2 December 2026

| Day and reported units | Count |
|:---|---:|
| Monday, 7 December — P.5 Math; P.6 Math; PP.2 English ×2 | 4 |
| Tuesday, 8 December — P.7 Math; QQ.2 English | 2 |
| Wednesday, 9 December — P.9 Math; P.10 Math; O.1 English | 3 |

**Total: 9 reported units across 3 days.** The standalone “IXL” message was excluded because it did not identify a unit.`;

export function getDemoAnswer(query: string): IMessageAnswerResult {
  const omitSources = /no need to cite message source/i.test(query);
  return {
    answer: omitSources ? ANSWER_WITHOUT_SOURCES : ANSWER_WITH_SOURCES,
    retrievalQuery: 'IXL Margaret since 2 December 2026',
    chunks: DEMO_CHUNKS,
  };
}
