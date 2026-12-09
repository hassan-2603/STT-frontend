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

export interface Auto390Config {
  enabled: boolean;
  execution_mode: TradingMode;
  base_lots: number;
  product: 'NRML' | 'MIS';
  freeze_qty_units: number;
  target_exit_cushion: number;
  averaging_buffer: number;
  max_total_lots: number;
}

export interface Auto390LegState {
  side: 'CE' | 'PE';
  status: string;
  averaging_stage: number;
  stop_loss_active: boolean;
  stop_loss_price: number;
  selected_expiry: string | null;
  trading_symbol: string | null;
  strike: number | null;
  lot_size: number;
  tick_size: number;
  current_premium: number | null;
  entry_price: number | null;
  base_lots: number;
  current_total_lots: number;
  current_total_qty: number;
  avg_price: number | null;
  theoretical_target: number | null;
  executable_target: number | null;
  unrealized_pnl: number;
  active_entry_group_id: string | null;
  active_target_group_id: string | null;
  reconciliation_note: string | null;
  locked_until_next_day: string | null;
}

export interface Auto390OrderItem {
  id: number;
  order_group_id: string;
  side: 'CE' | 'PE';
  purpose: string;
  mode: TradingMode;
  broker_order_id: string | null;
  trading_symbol: string;
  trantype: string;
  order_type: string;
  intended_qty: number;
  filled_qty: number;
  remaining_qty: number;
  limit_price: number;
  avg_fill_price: number | null;
  status: string;
  rejection_reason: string | null;
  submitted_at: string;
}

export interface Auto390HistoryItem {
  id: number;
  trade_date: string;
  mode: TradingMode;
  side: 'CE' | 'PE';
  trading_symbol: string;
  expiry_date: string;
  strike: number;
  base_lots: number;
  max_stage_reached: number;
  total_lots: number;
  total_qty_units: number;
  avg_entry_price: number;
  exit_price: number;
  realized_pnl: number;
  close_pct: number;
  exit_reason: string;
  closed_at: string;
}

export interface Auto390StateSnapshot {
  config: Auto390Config;
  broker_connected: boolean;
  broker_user_id_masked?: string | null;
  reconciled: boolean;
  last_tick_at: string | null;
  legs: {
    CE: Auto390LegState;
    PE: Auto390LegState;
  };
  orders: Auto390OrderItem[];
  history: Auto390HistoryItem[];
}

export interface N390800Config {
  enabled: boolean;
  execution_mode: TradingMode;
  kill_switch_active: boolean;
  base_quantity: number;
  verified_lot_size: number;
  stage_quantities: {
    initial: number;
    average_1: number;
    average_2: number;
    total: number;
  };
  product: 'NRML' | 'MIS';
  freeze_qty_units: number;
  max_capital_exposure: number;
  stale_quote_seconds: number;
}

export interface N390800LegState {
  side: 'CE' | 'PE';
  status: string;
  position_uid: string | null;
  selected_expiry: string | null;
  trading_symbol: string | null;
  strike: number | null;
  entry_price: number | null;
  current_premium: number | null;
  initial_filled_qty: number;
  first_avg_done: boolean;
  second_avg_done: boolean;
  total_filled_qty: number;
  weighted_avg_price: number | null;
  target_price: number;
  stop_loss_eligible: boolean;
  stop_loss_price: number;
  open_position_value: number;
  unrealized_pnl: number;
  realized_pnl_today: number;
  pending_order_group: string | null;
  reconciliation_note: string | null;
  locked_until_next_day: string | null;
}

export interface N390800Summary {
  total_capital_deployed: number;
  total_unrealized_pnl: number;
  total_realized_gross_pnl: number;
  total_estimated_charges: number;
  total_realized_net_pnl: number;
  today_trades: number;
  today_wins: number;
  today_losses: number;
}

export interface N390800OrderItem {
  id: number;
  internal_order_id: string;
  order_group_id: string;
  side: 'CE' | 'PE';
  purpose: string;
  mode: TradingMode;
  broker_order_id: string | null;
  trading_symbol: string;
  trantype: string;
  order_type: string;
  requested_qty: number;
  filled_qty: number;
  remaining_qty: number;
  requested_price: number;
  avg_fill_price: number | null;
  status: string;
  rejection_reason: string | null;
  submitted_at: string;
}

export interface N390800HistoryItem {
  id: number;
  trade_date: string;
  mode: TradingMode;
  side: 'CE' | 'PE';
  trading_symbol: string;
  expiry_date: string;
  strike: number;
  total_qty: number;
  weighted_avg_entry: number;
  exit_price: number;
  gross_pnl: number;
  estimated_charges: number;
  net_pnl: number;
  close_pct: number;
  exit_reason: string;
  closed_at: string;
}

export interface N390800EventItem {
  id: number;
  ts: string;
  side: string;
  instrument: string | null;
  premium: number | null;
  state: string;
  trigger_condition: string;
  action: string;
  requested_qty: number | null;
  actual_execution: string | null;
  broker_order_id: string | null;
  result: string;
  error_detail: string | null;
}

export interface N390800StateSnapshot {
  config: N390800Config;
  selected_expiry: string | null;
  broker_connected: boolean;
  broker_user_id_masked?: string | null;
  ws_connected: boolean;
  reconciled: boolean;
  last_broker_sync_at: string | null;
  summary: N390800Summary;
  legs: {
    CE: N390800LegState;
    PE: N390800LegState;
  };
  orders: N390800OrderItem[];
  history: N390800HistoryItem[];
  events: N390800EventItem[];
}
