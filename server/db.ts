import Database from 'better-sqlite3';
import { nanoid } from 'nanoid';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import {
  type MemoryWrite,
  type RunRecord,
  type Workspace,
  type WorkflowSnapshot,
  createSeedWorkspace,
  defaultMemoryStores,
  defaultProviders,
  runRecordSchema,
  workflowSnapshotSchema,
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

  create table if not exists memory_entries (
    id text primary key,
    workspace_id text not null,
    run_id text not null,
    node_id text not null,
    store_id text not null,
    key text not null,
    summary text not null,
    payload text not null,
    created_at text not null
  );

  create index if not exists memory_entries_workspace_store_idx
  on memory_entries (workspace_id, store_id, created_at desc);

  create table if not exists workflow_snapshots (
    id text primary key,
    name text not null,
    payload text not null,
    created_at text not null,
    updated_at text not null
  );

  create index if not exists workflow_snapshots_updated_idx
  on workflow_snapshots (updated_at desc);
`);

const workspaceSelect = db.prepare('select payload from workspaces where id = ?');
const workspaceUpsert = db.prepare(`
  insert into workspaces (id, payload, updated_at)
  values (@id, @payload, @updatedAt)
  on conflict(id) do update set payload = excluded.payload, updated_at = excluded.updated_at
`);
const runSelect = db.prepare('select payload from runs where id = ?');
const runsSelect = db.prepare('select payload from runs where workspace_id = ? order by updated_at desc limit ?');
const allRunsSelect = db.prepare('select payload from runs');
const runUpsert = db.prepare(`
  insert into runs (id, workspace_id, payload, updated_at)
  values (@id, @workspaceId, @payload, @updatedAt)
  on conflict(id) do update set payload = excluded.payload, updated_at = excluded.updated_at
`);
const memoryEntryUpsert = db.prepare(`
  insert into memory_entries (id, workspace_id, run_id, node_id, store_id, key, summary, payload, created_at)
  values (@id, @workspaceId, @runId, @nodeId, @storeId, @key, @summary, @payload, @createdAt)
  on conflict(id) do update set
    workspace_id = excluded.workspace_id,
    run_id = excluded.run_id,
    node_id = excluded.node_id,
    store_id = excluded.store_id,
    key = excluded.key,
    summary = excluded.summary,
    payload = excluded.payload,
    created_at = excluded.created_at
`);
const memoryEntriesSelect = db.prepare(`
  select payload from memory_entries
  where workspace_id = ?
  order by created_at desc
  limit ?
`);
const workflowSnapshotSelect = db.prepare('select payload from workflow_snapshots where id = ?');
const workflowSnapshotsSelect = db.prepare('select payload from workflow_snapshots order by updated_at desc limit ?');
const workflowSnapshotUpsert = db.prepare(`
  insert into workflow_snapshots (id, name, payload, created_at, updated_at)
  values (@id, @name, @payload, @createdAt, @updatedAt)
  on conflict(id) do update set
    name = excluded.name,
    payload = excluded.payload,
    updated_at = excluded.updated_at
`);

backfillMemoryEntriesFromRuns();

export function getWorkspace(id = 'local'): Workspace {
  const row = workspaceSelect.get(id) as { payload: string } | undefined;
  if (row) {
    const parsed = workspaceSchema.parse(JSON.parse(row.payload));
    const reconciled = reconcileWorkspaceDefaults(parsed);
    if (
      JSON.stringify(parsed.providers) !== JSON.stringify(reconciled.providers) ||
      JSON.stringify(parsed.memoryStores) !== JSON.stringify(reconciled.memoryStores) ||
      JSON.stringify(parsed.nodes) !== JSON.stringify(reconciled.nodes) ||
      parsed.description !== reconciled.description ||
      JSON.stringify(parsed.guidedSuggestions) !== JSON.stringify(reconciled.guidedSuggestions)
    ) {
      return saveWorkspace(reconciled);
    }
    return reconciled;
  }

  const seeded = createSeedWorkspace();
  saveWorkspace(seeded);
  return seeded;
}

function reconcileWorkspaceDefaults(workspace: Workspace): Workspace {
  const providerIds = new Set(workspace.providers.map((provider) => provider.id));
  const memoryIds = new Set(workspace.memoryStores.map((memory) => memory.id));
  const seededWorkspace = createSeedWorkspace();
  const seededNodes = new Map(seededWorkspace.nodes.map((node) => [node.id, node]));
  const hasLegacyCommandPaletteSuggestions = workspace.guidedSuggestions.some((suggestion) => suggestion.trim().startsWith('/'));
  const legacyDescriptionMarker = ['command', 'driven'].join('-');
  return {
    ...workspace,
    description: workspace.description.includes(legacyDescriptionMarker) ? seededWorkspace.description : workspace.description,
    providers: [
      ...defaultProviders.filter((provider) => !providerIds.has(provider.id)),
      ...workspace.providers,
    ],
    memoryStores: [
      ...workspace.memoryStores,
      ...defaultMemoryStores.filter((memory) => !memoryIds.has(memory.id)),
    ],
    nodes: workspace.nodes.map((node) => {
      const seeded = seededNodes.get(node.id);
      const nextData = { ...node.data };
      if (
        node.id === 'agent-builder'
        && !defaultProviders.some((provider) => provider.id === node.data.modelProviderId)
        && node.data.modelMode === 'local-open-source'
      ) {
        nextData.modelProviderId = 'vllm';
        nextData.modelName = 'Qwen/Qwen2.5-7B-Instruct';
        nextData.modelMode = 'local-open-source';
        nextData.requiresGpu = true;
      }
      if (!nextData.mcpConnections.length && seeded?.data.mcpConnections.length) {
        nextData.mcpConnections = seeded.data.mcpConnections;
      }
      return { ...node, data: nextData };
    }),
    guidedSuggestions: hasLegacyCommandPaletteSuggestions ? seededWorkspace.guidedSuggestions : workspace.guidedSuggestions,
  };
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
  const next = runRecordSchema.parse(run);
  const persist = db.transaction((record: RunRecord) => {
    runUpsert.run({
      id: record.id,
      workspaceId: record.workspaceId,
      payload: JSON.stringify(record),
      updatedAt: record.finishedAt ?? new Date().toISOString(),
    });
    for (const write of record.memoryWrites) {
      memoryEntryUpsert.run({
        id: write.id,
        workspaceId: record.workspaceId,
        runId: write.runId,
        nodeId: write.nodeId,
        storeId: write.storeId,
        key: write.key,
        summary: write.summary,
        payload: JSON.stringify(write),
        createdAt: write.createdAt,
      });
    }
  });
  persist(next);
  return next;
}

export function listMemoryEntries(workspaceId = 'local', limit = 50): MemoryWrite[] {
  return (memoryEntriesSelect.all(workspaceId, limit) as { payload: string }[]).map((row) =>
    JSON.parse(row.payload) as MemoryWrite,
  );
}

export function createWorkflowSnapshot(workspace: Workspace, name?: string): WorkflowSnapshot {
  const now = new Date().toISOString();
  const snapshot = workflowSnapshotSchema.parse({
    id: `workflow-${nanoid(10)}`,
    name: name?.trim() || workspace.name || 'Untitled workflow',
    objective: workspace.objective,
    description: workspace.description,
    nodeCount: workspace.nodes.length,
    edgeCount: workspace.edges.length,
    memoryStoreCount: workspace.memoryStores.length,
    mcpConnectionCount: workspace.nodes.reduce((total, node) => total + node.data.mcpConnections.length, 0),
    workspace,
    createdAt: now,
    updatedAt: now,
  });
  workflowSnapshotUpsert.run({
    id: snapshot.id,
    name: snapshot.name,
    payload: JSON.stringify(snapshot),
    createdAt: snapshot.createdAt,
    updatedAt: snapshot.updatedAt,
  });
  return snapshot;
}

export function listWorkflowSnapshots(limit = 20): WorkflowSnapshot[] {
  return (workflowSnapshotsSelect.all(limit) as { payload: string }[]).map((row) =>
    workflowSnapshotSchema.parse(JSON.parse(row.payload)),
  );
}

export function getWorkflowSnapshot(id: string): WorkflowSnapshot | undefined {
  const row = workflowSnapshotSelect.get(id) as { payload: string } | undefined;
  return row ? workflowSnapshotSchema.parse(JSON.parse(row.payload)) : undefined;
}

export function applyWorkflowSnapshot(id: string): Workspace | undefined {
  const snapshot = getWorkflowSnapshot(id);
  if (!snapshot) {
    return undefined;
  }
  return saveWorkspace({ ...snapshot.workspace, id: 'local' });
}

function backfillMemoryEntriesFromRuns() {
  const rows = allRunsSelect.all() as { payload: string }[];
  const insert = db.transaction(() => {
    for (const row of rows) {
      const run = runRecordSchema.parse(JSON.parse(row.payload));
      for (const write of run.memoryWrites) {
        memoryEntryUpsert.run({
          id: write.id,
          workspaceId: run.workspaceId,
          runId: write.runId,
          nodeId: write.nodeId,
          storeId: write.storeId,
          key: write.key,
          summary: write.summary,
          payload: JSON.stringify(write),
          createdAt: write.createdAt,
        });
      }
    }
  });
  insert();
}
