import BetterSQLite3 from 'better-sqlite3';
import fs from 'fs-extra';
import { DatabaseError } from 'fyo/utils/errors';
import path from 'path';
import { DatabaseDemuxBase, DatabaseMethod } from 'utils/db/types';
import { getMapFromList } from 'utils/index';
import { Version } from 'utils/version';
import { getSchemas } from '../../schemas';
import { databaseMethodSet, unlinkIfExists } from '../helpers';
import patches from '../patches';
import { BespokeQueries } from './bespoke';
import DatabaseCore from './core';
import { runPatches } from './runPatch';
import { BespokeFunction, Patch, RawCustomField } from './types';

export class DatabaseManager extends DatabaseDemuxBase {
  db?: DatabaseCore;
  rawCustomFields: RawCustomField[] = [];

  get #isInitialized(): boolean {
    return this.db !== undefined && this.db.knex !== undefined;
  }

  getSchemaMap() {
    if (this.#isInitialized) {
      return this.db?.schemaMap ?? getSchemas('-', this.rawCustomFields);
    }

    return getSchemas('-', this.rawCustomFields);
  }

  async createNewDatabase(dbPath: string, countryCode: string) {
    await unlinkIfExists(dbPath);
    return await this.connectToDatabase(dbPath, countryCode);
  }

  async connectToDatabase(dbPath: string, countryCode?: string) {
    countryCode = await this._connect(dbPath, countryCode);
    await this.#migrate();
    return countryCode;
  }

  async _connect(dbPath: string, countryCode?: string) {
    countryCode ??= await DatabaseCore.getCountryCode(dbPath);
    this.db = new DatabaseCore(dbPath);
    await this.db.connect();
    await this.setRawCustomFields();
    const schemaMap = getSchemas(countryCode, this.rawCustomFields);
    this.db.setSchemaMap(schemaMap);
    return countryCode;
  }

  async setRawCustomFields() {
    try {
      this.rawCustomFields = (await this.db?.knex?.(
        'CustomField'
      )) as RawCustomField[];
    } catch {}
  }

  async #migrate(): Promise<void> {
    if (!this.#isInitialized) {
      return;
    }

    const isFirstRun = await this.#getIsFirstRun();
    if (isFirstRun) {
      await this.db!.migrate();
    }

    await this.#executeMigration();
  }

  async #executeMigration() {
    const version = await this.#getAppVersion();
    const patches = await this.#getPatchesToExecute(version);

    const hasPatches = !!patches.pre.length || !!patches.post.length;
    if (hasPatches) {
      await this.#createBackup();
    }

    await runPatches(patches.pre, this, version);
    await this.db!.migrate({
      pre: async () => {
        if (hasPatches) {
          return;
        }

        await this.#createBackup();
      },
    });
    await runPatches(patches.post, this, version);
  }

  async #getPatchesToExecute(
    version: string
  ): Promise<{ pre: Patch[]; post: Patch[] }> {
    if (this.db === undefined) {
      return { pre: [], post: [] };
    }

    const query = (await this.db.knex!('PatchRun').select()) as {
      name: string;
      version?: string;
      failed?: boolean;
    }[];

    const runPatchesMap = getMapFromList(query, 'name');
    /**
     * A patch is run only if:
     * - it hasn't run and was added in a future version
     *    i.e. app version is before patch added version
     * - it ran but failed in some other version (i.e fixed)
     */
    const filtered = patches
      .filter((p) => {
        const exec = runPatchesMap[p.name];
        if (!exec && Version.lte(version, p.version)) {
          return true;
        }

        if (exec?.failed && exec?.version !== version) {
          return true;
        }

        return false;
      })
      .sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0));

    return {
      pre: filtered.filter((p) => p.patch.beforeMigrate),
      post: filtered.filter((p) => !p.patch.beforeMigrate),
    };
  }

  async call(method: DatabaseMethod, ...args: unknown[]) {
    if (!this.#isInitialized) {
      return;
    }

    if (!databaseMethodSet.has(method)) {
      return;
    }

    // @ts-ignore
    const response = await this.db[method](...args);
    if (method === 'close') {
      delete this.db;
    }

    return response;
  }

  async callBespoke(method: string, ...args: unknown[]): Promise<unknown> {
    if (!this.#isInitialized) {
      return;
    }

    if (!BespokeQueries.hasOwnProperty(method)) {
      throw new DatabaseError(`invalid bespoke db function ${method}`);
    }

    const queryFunction: BespokeFunction =
      BespokeQueries[method as keyof BespokeFunction];
    return await queryFunction(this.db!, ...args);
  }

  async #getIsFirstRun(): Promise<boolean> {
    const knex = this.db?.knex;
    if (!knex) {
      return true;
    }

    const query = await knex('sqlite_master').where({
      type: 'table',
      name: 'PatchRun',
    });
    return !query.length;
  }

  async #createBackup() {
    const { dbPath } = this.db ?? {};
    if (!dbPath || dbPath === ':memory:' || process.env.IS_TEST) {
      return;
    }

    const version = await this.#getAppVersion();
    const backupPath = getTimestampedBackupFilePath(dbPath, version);
    if (!backupPath) {
      return;
    }

    fs.ensureDirSync(path.dirname(backupPath));
    await backupSqliteDatabase(dbPath, backupPath);
    await pruneDbBackups(dbPath);
  }

  async #getAppVersion(): Promise<string> {
    const knex = this.db?.knex;
    if (!knex) {
      return '0.0.0';
    }

    const query = await knex('SingleValue')
      .select('value')
      .where({ fieldname: 'version', parent: 'SystemSettings' });
    const value = (query[0] as undefined | { value: string })?.value;
    return value || '0.0.0';
  }

  getDriver() {
    const { dbPath } = this.db ?? {};
    if (!dbPath) {
      return null;
    }

    return BetterSQLite3(dbPath, { readonly: true });
  }
}

export interface DbBackupEntry {
  name: string;
  filePath: string;
  size: number;
  modified: string;
}

function getDbBaseName(dbPath: string): string {
  let fileName = path.parse(dbPath).name;
  if (fileName.endsWith('.books')) {
    fileName = fileName.slice(0, -6);
  }
  return fileName;
}

export function getTimestampedBackupFilePath(
  dbPath: string,
  version: string,
  now = new Date()
): string | null {
  if (!dbPath || dbPath === ':memory:') {
    return null;
  }

  const fileName = getDbBaseName(dbPath);
  const backupFolder = path.join(path.dirname(dbPath), 'backups');
  const stamp = now
    .toISOString()
    .replace(/[:.]/g, '-')
    .replace('T', '_')
    .slice(0, 19);
  const safeVersion = (version || '0.0.0').replace(/[^a-zA-Z0-9._-]/g, '_');

  let candidate = path.join(
    backupFolder,
    `${fileName}_${safeVersion}_${stamp}.books.db`
  );
  let suffix = 1;
  while (fs.existsSync(candidate)) {
    candidate = path.join(
      backupFolder,
      `${fileName}_${safeVersion}_${stamp}_${suffix}.books.db`
    );
    suffix += 1;
  }

  return candidate;
}

export async function backupSqliteDatabase(
  dbPath: string,
  backupPath: string
): Promise<void> {
  const db = BetterSQLite3(dbPath, { readonly: true });
  try {
    await db.backup(backupPath);
  } finally {
    db.close();
  }
}

export async function listDbBackups(dbPath: string): Promise<DbBackupEntry[]> {
  if (!dbPath || dbPath === ':memory:') {
    return [];
  }

  const backupFolder = path.join(path.dirname(dbPath), 'backups');
  if (!(await fs.pathExists(backupFolder))) {
    return [];
  }

  const prefix = `${getDbBaseName(dbPath)}_`;
  const entries = await fs.readdir(backupFolder);
  const results: (DbBackupEntry & { mtimeMs: number })[] = [];

  for (const name of entries) {
    if (!name.startsWith(prefix) || !name.endsWith('.books.db')) {
      continue;
    }
    const filePath = path.join(backupFolder, name);
    const stat = await fs.stat(filePath);
    if (!stat.isFile()) {
      continue;
    }
    results.push({
      name,
      filePath,
      size: stat.size,
      modified: stat.mtime.toISOString(),
      mtimeMs: stat.mtimeMs,
    });
  }

  results.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return results.map(({ name, filePath, size, modified }) => ({
    name,
    filePath,
    size,
    modified,
  }));
}

export async function pruneDbBackups(
  dbPath: string,
  keepCount = 10
): Promise<number> {
  if (keepCount < 1) {
    return 0;
  }

  const backups = await listDbBackups(dbPath);
  const toDelete = backups.slice(keepCount);
  for (const entry of toDelete) {
    await fs.unlink(entry.filePath);
  }
  return toDelete.length;
}

export async function createManualDbBackup(
  dbPath: string,
  version: string,
  keepCount = 10
): Promise<string | null> {
  const backupPath = getTimestampedBackupFilePath(dbPath, version);
  if (!backupPath || !(await fs.pathExists(dbPath))) {
    return null;
  }

  await fs.ensureDir(path.dirname(backupPath));
  await backupSqliteDatabase(dbPath, backupPath);
  await pruneDbBackups(dbPath, keepCount);
  return backupPath;
}

export async function restoreDbBackup(
  targetDbPath: string,
  backupFilePath: string
): Promise<void> {
  if (!(await fs.pathExists(backupFilePath))) {
    throw new DatabaseError(`Backup file not found: ${backupFilePath}`);
  }

  const expectedFolder = path.resolve(path.dirname(targetDbPath), 'backups');
  const resolvedBackup = path.resolve(backupFilePath);
  if (!resolvedBackup.startsWith(expectedFolder + path.sep)) {
    throw new DatabaseError('Backup file must reside in company backups folder.');
  }

  if (await fs.pathExists(targetDbPath)) {
    const safetyPath = getTimestampedBackupFilePath(
      targetDbPath,
      'pre-restore'
    );
    if (safetyPath) {
      await fs.ensureDir(path.dirname(safetyPath));
      await backupSqliteDatabase(targetDbPath, safetyPath);
    }
  }

  await backupSqliteDatabase(resolvedBackup, targetDbPath);
}

export default new DatabaseManager();
