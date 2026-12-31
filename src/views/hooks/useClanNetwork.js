import { useMemo } from 'react';
import { getCachedClanSecret } from '../../services/clanSecret';

export function useClanNetwork(rawWs, isDevAdminActive, activeDevGuildIdRef, guildIdRef) {
  // Transparent WebSocket wrapper that ensures all proxy calls carry the active Discord guild ID
  const ws = useMemo(() => {
    if (!rawWs) return null;
    return new Proxy(rawWs, {
      get(target, prop) {
        if (prop === 'send') {
          return (dataStr) => {
            if (!target || target.readyState !== WebSocket.OPEN) {
              if (import.meta.env.DEV) {
                console.warn('[useClanNetwork] Skipped ws.send: socket not OPEN (readyState:', target?.readyState, ')');
              }
              return false;
            }
            try {
              const parsed = typeof dataStr === 'string' ? JSON.parse(dataStr) : dataStr;
              if (parsed && typeof parsed === 'object' && parsed.type === 'clan') {
                const storedSecret = getCachedClanSecret();
                if (storedSecret && !parsed.clan_secret) {
                  parsed.clan_secret = storedSecret;
                }
                if (parsed.action === 'proxy') {
                  const activeGid = parsed.targetGuildId || (isDevAdminActive ? activeDevGuildIdRef.current : undefined) || guildIdRef.current;
                  if (activeGid && !parsed.targetGuildId) {
                    parsed.targetGuildId = activeGid;
                  }
                }
              }
              if (target.readyState !== WebSocket.OPEN) return false;
              target.send(typeof parsed === 'string' ? parsed : JSON.stringify(parsed));
              return true;
            } catch {
              if (target.readyState === WebSocket.OPEN) {
                try {
                  target.send(dataStr);
                  return true;
                } catch {}
              }
              return false;
            }
          };
        }
        const val = target[prop];
        if (typeof val === 'function') {
          return val.bind(target);
        }
        return val;
      }
    });
  }, [rawWs, isDevAdminActive, activeDevGuildIdRef, guildIdRef]);

  return ws;
}
