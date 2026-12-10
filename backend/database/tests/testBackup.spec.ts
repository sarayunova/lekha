import BetterSQLite3 from 'better-sqlite3';
import fs from 'fs-extra';
import os from 'os';
import path from 'path';
import test from 'tape';
import {
  backupSqliteDatabase,
  createManualDbBackup,
  getTimestampedBackupFilePath,
  listDbBackups,
  pruneDbBackups,
  restoreDbBackup,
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

test('listDbBackups, pruneDbBackups, and restoreDbBackup manage company backups safely', async (t) => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lekha-bak-mgr-'));
  try {
    const dbPath = path.join(tmpDir, 'Ledger.books.db');
    const createDbWithVal = (target: string, val: string) => {
      const db = BetterSQLite3(target);
      db.exec(
        'CREATE TABLE IF NOT EXISTS test_t (id INTEGER PRIMARY KEY, val TEXT);'
      );
      db.exec('DELETE FROM test_t;');
      db.prepare('INSERT INTO test_t (id, val) VALUES (1, ?)').run(val);
      db.close();
    };

    createDbWithVal(dbPath, 'v1');
    const b1 = await createManualDbBackup(dbPath, '1.2.0', 5);
    t.ok(b1 && fs.existsSync(b1), 'manual backup created');

    createDbWithVal(dbPath, 'v2');
    const b2 = await createManualDbBackup(dbPath, '1.2.0', 5);
    t.ok(b2, 'second backup created');

    const listedAll = await listDbBackups(dbPath);
    t.equal(listedAll.length, 2, 'lists both manual backups');

    // Create 1 explicitly older file to verify pruneDbBackups deletes oldest first
    const extraPath = path.join(
      tmpDir,
      'backups',
      'Ledger_1.0.0_2025-01-01_00-00-00.books.db'
    );
    fs.writeFileSync(extraPath, 'old');
    const oldTime = new Date('2025-01-01T00:00:00Z');
    fs.utimesSync(extraPath, oldTime, oldTime);

    const pruned = await pruneDbBackups(dbPath, 2);
    t.equal(pruned, 1, 'pruneDbBackups reports deleted file count');
    t.equal(fs.existsSync(extraPath), false, 'oldest backup removed');
    t.equal((await listDbBackups(dbPath)).length, 2, 'keeps newest 2 backups');

    // Overwrite live DB then restore b1 backup cleanly
    createDbWithVal(dbPath, 'corrupted-state');
    await restoreDbBackup(dbPath, b1!);

    const liveDb = BetterSQLite3(dbPath, { readonly: true });
    const restoredRow = liveDb
      .prepare('SELECT val FROM test_t WHERE id = 1')
      .get() as { val: string };
    liveDb.close();
    t.equal(restoredRow.val, 'v1', 'live DB restored to v1 snapshot');
  } finally {
    fs.removeSync(tmpDir);
  }
});
