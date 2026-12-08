import { mkdtemp, mkdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import { readContactNames } from './contact-names';

const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) =>
      rm(directory, { recursive: true, force: true }),
    ),
  );
});

describe('readContactNames', () => {
  it('resolves phone numbers and emails to local contact names', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'bubulia-contacts-'));
    temporaryDirectories.push(directory);
    const sourcePath = join(directory, 'Sources', 'local');
    await mkdir(sourcePath, { recursive: true });

    const contactDatabaseSql = `
      CREATE TABLE ZABCDRECORD (
        Z_PK INTEGER PRIMARY KEY,
        ZFIRSTNAME TEXT,
        ZLASTNAME TEXT,
        ZORGANIZATION TEXT
      );
      CREATE TABLE ZABCDPHONENUMBER (ZOWNER INTEGER, ZFULLNUMBER TEXT);
      CREATE TABLE ZABCDEMAILADDRESS (ZOWNER INTEGER, ZADDRESS TEXT);
    `;
    const primaryDatabase = new DatabaseSync(
      join(sourcePath, 'AddressBook-v23.abcddb'),
    );
    try {
      primaryDatabase.exec(contactDatabaseSql);
      primaryDatabase.exec(`
        INSERT INTO ZABCDRECORD VALUES (1, 'Olga', 'Wen', NULL);
        INSERT INTO ZABCDPHONENUMBER VALUES (1, '0410 729 878');
        INSERT INTO ZABCDEMAILADDRESS VALUES (1, 'Olga@example.com');
      `);
    } finally {
      primaryDatabase.close();
    }

    const duplicateDatabase = new DatabaseSync(
      join(directory, 'AddressBook-v22.abcddb'),
    );
    try {
      duplicateDatabase.exec(contactDatabaseSql);
      duplicateDatabase.exec(`
        INSERT INTO ZABCDRECORD VALUES (1, 'Mum', NULL, NULL);
        INSERT INTO ZABCDPHONENUMBER VALUES (1, '0410 729 878');
      `);
    } finally {
      duplicateDatabase.close();
    }

    const result = await readContactNames(
      ['+61410729878', 'olga@EXAMPLE.com'],
      directory,
    );

    expect(result.names.get('0410729878')).toBe('Olga Wen');
    expect(result.names.get('olga@example.com')).toBe('Olga Wen');
    expect(result.warning).toBeUndefined();
  });
});
