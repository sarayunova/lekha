import BetterSQLite3 from 'better-sqlite3';
import fs from 'fs-extra';
import os from 'os';
import path from 'path';
import test from 'tape';
import {
  backupSqliteDatabase,
  getTimestampedBackupFilePath,
} from '../manager';

test('getTimestampedBackupFilePath formats unique backup names and skips memory DB', (t) => {
  t.equal(getTimestampedBackupFilePath(':memory:', '1.2.0'), null);
  t.equal(getTimestampedBackupFilePath('', '1.2.0'), null);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lekha-bak-path-'));
  try {
    const dbPath = path.join(tmpDir, 'Acme.books.db');
    const fixedDate = new Date('2026-12-10T15:04:05.000Z');

    const p1 = getTimestampedBackupFilePath(dbPath, '1.2.0', fixedDate)!;
    t.ok(p1.endsWith(path.join('backups', 'Acme_1.2.0_2026-12-10_15-04-05.books.db')));

    fs.ensureDirSync(path.dirname(p1));
    fs.writeFileSync(p1, 'first');

    const p2 = getTimestampedBackupFilePath(dbPath, '1.2.0', fixedDate)!;
    t.ok(
      p2.endsWith(
        path.join('backups', 'Acme_1.2.0_2026-12-10_15-04-05_1.books.db')
      ),
      'adds collision counter instead of overwriting existing backup'
    );
  } finally {
    fs.removeSync(tmpDir);
  }
  t.end();
});

test('backupSqliteDatabase creates a valid readable SQLite copy and closes handle', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lekha-bak-copy-'));
  try {
    const dbPath = path.join(tmpDir, 'Company.books.db');
    const srcDb = BetterSQLite3(dbPath);
    srcDb.exec('CREATE TABLE test_t (id INTEGER PRIMARY KEY, val TEXT);');
    srcDb.prepare('INSERT INTO test_t (val) VALUES (?)').run('hello');
    srcDb.close();

    const backupPath = getTimestampedBackupFilePath(dbPath, '1.2.0')!;
    fs.ensureDirSync(path.dirname(backupPath));

    await backupSqliteDatabase(dbPath, backupPath);

    t.equal(fs.existsSync(backupPath), true, 'backup file exists on disk');
    const restored = BetterSQLite3(backupPath, { readonly: true });
    const row = restored.prepare('SELECT val FROM test_t WHERE id = 1').get() as {
      val: string;
    };
    restored.close();
    t.equal(row.val, 'hello', 'backup DB preserves data');
  } finally {
    fs.removeSync(tmpDir);
  }
});
