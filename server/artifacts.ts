import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import type { RunArtifact, RunRecord } from '../shared/orchestration';

export type ArtifactContent = {
  artifact: RunArtifact;
  content: string;
  encoding: 'utf8' | 'base64';
  dataUrl?: string;
  truncated: boolean;
};

const maxArtifactBytes = 200_000;

export function readRunArtifact(run: RunRecord, artifactId: string): ArtifactContent | undefined {
  const artifact = run.artifacts.find((item) => item.id === artifactId);
  if (!artifact?.path) {
    return undefined;
  }

  const runDir = resolve(process.cwd(), 'data', 'artifacts', run.id);
  const artifactPath = resolve(artifact.path);
  if (!artifactPath.startsWith(`${runDir}/`) && artifactPath !== runDir) {
    return undefined;
  }
  if (!existsSync(artifactPath) || !realpathSync(artifactPath).startsWith(realpathSync(runDir))) {
    return undefined;
  }

  const isImage = artifact.mimeType?.startsWith('image/') ?? false;
  if (isImage) {
    const buffer = readFileSync(artifactPath);
    const base64 = buffer.length > maxArtifactBytes ? buffer.subarray(0, maxArtifactBytes).toString('base64') : buffer.toString('base64');
    return {
      artifact,
      content: base64,
      encoding: 'base64',
      dataUrl: `data:${artifact.mimeType};base64,${base64}`,
      truncated: buffer.length > maxArtifactBytes,
    };
  }

  const content = readFileSync(artifactPath, 'utf8');
  return {
    artifact,
    content: content.length > maxArtifactBytes ? content.slice(0, maxArtifactBytes) : content,
    encoding: 'utf8',
    truncated: content.length > maxArtifactBytes,
  };
}
