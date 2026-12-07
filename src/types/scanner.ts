export type IndexName = 'NIFTY' | 'BANKNIFTY' | 'SENSEX';
export type OptionType = 'CE' | 'PE';
export type TradingMode = 'PAPER' | 'LIVE';
export type CellStatus = 'EMPTY' | 'IN_BUFFER' | 'HELD';
export type DataSourceMode = 'auto' | 'public' | 'zebu';
export type ActiveDataSource = 'public_nse_bse' | 'zebu_mynt' | 'none';

export interface MarketSourceState {
  mode: DataSourceMode;
  active_source: ActiveDataSource;
  zebu_connected: boolean;
  public_feed_active: boolean;
  last_public_poll_at: string | null;
}

export interface BrokerStatus {
  broker: string;
  connected: boolean;
  ws_connected: boolean;
  user_id_masked: string | null;
  token_expires_at: string | null;
  message: string;
}

export interface TradingModeState {
  mode: TradingMode;
  kill_switch_active: boolean;
  live_allowed: boolean;
}

export interface ScannerConfig {
  targets: [number, number, number];
  buffer: number;
  hold_seconds: number;
  active_expiry_index: number;
}

export interface IndexTicker {
  index: IndexName;
  spot: number | null;
  prev_close: number | null;
  change: number | null;
  change_pct: number | null;
  sparkline: number[];
}

export interface ExpiryInfo {
  index: IndexName;
  expiries: string[];
}

export interface ScannerCell {
  index: IndexName;
  expiry_index: number;
  target_index: number;
  target_value: number;
  option_type: OptionType;
  status: CellStatus;
  strike: number | null;
  instrument_token: string | null;
  trading_symbol: string | null;
  expiry_date: string | null;
  ltp: number | null;
  bid?: number | null;
  ask?: number | null;
  open_interest?: number | null;
  volume?: number | null;
  iv?: number | null;
  hold_remaining_sec: number;
  lot_size: number | null;
}

export interface OpenPosition {
  id: number;
  mode: TradingMode;
  underlying: IndexName;
  instrument_token: string;
  trading_symbol: string;
  expiry_date: string;
  strike: number;
  option_type: OptionType;
  lots: number;
  lot_size: number;
  quantity: number;
  entry_price: number;
  ltp: number | null;
  target_pct: number;
  target_price: number;
  unrealized_pnl: number | null;
}

export interface ClosedPosition {
  id: number;
  mode: TradingMode;
  trading_symbol: string;
  underlying?: IndexName;
  strike?: number;
  option_type?: OptionType;
  exchange?: string;
  close_reason: string;
  realized_pnl: number;
  entry_price?: number | null;
  exit_price?: number | null;
  close_pct?: number | null;
  closed_at: string;
}

export interface PnlSummary {
  open_pnl: number;
  booked_pnl: number;
  open_count: number;
}

export interface OptionChainContract {
  index: IndexName;
  exchange: string;
  instrument_token: string;
  trading_symbol: string;
  expiry_date: string;
  strike: number;
  option_type: OptionType;
  lot_size: number;
  ltp: number | null;
  change: number | null;
  change_pct: number | null;
  open_interest: number | null;
  oi_change: number | null;
  volume: number | null;
  iv: number | null;
  delta: number | null;
  theta: number | null;
  bid: number | null;
  ask: number | null;
  pcr_oi: number | null;
}

export interface MarketSnapshot {
  server_time: string;
  broker: BrokerStatus;
  source?: MarketSourceState;
  trading: TradingModeState;
  config: ScannerConfig;
  tickers: IndexTicker[];
  expiries: ExpiryInfo[];
  scanner_cells: ScannerCell[];
  all_expiry_cells?: ScannerCell[];
  option_chain?: OptionChainContract[];
  open_positions: OpenPosition[];
  closed_positions: ClosedPosition[];
  pnl: PnlSummary;
}

export interface ChartPoint {
  ts: string;
  ltp: number;
  open?: number | null;
  high?: number | null;
  low?: number | null;
  close?: number | null;
  volume?: number | null;
}

export interface ChartSelection {
  instrument_token: string;
  label: string;
  position_id?: number;
}

export interface TicketDraft {
  index: IndexName;
  exchange: string;
  instrument_token: string;
  trading_symbol: string;
  expiry_date: string;
  strike: number;
  option_type: OptionType;
  ltp: number;
  lot_size: number;
  lots: number;
  target_pct: 5 | 25 | 40;
  side: 'BUY' | 'SELL';
  product: 'NRML' | 'MIS';
  order_type: 'MARKET' | 'LIMIT' | 'SL-LMT' | 'SL-MKT';
  limit_price: number;
  trigger_price: number;
}

export interface OrderBookEntry {
  norenordno: string;
  tsym: string;
  exch: string;
  trantype: string;
  prd: string;
  prctyp: string;
  qty: number;
  fillshares: number;
  prc: number;
  avgprc: number;
  status: string;
  rejreason: string | null;
  norentm: string;
}

export interface BrokerPositionEntry {
  id?: number;
  tsym: string;
  exch: string;
  prd: string;
  token: string;
  netqty: number;
  lot_size: number;
  netavgprc: number;
  lp: number;
  urmtom: number;
  rpnl: number;
  target_pct?: number | null;
  target_price?: number | null;
  target_order_id?: string | null;
}

export interface AccountLimits {
  mode: TradingMode;
  zebu_connected: boolean;
  cash: number;
  marginused: number;
  payin: number;
  payout: number;
  available_margin: number;
}

export interface OrderActionResponse {
  ok: boolean;
  mode: TradingMode;
  order_id: string | null;
  norenordno?: string | null;
  status: string;
  rejreason?: string | null;
  emsg?: string | null;
  avg_fill_price?: number | null;
  target_pct?: number | null;
  target_price?: number | null;
  target_order_id?: string | null;
}

export interface TradeCalendarDay {
  date: string;
  trade_count: number;
  wins: number;
  losses: number;
  net_pnl: number;
}

export interface TradeCalendarMonthResponse {
  year: number;
  month: number;
  total_trades: number;
  month_pnl: number;
  days: Record<string, TradeCalendarDay>;
}

export interface TradeHistoryItem {
  id: number;
  trade_date: string;
  mode: TradingMode;
  exchange: string;
  trading_symbol: string;
  underlying?: IndexName | null;
  strike?: number | null;
  option_type?: OptionType | null;
  quantity: number;
  entry_price?: number | null;
  exit_price?: number | null;
  close_pct?: number | null;
  realized_pnl: number;
  close_reason: string;
  closed_at: string;
}

export interface TradesByDateResponse {
  date: string;
  total_trades: number;
  wins: number;
  losses: number;
  net_pnl: number;
  trades: TradeHistoryItem[];
}
