import { useCallback, useEffect, useRef, useState } from 'react';

import { fetchMarketSnapshot, updateScannerConfig, WS_URL } from '../services/api';
import type { MarketSnapshot, MarketSourceState, ScannerConfig } from '../types/scanner';

const DEFAULT_SNAPSHOT: MarketSnapshot = {
  server_time: new Date().toISOString(),
  broker: {
    broker: 'zebu_mynt',
    connected: false,
    ws_connected: false,
    user_id_masked: null,
    token_expires_at: null,
    message: 'Connecting to backend...',
  },
  trading: {
    mode: 'PAPER',
    kill_switch_active: false,
    live_allowed: false,
  },
  config: {
    targets: [390, 190, 90],
    buffer: 5,
    hold_seconds: 60,
    active_expiry_index: 0,
  },
  tickers: [
    { index: 'NIFTY', spot: null, prev_close: null, change: null, change_pct: null, sparkline: [] },
    { index: 'BANKNIFTY', spot: null, prev_close: null, change: null, change_pct: null, sparkline: [] },
    { index: 'SENSEX', spot: null, prev_close: null, change: null, change_pct: null, sparkline: [] },
  ],
  expiries: [
    { index: 'NIFTY', expiries: [] },
    { index: 'BANKNIFTY', expiries: [] },
    { index: 'SENSEX', expiries: [] },
  ],
  scanner_cells: [],
  all_expiry_cells: [],
  option_chain: [],
  open_positions: [],
  closed_positions: [],
  pnl: { open_pnl: 0, booked_pnl: 0, open_count: 0 },
};

export function useScannerData() {
  const [snapshot, setSnapshot] = useState<MarketSnapshot>(DEFAULT_SNAPSHOT);
  const [wsConnected, setWsConnected] = useState(false);
  const [backendError, setBackendError] = useState<string | null>(null);
  const [clock, setClock] = useState<Date>(() => new Date());
  const retryTimer = useRef<number | null>(null);
  const inFlightRef = useRef(false);
  const failCountRef = useRef(0);

  const loadSnapshot = useCallback(async () => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    try {
      const data = await fetchMarketSnapshot();
      failCountRef.current = 0;
      setSnapshot(data);
      setBackendError(null);
    } catch (err) {
      failCountRef.current += 1;
      if (failCountRef.current >= 3) {
        setBackendError(err instanceof Error ? err.message : 'Backend unavailable');
      }
    } finally {
      inFlightRef.current = false;
    }
  }, []);

  useEffect(() => {
    void loadSnapshot();
    const pollId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadSnapshot();
      }
    }, 3000);
    return () => window.clearInterval(pollId);
  }, [loadSnapshot]);

  useEffect(() => {
    const id = window.setInterval(() => setClock(new Date()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    let cancelled = false;
    let ws: WebSocket | null = null;
    let refreshQueued = false;

    const scheduleSnapshotRefresh = () => {
      if (cancelled || refreshQueued) return;
      refreshQueued = true;
      window.setTimeout(() => {
        refreshQueued = false;
        if (!cancelled) void loadSnapshot();
      }, 1000);
    };

    const connect = () => {
      if (cancelled) return;
      const socket = new WebSocket(WS_URL);
      ws = socket;

      socket.onopen = () => {
        if (cancelled) {
          socket.close();
          return;
        }
        setWsConnected(true);
      };

      socket.onmessage = (event) => {
        if (cancelled) return;
        try {
          const msg = JSON.parse(event.data as string) as { type: string; data: unknown };
          if (msg.type === 'config_update') {
            setSnapshot((prev) => ({ ...prev, config: msg.data as ScannerConfig }));
          } else if (msg.type === 'market_source') {
            setSnapshot((prev) => ({ ...prev, source: msg.data as MarketSourceState }));
          } else if (msg.type === 'option_ltp') {
            const payload = msg.data as {
              quotes?: Array<{
                key?: string;
                ltp?: number | null;
                change?: number | null;
                change_pct?: number | null;
                open_interest?: number | null;
                volume?: number | null;
                bid?: number | null;
                ask?: number | null;
                iv?: number | null;
                delta?: number | null;
              }>;
            };
            if (Array.isArray(payload?.quotes) && payload.quotes.length > 0) {
              const byKey = new Map(
                payload.quotes
                  .filter((q) => q.key && q.ltp !== undefined && q.ltp !== null)
                  .map((q) => [q.key as string, q])
              );
              if (byKey.size > 0) {
                setSnapshot((prev) => ({
                  ...prev,
                  scanner_cells: prev.scanner_cells.map((cell) => {
                    if (!cell.instrument_token) return cell;
                    const q = byKey.get(cell.instrument_token);
                    return q ? { ...cell, ltp: q.ltp ?? cell.ltp } : cell;
                  }),
                  all_expiry_cells: (prev.all_expiry_cells ?? []).map((cell) => {
                    if (!cell.instrument_token) return cell;
                    const q = byKey.get(cell.instrument_token);
                    return q ? { ...cell, ltp: q.ltp ?? cell.ltp } : cell;
                  }),
                  option_chain: (prev.option_chain ?? []).map((row) => {
                    const q = byKey.get(row.instrument_token);
                    if (!q) return row;
                    return {
                      ...row,
                      ltp: q.ltp ?? row.ltp,
                      change: q.change ?? row.change,
                      change_pct: q.change_pct ?? row.change_pct,
                      open_interest: q.open_interest ?? row.open_interest,
                      volume: q.volume ?? row.volume,
                      bid: q.bid ?? row.bid,
                      ask: q.ask ?? row.ask,
                      iv: q.iv ?? row.iv,
                      delta: q.delta ?? row.delta,
                    };
                  }),
                }));
              }
            }
            scheduleSnapshotRefresh();
          } else if (msg.type === 'market_snapshot') {
            setSnapshot(msg.data as MarketSnapshot);
          }
        } catch {
          // ignore malformed messages
        }
      };

      socket.onclose = () => {
        if (cancelled) return;
        setWsConnected(false);
        retryTimer.current = window.setTimeout(connect, 3000);
      };

      socket.onerror = () => {
        if (cancelled) return;
        if (socket.readyState === WebSocket.OPEN) {
          socket.close();
        }
      };
    };

    connect();

    return () => {
      cancelled = true;
      if (retryTimer.current !== null) {
        window.clearTimeout(retryTimer.current);
        retryTimer.current = null;
      }
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.close();
      }
    };
  }, [loadSnapshot]);

  const saveConfig = useCallback(async (patch: Partial<ScannerConfig>) => {
    try {
      const updated = await updateScannerConfig(patch);
      setSnapshot((prev) => ({ ...prev, config: updated }));
      setBackendError(null);
      void loadSnapshot();
    } catch (err) {
      setBackendError(err instanceof Error ? err.message : 'Failed to update config');
    }
  }, [loadSnapshot]);

  return {
    snapshot,
    wsConnected,
    backendError,
    clock,
    saveConfig,
    refresh: loadSnapshot,
  };
}
