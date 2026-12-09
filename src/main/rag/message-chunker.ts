import type { IMessagePreview } from '../../shared/contracts/app-api';

export const MAX_CHUNK_CHARACTERS = 1200;

export interface MessageChunk {
  sourceId: string;
  chunkIndex: number;
  text: string;
}

function splitMessageText(text: string | null): string[] {
  const characters = Array.from(text ?? '');
  if (characters.length === 0) {
    return [''];
  }

  const chunks: string[] = [];
  let start = 0;
  while (start < characters.length) {
    let end = Math.min(start + MAX_CHUNK_CHARACTERS, characters.length);
    if (end < characters.length) {
      const minimumBreak = start + Math.floor(MAX_CHUNK_CHARACTERS / 2);
      for (let index = end - 1; index >= minimumBreak; index -= 1) {
        if (/\s/u.test(characters[index] ?? '')) {
          end = index + 1;
          break;
        }
      }
    }

    chunks.push(characters.slice(start, end).join(''));
    start = end;
  }
  return chunks;
}

export function chunkMessages(messages: IMessagePreview[]): MessageChunk[] {
  return messages.flatMap((message) =>
    splitMessageText(message.text).map((text, chunkIndex) => ({
      sourceId: message.sourceId,
      chunkIndex,
      text,
    })),
  );
}
