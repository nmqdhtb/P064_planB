import {DatabaseSync} from 'node:sqlite';
import {mkdirSync, readFileSync} from 'node:fs';
import {dirname} from 'node:path';

export function openLocalDatabase(filename) {
  if (filename !== ':memory:') mkdirSync(dirname(filename), {recursive:true});
  const database = new DatabaseSync(filename);
  database.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');
  const migration = readFileSync(new URL('../drizzle/0000_workspace_records.sql', import.meta.url), 'utf8');
  database.exec(migration.replace('CREATE TABLE ', 'CREATE TABLE IF NOT EXISTS '));
  return {
    prepare(query) {
      const statement = database.prepare(query);
      return { bind(...values) {
        return {
          first: () => statement.get(...values),
          all: () => ({results:statement.all(...values)}),
          run: () => ({meta:{changes:statement.run(...values).changes}})
        };
      }};
    },
    close: () => database.close()
  };
}
