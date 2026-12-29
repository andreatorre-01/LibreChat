import { useLayoutEffect, useMemo, useRef } from 'react';
import type {
  MCPServersListResponse,
  MCPServerStatus,
  MCPServersResponse,
} from 'librechat-data-provider';
import type { MCPServerInfo } from '~/common';
import { getMCPConnectKey } from './connection';

type Catalog = Map<string, { key: string; revision?: number; tools?: MCPServerInfo['tools'] }>;

/** A failed passive discovery also comes back as a successful empty catalog.
 * Allow manual choices from remembered rows while offline in this editor.
 * Automatic selection and server-side authorization still use live data. */
export default function useKnownTools(
  servers: Map<string, MCPServerInfo>,
  configs: MCPServersListResponse | undefined,
  status: Record<string, MCPServerStatus> | undefined,
  owner: string,
  data?: MCPServersResponse,
  revision?: number,
) {
  const previous = useRef<Catalog>(new Map());
  const rows = useMemo(() => {
    const next: Catalog = new Map();
    for (const [name, server] of servers) {
      const config = configs?.[name];
      const state = status?.[name];
      if (
        !config ||
        !server.isConfigured ||
        server.requestScoped ||
        config.consumeOnly ||
        data?.servers[name]?.authorizationState === 'reauth_required' ||
        state?.signInEnded ||
        state?.authorizationState === 'needs_authorization' ||
        state?.authorizationState === 'error' ||
        state?.configurationState === 'needs_configuration'
      ) {
        continue;
      }
      const key = JSON.stringify([config.updatedAt, getMCPConnectKey(config, owner)]);
      const last = previous.current.get(name);
      // The definitions and the tool catalog refetch independently. Do not copy
      // the previous definition's rows to the new one before the tools refresh.
      if (
        last &&
        (last.key !== key || !last.tools) &&
        revision != null &&
        last.revision === revision
      ) {
        next.set(name, { key, revision });
      } else if (server.tools.length) {
        next.set(name, { key, revision, tools: server.tools });
      } else if (!server.isConnected && last?.key === key && last.tools) {
        next.set(name, { key, revision, tools: last.tools });
      }
    }
    return next;
  }, [servers, configs, status, owner, data, revision]);
  useLayoutEffect(() => {
    previous.current = rows;
  }, [rows]);
  return (name: string) => {
    const row = rows.get(name);
    // A changed definition invalidates even the live query's previous response.
    return row ? (row.tools ?? null) : undefined;
  };
}
