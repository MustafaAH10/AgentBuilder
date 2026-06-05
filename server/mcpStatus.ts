import { execFileSync } from 'node:child_process';
import type { Workspace } from '../shared/orchestration';
import { getEnvValue } from './config';

export type McpConnectionStatus = {
  agentId: string;
  connectionId: string;
  status: 'disabled' | 'configured' | 'reachable' | 'unreachable' | 'missing-config';
  detail: string;
};

export function getMcpConnectionStatuses(workspace: Workspace): McpConnectionStatus[] {
  return workspace.nodes.flatMap((node) =>
    node.data.mcpConnections.map((connection): McpConnectionStatus => {
      if (!connection.enabled) {
        return {
          agentId: node.id,
          connectionId: connection.id,
          status: 'disabled',
          detail: 'Connection is disabled for this agent.',
        };
      }

      const missingEnvKeys = connection.requiredEnvKeys.filter((key) => !getEnvValue(key));
      if (missingEnvKeys.length) {
        return {
          agentId: node.id,
          connectionId: connection.id,
          status: 'missing-config',
          detail: `Missing required local setting${missingEnvKeys.length === 1 ? '' : 's'}: ${missingEnvKeys.join(', ')}.`,
        };
      }

      if (connection.kind === 'stdio') {
        return connection.command?.trim()
          ? {
              agentId: node.id,
              connectionId: connection.id,
              status: 'configured',
              detail: 'Local command is configured. AgentBuilder does not auto-launch MCP commands from status checks.',
            }
          : {
              agentId: node.id,
              connectionId: connection.id,
              status: 'missing-config',
              detail: 'Local command is missing.',
            };
      }

      if (!connection.url?.trim()) {
        return {
          agentId: node.id,
          connectionId: connection.id,
          status: 'missing-config',
          detail: 'Remote MCP URL is missing.',
        };
      }

      return isHttpReachable(connection.url)
        ? {
            agentId: node.id,
            connectionId: connection.id,
            status: 'reachable',
            detail: `Reachable at ${connection.url}.`,
          }
        : {
            agentId: node.id,
            connectionId: connection.id,
            status: 'unreachable',
            detail: `Not reachable at ${connection.url}.`,
          };
    }),
  );
}

function isHttpReachable(url: string) {
  try {
    execFileSync('curl', ['-fsS', '--max-time', '1', url], { stdio: 'ignore', timeout: 1500 });
    return true;
  } catch {
    return false;
  }
}
