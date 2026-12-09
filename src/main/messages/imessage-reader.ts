import { constants, access } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import {
  DatabaseSync,
  type SQLInputValue,
  type SQLOutputValue,
} from 'node:sqlite';
import type {
  IMessagePreview,
  IMessageReadRange,
  IMessageReadResult,
} from '../../shared/contracts/app-api';
import {
  normalizeContactIdentifier,
  readContactNames,
} from './contact-names';

const APPLE_EPOCH_UNIX_SECONDS = 978_307_200;
const APPLE_EPOCH_UNIX_MILLISECONDS = APPLE_EPOCH_UNIX_SECONDS * 1000;
const DAY_IN_MILLISECONDS = 24 * 60 * 60 * 1000;

const READ_RANGE_MILLISECONDS: Record<IMessageReadRange, number> = {
  'past-24-hours': DAY_IN_MILLISECONDS,
  'past-week': 7 * DAY_IN_MILLISECONDS,
  'past-month': 30 * DAY_IN_MILLISECONDS,
};

export function getIMessageReadCutoffs(
  range: IMessageReadRange,
  now = Date.now(),
): {
  cutoffAppleMilliseconds: number;
  cutoffAppleSeconds: number;
  cutoffAppleNanoseconds: bigint;
} {
  const cutoffAppleMilliseconds =
    now -
    READ_RANGE_MILLISECONDS[range] -
    APPLE_EPOCH_UNIX_MILLISECONDS;
  return {
    cutoffAppleMilliseconds,
    cutoffAppleSeconds: Math.ceil(cutoffAppleMilliseconds / 1000),
    cutoffAppleNanoseconds: BigInt(cutoffAppleMilliseconds) * 1_000_000n,
  };
}

export function appleDateToUnixMilliseconds(
  date: number | bigint | null,
): number | null {
  if (date === null) {
    return null;
  }

  if (typeof date === 'bigint') {
    const milliseconds =
      date > 10_000_000_000_000n
        ? date / 1_000_000n + BigInt(APPLE_EPOCH_UNIX_MILLISECONDS)
        : date * 1_000n + BigInt(APPLE_EPOCH_UNIX_MILLISECONDS);
    return Number(milliseconds);
  }

  const seconds = date > 10_000_000_000_000 ? date / 1_000_000_000 : date;
  return (seconds + APPLE_EPOCH_UNIX_SECONDS) * 1000;
}

export function getIMessageSourceId(id: number | bigint): string {
  return `imessage:${id.toString()}`;
}

const MESSAGE_SELECT = [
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
].join(' ');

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
    sourceId: getIMessageSourceId(row.id),
    text: row.text,
    isFromMe: row.is_from_me === 1 || row.is_from_me === 1n,
    appleDate: appleDateToUnixMilliseconds(row.date),
    handle: row.handle,
    contactName: null,
    chatName: row.chat_name,
    conversationId: row.conversation_id,
  };
}

async function readMessages(
  sql: string,
  parameters: SQLInputValue[],
): Promise<IMessageReadResult> {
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

  let database: DatabaseSync | undefined;
  try {
    database = new DatabaseSync(databasePath, { readOnly: true });
    const statement = database.prepare(sql);
    statement.setReadBigInts(true);
    const rows = statement.all(...parameters);
    const messages = rows.map(toMessagePreview);
    const contactRead = await readContactNames(
      messages.flatMap((message) =>
        [message.handle, message.chatName, message.conversationId].filter(
          (identifier): identifier is string => identifier !== null,
        ),
      ),
    );
    for (const message of messages) {
      message.contactName = [
        message.handle,
        message.chatName,
        message.conversationId,
      ]
        .filter((identifier): identifier is string => identifier !== null)
        .map((identifier) =>
          contactRead.names.get(normalizeContactIdentifier(identifier)),
        )
        .find((name) => name !== undefined) ?? null;
    }

    return {
      status: 'connected',
      messages,
      ...(contactRead.warning
        ? { contactNamesWarning: contactRead.warning }
        : {}),
    };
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

export async function readMessagesFromRange(
  range: IMessageReadRange,
  now = Date.now(),
): Promise<IMessageReadResult> {
  const {
    cutoffAppleSeconds,
    cutoffAppleNanoseconds,
  } = getIMessageReadCutoffs(range, now);
  const sql = [
    MESSAGE_SELECT,
    'WHERE (m.date > 10000000000 AND m.date >= ?)',
    'OR (m.date <= 10000000000 AND m.date >= ?)',
    'ORDER BY CASE WHEN m.date > 10000000000',
    'THEN m.date / 1000000.0 ELSE m.date * 1000.0 END DESC;',
  ].join(' ');

  return readMessages(sql, [cutoffAppleNanoseconds, cutoffAppleSeconds]);
}

export async function readMessagesFromPast24Hours(
  now = Date.now(),
): Promise<IMessageReadResult> {
  return readMessagesFromRange('past-24-hours', now);
}
