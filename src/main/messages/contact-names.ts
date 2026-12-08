import { access, readdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync, type SQLOutputValue } from 'node:sqlite';

const CONTACT_DATABASE_FILENAME = /^AddressBook(?:-v\d+)?\.(?:abcddb|sqlitedb)$/;
const CONTACTS_QUERY = [
  'SELECT r.ZFIRSTNAME AS first_name, r.ZLASTNAME AS last_name,',
  'r.ZORGANIZATION AS organization, p.ZFULLNUMBER AS identifier',
  'FROM ZABCDRECORD r',
  'JOIN ZABCDPHONENUMBER p ON p.ZOWNER = r.Z_PK',
  'WHERE p.ZFULLNUMBER IS NOT NULL',
  'UNION ALL',
  'SELECT r.ZFIRSTNAME AS first_name, r.ZLASTNAME AS last_name,',
  'r.ZORGANIZATION AS organization, e.ZADDRESS AS identifier',
  'FROM ZABCDRECORD r',
  'JOIN ZABCDEMAILADDRESS e ON e.ZOWNER = r.Z_PK',
  'WHERE e.ZADDRESS IS NOT NULL;',
].join(' ');

export interface ContactNameReadResult {
  names: Map<string, string>;
  warning?: string;
}

export function normalizeContactIdentifier(identifier: string): string {
  const value = identifier.trim();
  if (value.includes('@')) {
    return value.toLowerCase();
  }

  const digits = value.replace(/\D/g, '');
  if (digits.startsWith('61') && digits.length === 11) {
    return `0${digits.slice(2)}`;
  }

  return digits || value.toLowerCase();
}

async function databasePathsIn(directory: string): Promise<string[]> {
  try {
    const entries = await readdir(directory);
    return entries
      .filter((entry) => CONTACT_DATABASE_FILENAME.test(entry))
      .map((entry) => join(directory, entry));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return [];
    }
    throw error;
  }
}

async function contactDatabasePaths(directory: string): Promise<string[]> {
  const sourcesPath = join(directory, 'Sources');
  const sourceDirectories = await readdir(sourcesPath, {
    withFileTypes: true,
  }).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') {
      return [];
    }
    throw error;
  });
  const sourcePaths = await Promise.all(
    sourceDirectories
      .filter((entry) => entry.isDirectory() || entry.isSymbolicLink())
      .map((entry) => databasePathsIn(join(sourcesPath, entry.name))),
  );
  return [
    ...(await databasePathsIn(directory)),
    ...sourcePaths.flat(),
  ];
}

function getContactName(
  row: Record<string, SQLOutputValue>,
): { name: string; rank: number } | null {
  const firstName =
    typeof row.first_name === 'string' ? row.first_name.trim() : '';
  const lastName =
    typeof row.last_name === 'string' ? row.last_name.trim() : '';
  const fullName = [firstName, lastName].filter(Boolean).join(' ');
  const organization =
    typeof row.organization === 'string' ? row.organization.trim() : '';

  return fullName
    ? { name: fullName, rank: [firstName, lastName].filter(Boolean).length }
    : organization
      ? { name: organization, rank: 0 }
      : null;
}

export async function readContactNames(
  identifiers: string[],
  directory = join(homedir(), 'Library', 'Application Support', 'AddressBook'),
): Promise<ContactNameReadResult> {
  const requested = new Set(
    identifiers.map(normalizeContactIdentifier).filter(Boolean),
  );
  const names = new Map<string, string>();
  if (requested.size === 0) {
    return { names };
  }

  let paths: string[];
  try {
    paths = await contactDatabasePaths(directory);
  } catch {
    return {
      names,
      warning: 'Could not locate local Contacts databases; showing addresses.',
    };
  }

  let readableDatabaseCount = 0;
  let readError = false;
  const nameRanks = new Map<string, number>();
  for (const path of paths) {
    try {
      await access(path);
      const database = new DatabaseSync(path, { readOnly: true });
      try {
        const rows = database.prepare(CONTACTS_QUERY).all();
        readableDatabaseCount += 1;
        for (const row of rows) {
          if (
            typeof row.identifier !== 'string' ||
            !requested.has(normalizeContactIdentifier(row.identifier))
          ) {
            continue;
          }

          const contact = getContactName(row);
          if (contact) {
            const key = normalizeContactIdentifier(row.identifier);
            if ((nameRanks.get(key) ?? 0) < contact.rank || !names.has(key)) {
              names.set(key, contact.name);
              nameRanks.set(key, contact.rank);
            }
          }
        }
      } finally {
        database.close();
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        readError = true;
      }
    }
  }

  if (readableDatabaseCount === 0) {
    return {
      names,
      warning: readError
        ? 'Could not read local Contacts; grant Full Disk Access to match names.'
        : 'No local Contacts database was found; showing addresses.',
    };
  }

  return {
    names,
    ...(readError
      ? {
          warning:
            'Some local Contacts databases could not be read; unmatched addresses may remain.',
        }
      : {}),
  };
}
