import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  type RunRecord,
  type Workspace,
  createSeedWorkspace,
  runRecordSchema,
  workspaceSchema,
} from '../shared/orchestration';

const dataDir = join(process.cwd(), 'data');
const databasePath = join(dataDir, 'agentbuilder.sqlite');

mkdirSync(dirname(databasePath), { recursive: true });

const db = new Database(databasePath);
db.pragma('journal_mode = WAL');

db.exec(`
  create table if not exists workspaces (
    id text primary key,
    payload text not null,
    updated_at text not null
  );

  create table if not exists runs (
    id text primary key,
    workspace_id text not null,
    payload text not null,
    updated_at text not null
  );
`);

const workspaceSelect = db.prepare('select payload from workspaces where id = ?');
const workspaceUpsert = db.prepare(`
  insert into workspaces (id, payload, updated_at)
  values (@id, @payload, @updatedAt)
  on conflict(id) do update set payload = excluded.payload, updated_at = excluded.updated_at
`);
const runSelect = db.prepare('select payload from runs where id = ?');
const runsSelect = db.prepare('select payload from runs where workspace_id = ? order by updated_at desc limit ?');
const runUpsert = db.prepare(`
  insert into runs (id, workspace_id, payload, updated_at)
  values (@id, @workspaceId, @payload, @updatedAt)
  on conflict(id) do update set payload = excluded.payload, updated_at = excluded.updated_at
`);

export function getWorkspace(id = 'local'): Workspace {
  const row = workspaceSelect.get(id) as { payload: string } | undefined;
  if (row) {
    return workspaceSchema.parse(JSON.parse(row.payload));
  }

  const seeded = createSeedWorkspace();
  saveWorkspace(seeded);
  return seeded;
}

export function saveWorkspace(workspace: Workspace): Workspace {
  const next = workspaceSchema.parse({ ...workspace, updatedAt: new Date().toISOString() });
  workspaceUpsert.run({
    id: next.id,
    payload: JSON.stringify(next),
    updatedAt: next.updatedAt,
  });
  return next;
}

export function getRun(id: string): RunRecord | undefined {
  const row = runSelect.get(id) as { payload: string } | undefined;
  return row ? runRecordSchema.parse(JSON.parse(row.payload)) : undefined;
}

export function listRuns(workspaceId = 'local', limit = 12): RunRecord[] {
  return (runsSelect.all(workspaceId, limit) as { payload: string }[]).map((row) =>
    runRecordSchema.parse(JSON.parse(row.payload)),
  );
}

export function saveRun(run: RunRecord): RunRecord {
  runUpsert.run({
    id: run.id,
    workspaceId: run.workspaceId,
    payload: JSON.stringify(run),
    updatedAt: run.finishedAt ?? new Date().toISOString(),
  });
  return runRecordSchema.parse(run);
}
