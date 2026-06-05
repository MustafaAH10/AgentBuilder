import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { nanoid } from 'nanoid';
import type { RunArtifact, RunEvent, RunRecord } from '../shared/orchestration';
import { getRun, saveRun } from './db';

export type ImageCanvasRequest = {
  prompt: string;
  title?: string;
};

export type ImageCanvasResult = {
  run: RunRecord;
  artifact: RunArtifact;
};

const maxPromptLength = 2_000;

export function createImageCanvas(runId: string, request: ImageCanvasRequest): ImageCanvasResult | undefined {
  const run = getRun(runId);
  if (!run) {
    return undefined;
  }
  const artifact = createImageCanvasArtifact(run, request);
  const nextRun = saveRun({
    ...run,
    artifacts: [...run.artifacts, artifact],
    events: [
      ...run.events,
      createImageEvent(run.id, 'Image canvas artifact created for the final output.', {
        artifactId: artifact.id,
      }),
    ],
  });
  return { run: nextRun, artifact };
}

export function createImageCanvasArtifact(run: RunRecord, request: ImageCanvasRequest): RunArtifact {
  const prompt = request.prompt.trim();
  if (!prompt) {
    throw new Error('Image prompt is required.');
  }
  if (prompt.length > maxPromptLength) {
    throw new Error(`Image prompt exceeds ${maxPromptLength} characters.`);
  }

  const createdAt = new Date().toISOString();
  const dir = join(process.cwd(), 'data', 'artifacts', run.id, 'images');
  mkdirSync(dir, { recursive: true });
  const title = request.title?.trim() || 'Generated image canvas';
  const fileName = `${safeFileName(title)}-${nanoid(6)}.svg`;
  const path = join(dir, fileName);
  const svg = renderPromptSvg(title, prompt, run.goal);
  writeFileSync(path, svg, 'utf8');
  return {
    id: `artifact-${nanoid(8)}`,
    runId: run.id,
    kind: 'file',
    name: title,
    path,
    mimeType: 'image/svg+xml',
    summary: prompt.slice(0, 240),
    createdAt,
    metadata: {
      surface: 'image',
      generator: 'agentbuilder-svg-canvas',
      prompt,
    },
  };
}

function renderPromptSvg(title: string, prompt: string, goal: string) {
  const escapedTitle = escapeXml(title);
  const promptLines = wrapText(prompt, 46).slice(0, 7);
  const goalLines = wrapText(goal, 58).slice(0, 3);
  const palette = paletteFor(prompt);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720" role="img" aria-label="${escapedTitle}">
  <rect width="1280" height="720" fill="${palette.background}"/>
  <rect x="56" y="56" width="1168" height="608" rx="18" fill="${palette.panel}" stroke="${palette.stroke}" stroke-width="2"/>
  <rect x="88" y="96" width="330" height="112" rx="14" fill="${palette.accent}"/>
  <text x="112" y="142" fill="#ffffff" font-family="Inter, Arial, sans-serif" font-size="30" font-weight="800">${escapedTitle}</text>
  <text x="112" y="178" fill="#eef7f3" font-family="Inter, Arial, sans-serif" font-size="16">AgentBuilder image canvas</text>
  <g transform="translate(470 96)">
    <rect width="690" height="236" rx="14" fill="#ffffff" stroke="${palette.stroke}" stroke-width="2"/>
    <text x="28" y="42" fill="#17201d" font-family="Inter, Arial, sans-serif" font-size="20" font-weight="800">Prompt</text>
    ${promptLines.map((line, index) => `<text x="28" y="${78 + index * 28}" fill="#40514c" font-family="Inter, Arial, sans-serif" font-size="20">${escapeXml(line)}</text>`).join('')}
  </g>
  <g transform="translate(88 250)">
    <rect width="1072" height="238" rx="14" fill="${palette.soft}" stroke="${palette.stroke}" stroke-width="2"/>
    <circle cx="96" cy="112" r="58" fill="${palette.accent}"/>
    <path d="M52 128 C140 22 240 206 332 92 C416 -10 520 160 612 92 C706 20 802 148 922 74" fill="none" stroke="${palette.line}" stroke-width="10" stroke-linecap="round"/>
    <path d="M54 174 C172 92 286 220 414 150 C526 88 646 208 774 134 C880 74 972 122 1050 92" fill="none" stroke="#ffffff" stroke-width="8" stroke-linecap="round" opacity="0.8"/>
  </g>
  <g transform="translate(88 530)">
    <text x="0" y="0" fill="#17201d" font-family="Inter, Arial, sans-serif" font-size="18" font-weight="800">Workflow goal</text>
    ${goalLines.map((line, index) => `<text x="0" y="${34 + index * 24}" fill="#52615d" font-family="Inter, Arial, sans-serif" font-size="18">${escapeXml(line)}</text>`).join('')}
  </g>
</svg>`;
}

function paletteFor(value: string) {
  const palettes = [
    { background: '#eef3f1', panel: '#fbfdfb', soft: '#e6f0ec', accent: '#1b5f58', stroke: '#c8d8d2', line: '#3867b7' },
    { background: '#f3f0ea', panel: '#fffdf8', soft: '#edf4fa', accent: '#294f7a', stroke: '#d5ded9', line: '#1b5f58' },
    { background: '#f1f4f7', panel: '#ffffff', soft: '#f1efe7', accent: '#72552d', stroke: '#d9ded9', line: '#386b63' },
  ];
  const index = Array.from(value).reduce((total, char) => total + char.charCodeAt(0), 0) % palettes.length;
  return palettes[index];
}

function wrapText(value: string, length: number) {
  const words = value.replace(/\s+/g, ' ').trim().split(' ');
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length > length && current) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
  }
  if (current) {
    lines.push(current);
  }
  return lines.length ? lines : [''];
}

function createImageEvent(runId: string, message: string, data?: Record<string, unknown>): RunEvent {
  return {
    id: `event-${nanoid(8)}`,
    runId,
    timestamp: new Date().toISOString(),
    level: 'success',
    kind: 'artifact',
    message,
    data,
  };
}

function safeFileName(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'image-canvas';
}

function escapeXml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}
