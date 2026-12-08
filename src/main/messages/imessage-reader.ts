import { constants, access } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync, type SQLOutputValue } from 'node:sqlite';
import type { IMessagePreview, IMessageReadResult } from '../../shared/contracts/app-api';

export function appleDateToUnixMilliseconds(
  date: number | bigint | null,
): number | null {
  if (date === null) {
    return null;
  }

  if (typeof date === 'bigint') {
    const milliseconds =
      date > 10_000_000_000_000n
        ? date / 1_000_000n + 978_307_200_000n
        : date * 1_000n + 978_307_200_000n;
    return Number(milliseconds);
  }

  const seconds = date > 10_000_000_000_000 ? date / 1_000_000_000 : date;
  return (seconds + 978307200) * 1000;
}

function toMessagePreview(
  row: Record<string, SQLOutputValue>,
): IMessagePreview {
  if (
    row.id === undefined ||
    row.text === undefined ||
    row.is_from_me === undefined ||
    row.date === undefined ||
    row.handle === undefined ||
    row.chat_name === undefined ||
    row.conversation_id === undefined ||
    (typeof row.id !== 'number' && typeof row.id !== 'bigint') ||
    (row.text !== null && typeof row.text !== 'string') ||
    (typeof row.is_from_me !== 'number' &&
      typeof row.is_from_me !== 'bigint') ||
    (row.date !== null &&
      typeof row.date !== 'number' &&
      typeof row.date !== 'bigint') ||
    (row.handle !== null && typeof row.handle !== 'string') ||
    (row.chat_name !== null && typeof row.chat_name !== 'string') ||
    (row.conversation_id !== null &&
      typeof row.conversation_id !== 'string')
  ) {
    throw new Error('Unexpected row format in the iMessage database.');
  }

  return {
    id: Number(row.id),
    text: row.text,
    isFromMe: row.is_from_me === 1 || row.is_from_me === 1n,
    appleDate: appleDateToUnixMilliseconds(row.date),
    handle: row.handle,
    chatName: row.chat_name,
    conversationId: row.conversation_id,
  };
}

export async function readRecentMessages(requestedLimit = 25): Promise<IMessageReadResult> {
  const limit = Math.min(Math.max(Math.trunc(requestedLimit), 1), 100);
  const databasePath = join(homedir(), 'Library', 'Messages', 'chat.db');

  try {
    await access(databasePath, constants.R_OK);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    return code === 'ENOENT'
      ? {
          status: 'not_found',
          messages: [],
          error: 'iMessage database was not found at ~/Library/Messages/chat.db.',
        }
      : {
          status: 'permission_denied',
          messages: [],
          error: 'macOS is not allowing access to the iMessage database.',
        };
  }

  const sql = [
    'SELECT',
    'm.ROWID AS id,',
    'm.text AS text,',
    'm.is_from_me AS is_from_me,',
    'm.date AS date,',
    'h.id AS handle,',
    'COALESCE(c.display_name, c.chat_identifier) AS chat_name,',
    'c.chat_identifier AS conversation_id',
    'FROM message m',
    'LEFT JOIN handle h ON h.ROWID = m.handle_id',
    'LEFT JOIN chat_message_join cmj ON cmj.message_id = m.ROWID',
    'LEFT JOIN chat c ON c.ROWID = cmj.chat_id',
    'ORDER BY m.date DESC',
    'LIMIT ?;',
  ].join(' ');

  let database: DatabaseSync | undefined;
  try {
    database = new DatabaseSync(databasePath, { readOnly: true });
    const statement = database.prepare(sql);
    statement.setReadBigInts(true);
    const rows = statement.all(limit);
    const messages = rows.map(toMessagePreview);

    return { status: 'connected', messages };
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    const message = detail.toLowerCase();

    if (
      message.includes('authorization denied') ||
      message.includes('operation not permitted') ||
      message.includes('not authorized') ||
      message.includes('permission denied')
    ) {
      return {
        status: 'permission_denied',
        messages: [],
        error:
          'macOS denied access. Grant Full Disk Access to the packaged App Bubulia, then fully quit and reopen it.',
      };
    }

    return {
      status: 'unavailable',
      messages: [],
      error: `Could not query the iMessage database: ${detail}`,
    };
  } finally {
    database?.close();
  }
}
