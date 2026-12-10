import type {
  AccountLimits,
  Auto390StateSnapshot,
  N390800StateSnapshot,
  BrokerPositionEntry,
  BrokerStatus,
  ChartPoint,
  ClosedPosition,
  DataSourceMode,
  MarketSnapshot,
  MarketSourceState,
  OrderActionResponse,
  OrderBookEntry,
  ScannerConfig,
  TradeCalendarMonthResponse,
  TradesByDateResponse,
  TradingMode,
  TradingModeState,
} from '../types/scanner';

export interface ZebuLoginPayload {
  user_id?: string;
  password: string;
  factor2?: string;
  vendor_code?: string;
  api_secret?: string;
  sync_instruments?: boolean;
  start_stream?: boolean;
}

const configuredApiBase = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim();
const API_BASE = configuredApiBase ? configuredApiBase.replace(/\/+$/, '') : '';

function deriveWsUrl(apiBase: string): string {
  const configured = (import.meta.env.VITE_WS_URL as string | undefined)?.trim();
  if (configured) return configured;
  if (apiBase) {
    const wsBase = apiBase.replace(/^https:/i, 'wss:').replace(/^http:/i, 'ws:');
    return `${wsBase}/ws/stream`;
  }
  if (typeof window !== 'undefined') {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}/ws/stream`;
  }
  return 'ws://localhost:8000/ws/stream';
}

export const WS_URL = deriveWsUrl(API_BASE);

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers || {}) },
    ...init,
  });
  if (!res.ok) {
    let message = `HTTP ${res.status}`;
    try {
      const body = await res.json();
      if (body?.message) message = body.message;
      else if (typeof body?.detail === 'string') message = body.detail;
    } catch {
      // ignore non-JSON error body
    }
    throw new Error(message);
  }
  return (await res.json()) as T;
}

export function fetchMarketSnapshot(): Promise<MarketSnapshot> {
  return request<MarketSnapshot>('/api/v1/market/snapshot');
}

export function updateScannerConfig(
  payload: Partial<ScannerConfig>
): Promise<ScannerConfig> {
  return request<ScannerConfig>('/api/v1/scanner/config', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export async function fetchChartHistory(
  instrumentToken: string,
  interval: '1' | '3' | '5' | '15' = '5'
): Promise<ChartPoint[]> {
  const data = await request<{ points: ChartPoint[] }>(
    `/api/v1/market/chart/${encodeURIComponent(instrumentToken)}?interval=${interval}`
  );
  return data.points;
}

export function loginZebu(payload: ZebuLoginPayload): Promise<BrokerStatus> {
  return request<BrokerStatus>('/api/v1/auth/zebu/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function disconnectZebu(): Promise<BrokerStatus> {
  return request<BrokerStatus>('/api/v1/auth/zebu/disconnect', {
    method: 'POST',
  });
}

export function syncInstruments(force = false): Promise<{ synced: number }> {
  return request<{ synced: number }>(`/api/v1/instruments/sync?force=${force ? 'true' : 'false'}`, {
    method: 'POST',
  });
}

export function refreshMarketChain(
  forceSync = true
): Promise<{ synced_instruments: number; hydrated_quotes: number; session_valid: boolean }> {
  return request(`/api/v1/market/refresh-chain?force_sync=${forceSync ? 'true' : 'false'}`, {
    method: 'POST',
  });
}

export function fetchMarketSource(): Promise<MarketSourceState> {
  return request<MarketSourceState>('/api/v1/market/source');
}

export function setMarketSource(mode: DataSourceMode): Promise<MarketSourceState> {
  return request<MarketSourceState>('/api/v1/market/source', {
    method: 'POST',
    body: JSON.stringify({ mode }),
  });
}

export function setTradingMode(mode: TradingMode): Promise<TradingModeState> {
  return request<TradingModeState>('/api/v1/trading/mode', {
    method: 'POST',
    body: JSON.stringify({ mode }),
  });
}

export interface PlaceOrderPayload {
  underlying: 'NIFTY' | 'BANKNIFTY' | 'SENSEX';
  exchange: string;
  instrument_token: string;
  trading_symbol: string;
  expiry_date?: string;
  strike?: number;
  option_type?: 'CE' | 'PE';
  side: 'B' | 'S' | 'BUY' | 'SELL';
  product: 'M' | 'I' | 'NRML' | 'MIS';
  order_type: 'MKT' | 'LMT' | 'SL-LMT' | 'SL-MKT' | 'MARKET' | 'LIMIT';
  lots: number;
  lot_size?: number;
  price?: number;
  trigger_price?: number;
  retention?: 'DAY' | 'IOC';
  target_pct?: number;
}

export function placeOrder(payload: PlaceOrderPayload): Promise<OrderActionResponse> {
  return request<OrderActionResponse>('/api/v1/orders', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function modifyOrder(
  orderId: string,
  payload: {
    exchange: string;
    trading_symbol: string;
    qty: number;
    order_type: 'MKT' | 'LMT' | 'SL-LMT' | 'SL-MKT';
    price: number;
    trigger_price?: number;
    lot_size?: number;
  }
): Promise<OrderActionResponse> {
  return request<OrderActionResponse>(`/api/v1/orders/${encodeURIComponent(orderId)}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function cancelOrder(orderId: string): Promise<OrderActionResponse> {
  return request<OrderActionResponse>(`/api/v1/orders/${encodeURIComponent(orderId)}`, {
    method: 'DELETE',
  });
}

export function fetchOrders(): Promise<{ mode: TradingMode; orders: OrderBookEntry[] }> {
  return request<{ mode: TradingMode; orders: OrderBookEntry[] }>('/api/v1/orders');
}

export function fetchPositions(): Promise<{
  mode: TradingMode;
  positions: BrokerPositionEntry[];
  closed_positions?: ClosedPosition[];
  open_pnl: number;
  booked_pnl: number;
}> {
  return request('/api/v1/positions');
}

export function squareOffPosition(payload: {
  position_id?: number;
  exchange?: string;
  tsym?: string;
  prd?: string;
  netqty?: number;
  lot_size?: number;
}): Promise<OrderActionResponse> {
  return request<OrderActionResponse>('/api/v1/positions/square-off', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function squareOffAll(): Promise<{ ok: boolean; mode: TradingMode; closed_count: number }> {
  return request('/api/v1/positions/square-off-all', { method: 'POST' });
}

export function fetchAccountLimits(): Promise<AccountLimits> {
  return request<AccountLimits>('/api/v1/account/limits');
}

export function fetchTradeCalendarMonth(
  year: number,
  month: number
): Promise<TradeCalendarMonthResponse> {
  return request<TradeCalendarMonthResponse>(
    `/api/v1/trades/calendar?year=${year}&month=${month}`
  );
}

export function fetchTradesByDate(tradeDate: string): Promise<TradesByDateResponse> {
  return request<TradesByDateResponse>(
    `/api/v1/trades/by-date?trade_date=${encodeURIComponent(tradeDate)}`
  );
}

export function fetchAuto390State(): Promise<Auto390StateSnapshot> {
  return request<Auto390StateSnapshot>('/api/v1/auto-390/state');
}

export function updateAuto390Config(patch: {
  base_lots?: number;
  execution_mode?: TradingMode;
  product?: 'NRML' | 'MIS';
  freeze_qty_units?: number;
  target_exit_cushion?: number;
  averaging_buffer?: number;
}): Promise<Auto390StateSnapshot> {
  return request<Auto390StateSnapshot>('/api/v1/auto-390/config', {
    method: 'PUT',
    body: JSON.stringify(patch),
  });
}

export function startAuto390(): Promise<Auto390StateSnapshot> {
  return request<Auto390StateSnapshot>('/api/v1/auto-390/start', { method: 'POST' });
}

export function stopAuto390(): Promise<Auto390StateSnapshot> {
  return request<Auto390StateSnapshot>('/api/v1/auto-390/stop', { method: 'POST' });
}

export interface StrategyAccountConnectPayload {
  user_id: string;
  password: string;
  factor2?: string;
  totp_secret?: string;
  vendor_code: string;
  api_secret: string;
  imei?: string;
}

export function connectAuto390Account(
  payload: StrategyAccountConnectPayload
): Promise<{ account: Record<string, unknown>; state: Auto390StateSnapshot }> {
  return request('/api/v1/auto-390/connect-account', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function useMainAccountAuto390(): Promise<{
  account: Record<string, unknown>;
  state: Auto390StateSnapshot;
}> {
  return request('/api/v1/auto-390/use-main-account', { method: 'POST' });
}

export function disconnectAuto390Account(): Promise<{ state: Auto390StateSnapshot }> {
  return request('/api/v1/auto-390/disconnect-account', { method: 'POST' });
}

export function reconcileAuto390(): Promise<{
  reconciliation: Record<string, unknown>;
  state: Auto390StateSnapshot;
}> {
  return request('/api/v1/auto-390/reconcile', { method: 'POST' });
}

export function fetchN390800State(): Promise<N390800StateSnapshot> {
  return request<N390800StateSnapshot>('/api/v1/nifty-390-800/state');
}

export function updateN390800Config(patch: {
  base_quantity?: number;
  execution_mode?: TradingMode;
  product?: 'NRML' | 'MIS';
  freeze_qty_units?: number;
  max_capital_exposure?: number;
  stale_quote_seconds?: number;
}): Promise<N390800StateSnapshot> {
  return request<N390800StateSnapshot>('/api/v1/nifty-390-800/config', {
    method: 'PUT',
    body: JSON.stringify(patch),
  });
}

export function startN390800(): Promise<N390800StateSnapshot> {
  return request<N390800StateSnapshot>('/api/v1/nifty-390-800/start', { method: 'POST' });
}

export function stopN390800(): Promise<N390800StateSnapshot> {
  return request<N390800StateSnapshot>('/api/v1/nifty-390-800/stop', { method: 'POST' });
}

export function setN390800KillSwitch(active: boolean): Promise<{
  result: Record<string, unknown>;
  state: N390800StateSnapshot;
}> {
  return request('/api/v1/nifty-390-800/kill-switch', {
    method: 'POST',
    body: JSON.stringify({ active }),
  });
}

export function emergencyFlattenN390800(): Promise<{
  result: Record<string, unknown>;
  state: N390800StateSnapshot;
}> {
  return request('/api/v1/nifty-390-800/emergency-flatten', {
    method: 'POST',
    body: JSON.stringify({ confirm: true }),
  });
}

export function connectN390800Account(
  payload: StrategyAccountConnectPayload
): Promise<{ account: Record<string, unknown>; state: N390800StateSnapshot }> {
  return request('/api/v1/nifty-390-800/connect-account', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function useMainAccountN390800(): Promise<{
  account: Record<string, unknown>;
  state: N390800StateSnapshot;
}> {
  return request('/api/v1/nifty-390-800/use-main-account', { method: 'POST' });
}

export function disconnectN390800Account(): Promise<{ state: N390800StateSnapshot }> {
  return request('/api/v1/nifty-390-800/disconnect-account', { method: 'POST' });
}

export function reconcileN390800(): Promise<{
  reconciliation: Record<string, unknown>;
  state: N390800StateSnapshot;
}> {
  return request('/api/v1/nifty-390-800/reconcile', { method: 'POST' });
}
