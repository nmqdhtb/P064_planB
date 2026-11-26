// The same parameterized statements run against local SQLite and the D1 binding.
export function recordStore(database) {
  return {
    async read(scope, id) {
      const row = await database.prepare('SELECT data, revision FROM workspace_records WHERE scope = ? AND id = ?').bind(scope, id).first();
      return row ? {value: JSON.parse(row.data), revision: row.revision} : null;
    },
    async list(scope) {
      const {results} = await database.prepare('SELECT id, data, revision FROM workspace_records WHERE scope = ? ORDER BY id').bind(scope).all();
      return results.map(row => ({id: row.id, value: JSON.parse(row.data), revision: row.revision}));
    },
    async save(scope, id, revision, value) {
      const data = JSON.stringify(value);
      const statement = revision === 0
        ? database.prepare('INSERT OR IGNORE INTO workspace_records (scope, id, data) VALUES (?, ?, ?)').bind(scope, id, data)
        : database.prepare('UPDATE workspace_records SET data = ?, revision = revision + 1 WHERE scope = ? AND id = ? AND revision = ?').bind(data, scope, id, revision);
      const result = await statement.run();
      return result.meta.changes === 1;
    }
  };
}

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Retry a contended update using the latest committed value so requests do not discard each other.
export async function updateRecord(store, scope, id, change) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const current = await store.read(scope, id);
    const value = change(current?.value);
    if (await store.save(scope, id, current?.revision ?? 0, value)) return value;
  }
  throw new ApiError(409, 'Dữ liệu vừa được cập nhật. Vui lòng thử lại.');
}
