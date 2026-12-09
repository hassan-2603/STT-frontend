import { useCallback, useEffect, useRef, useState } from 'react';

import { HeaderBar } from '../components/HeaderBar';
import { LiveOptionChain } from '../components/LiveOptionChain';
import { Nifty390AutoPanel } from '../components/Nifty390AutoPanel';
import { Nifty390800Dashboard } from '../components/Nifty390800Dashboard';
import { PremiumChart } from '../components/PremiumChart';
import { RulesBar } from '../components/RulesBar';
import { ScannerGrid } from '../components/ScannerGrid';
import { TradeCalendarModal } from '../components/TradeCalendarModal';
import { TradePanel } from '../components/TradePanel';
import { ZebuConnectModal } from '../components/ZebuConnectModal';
import { useScannerData } from '../hooks/useScannerData';
import {
  cancelOrder,
  fetchAccountLimits,
  fetchChartHistory,
  fetchOrders,
  fetchPositions,
  modifyOrder,
  placeOrder,
  setTradingMode,
  squareOffAll,
  squareOffPosition,
} from '../services/api';
import { formatInr, formatPrice, formatShortDate, round05 } from '../services/format';
import type {
  AccountLimits,
  BrokerPositionEntry,
  ChartPoint,
  ChartSelection,
  ClosedPosition,
  IndexName,
  OpenPosition,
  OrderBookEntry,
  ScannerCell,
  TicketDraft,
  TradingMode,
} from '../types/scanner';

const INDEX_LOT_SIZES: Record<IndexName, number> = {
  NIFTY: 65,
  BANKNIFTY: 30,
  SENSEX: 20,
};

interface DashboardPageProps {
  onLogout: () => void;
}

export function DashboardPage({ onLogout }: DashboardPageProps) {
  const { snapshot, wsConnected, backendError, clock, saveConfig, refresh } = useScannerData();
  const [chartSelection, setChartSelection] = useState<ChartSelection | null>(null);
  const [chartPoints, setChartPoints] = useState<ChartPoint[]>([]);
  const chartCacheRef = useRef<Record<string, ChartPoint[]>>({});
  const [ticket, setTicket] = useState<TicketDraft | null>(null);
  const [brokerModalOpen, setBrokerModalOpen] = useState(false);
  const [brokerModalSection, setBrokerModalSection] = useState<'feed' | 'zebu'>('feed');
  const [quickTradeOpen, setQuickTradeOpen] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [auto390Open, setAuto390Open] = useState(false);
  const [n390800Open, setN390800Open] = useState(false);

  const [orders, setOrders] = useState<OrderBookEntry[]>([]);
  const [livePositions, setLivePositions] = useState<BrokerPositionEntry[]>([]);
  const [liveClosedPositions, setLiveClosedPositions] = useState<ClosedPosition[]>([]);
  const [livePnl, setLivePnl] = useState<{ open_pnl: number; booked_pnl: number }>({
    open_pnl: 0,
    booked_pnl: 0,
  });
  const [limits, setLimits] = useState<AccountLimits | null>(null);
  const [tradeBusy, setTradeBusy] = useState(false);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const booksInFlightRef = useRef(false);

  const refreshTradingBooks = useCallback(async (force = false) => {
    if (booksInFlightRef.current && !force) return;
    booksInFlightRef.current = true;
    try {
      const [ordRes, posRes, limRes] = await Promise.allSettled([
        fetchOrders(),
        fetchPositions(),
        fetchAccountLimits(),
      ]);
      if (ordRes.status === 'fulfilled') {
        setOrders(ordRes.value.orders);
      }
      if (posRes.status === 'fulfilled') {
        setLivePositions(posRes.value.positions);
        setLiveClosedPositions(posRes.value.closed_positions ?? []);
        setLivePnl({
          open_pnl: posRes.value.open_pnl,
          booked_pnl: posRes.value.booked_pnl,
        });
      }
      if (limRes.status === 'fulfilled') {
        setLimits(limRes.value);
      }
    } finally {
      booksInFlightRef.current = false;
    }
  }, []);

  const syncAfterTradeAction = useCallback(async () => {
    await Promise.all([refresh(), refreshTradingBooks(true)]);
    window.setTimeout(() => {
      void refresh();
      void refreshTradingBooks(true);
    }, 650);
  }, [refresh, refreshTradingBooks]);

  useEffect(() => {
    void refreshTradingBooks(true);
    if (!snapshot.broker.connected) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void refreshTradingBooks();
      }
    }, 2000);
    return () => window.clearInterval(id);
  }, [refreshTradingBooks, snapshot.broker.connected, snapshot.trading.mode]);

  useEffect(() => {
    if (!chartSelection) {
      setChartPoints([]);
      return;
    }
    const token = chartSelection.instrument_token;
    const cached = chartCacheRef.current[token];
    setChartPoints(cached ?? []);

    let cancelled = false;
    let inFlight = false;
    const loadChart = () => {
      if (inFlight) return;
      inFlight = true;
      void fetchChartHistory(token, '5')
        .then((pts) => {
          if (!cancelled) {
            if (pts.length > 0) {
              chartCacheRef.current[token] = pts;
            }
            setChartPoints(pts);
          }
        })
        .catch(() => {
          if (!cancelled && !chartCacheRef.current[token]) {
            setChartPoints([]);
          }
        })
        .finally(() => {
          inFlight = false;
        });
    };
    loadChart();
    const id = window.setInterval(loadChart, 5000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [chartSelection]);

  const activePosition =
    chartSelection?.position_id !== undefined
      ? snapshot.open_positions.find((p) => p.id === chartSelection.position_id) ?? null
      : null;

  const handleSelectCellForChart = (cell: ScannerCell) => {
    if (!cell.instrument_token || cell.strike === null || !cell.expiry_date) return;
    setChartSelection({
      instrument_token: cell.instrument_token,
      label: `${cell.index} ${cell.strike} ${cell.option_type} · ${formatShortDate(cell.expiry_date)}`,
    });
  };

  const handleToggleCellCheckbox = (cell: ScannerCell, checked: boolean) => {
    if (!cell.instrument_token || cell.strike === null || !cell.expiry_date || cell.ltp === null) {
      return;
    }
    if (checked) {
      const exch = cell.instrument_token.includes('|')
        ? cell.instrument_token.split('|')[0]
        : cell.index === 'SENSEX'
          ? 'BFO'
          : 'NFO';
      const rounded = round05(cell.ltp);
      setTicket({
        index: cell.index,
        exchange: exch,
        instrument_token: cell.instrument_token,
        trading_symbol: cell.trading_symbol ?? `${cell.index} ${cell.strike} ${cell.option_type}`,
        expiry_date: cell.expiry_date,
        strike: cell.strike,
        option_type: cell.option_type,
        ltp: cell.ltp,
        lot_size: INDEX_LOT_SIZES[cell.index],
        lots: 1,
        target_pct: 5,
        side: 'BUY',
        product: 'NRML',
        order_type: 'MARKET',
        limit_price: rounded,
        trigger_price: rounded,
      });
    } else if (ticket?.instrument_token === cell.instrument_token) {
      setTicket(null);
    }
  };

  const handleSwitchTradingMode = async (mode: TradingMode) => {
    if (mode === 'LIVE') {
      const confirmed = window.confirm(
        'Enable LIVE Zebu MYNT trading? Orders placed in the Trade Panel will be sent as real exchange orders.'
      );
      if (!confirmed) return;
    }
    setTradeBusy(true);
    try {
      const res = await setTradingMode(mode);
      setToast({
        kind: 'ok',
        text:
          res.mode === 'LIVE'
            ? 'LIVE Zebu MYNT trading enabled.'
            : 'Switched to Paper trading mode.',
      });
      await Promise.all([refresh(), refreshTradingBooks()]);
    } catch (err) {
      setToast({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Failed to switch trading mode',
      });
    } finally {
      setTradeBusy(false);
    }
  };

  const handleSubmitTicket = async () => {
    if (!ticket) return;
    setTradeBusy(true);
    try {
      const res = await placeOrder({
        underlying: ticket.index,
        exchange: ticket.exchange,
        instrument_token: ticket.instrument_token,
        trading_symbol: ticket.trading_symbol,
        expiry_date: ticket.expiry_date,
        strike: ticket.strike,
        option_type: ticket.option_type,
        side: ticket.side,
        product: ticket.product,
        order_type: ticket.order_type,
        lots: ticket.lots,
        lot_size: ticket.lot_size,
        price: ticket.order_type === 'LIMIT' || ticket.order_type === 'SL-LMT' ? ticket.limit_price : 0,
        trigger_price:
          ticket.order_type === 'SL-LMT' || ticket.order_type === 'SL-MKT'
            ? ticket.trigger_price
            : undefined,
        target_pct: ticket.target_pct,
      });
      if (res.ok) {
        const targetNote =
          res.target_pct && res.target_price
            ? ` · Auto-exit +${res.target_pct}% @ ₹${res.target_price.toFixed(2)}`
            : '';
        setToast({
          kind: 'ok',
          text: `${res.mode} order ${res.status}: #${res.norenordno || res.order_id}${targetNote}`,
        });
        setTicket(null);
      } else {
        setToast({
          kind: 'err',
          text: `Order rejected (${res.norenordno || 'N/A'}): ${res.rejreason || res.emsg || res.status}`,
        });
      }
      await syncAfterTradeAction();
    } catch (err) {
      setToast({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Order placement failed',
      });
      await syncAfterTradeAction();
    } finally {
      setTradeBusy(false);
    }
  };

  const handleModifyOrder = async (ord: OrderBookEntry, newPrice: number) => {
    setTradeBusy(true);
    try {
      const res = await modifyOrder(ord.norenordno, {
        exchange: ord.exch,
        trading_symbol: ord.tsym,
        qty: ord.qty,
        order_type: (ord.prctyp as 'MKT' | 'LMT' | 'SL-LMT' | 'SL-MKT') || 'LMT',
        price: newPrice,
      });
      setToast({
        kind: res.ok ? 'ok' : 'err',
        text: res.ok
          ? `Modified #${ord.norenordno} to ₹${newPrice.toFixed(2)}`
          : `Modify failed: ${res.rejreason || res.emsg || res.status}`,
      });
      await refreshTradingBooks();
    } catch (err) {
      setToast({ kind: 'err', text: err instanceof Error ? err.message : 'Modify failed' });
    } finally {
      setTradeBusy(false);
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    setTradeBusy(true);
    try {
      const res = await cancelOrder(orderId);
      setToast({
        kind: res.ok ? 'ok' : 'err',
        text: res.ok
          ? `Cancelled #${orderId}`
          : `Cancel failed: ${res.rejreason || res.emsg || res.status}`,
      });
      await refreshTradingBooks();
    } catch (err) {
      setToast({ kind: 'err', text: err instanceof Error ? err.message : 'Cancel failed' });
    } finally {
      setTradeBusy(false);
    }
  };

  const handleExitPaperPosition = async (positionId: number) => {
    setTradeBusy(true);
    try {
      const res = await squareOffPosition({ position_id: positionId });
      setToast({
        kind: res.ok ? 'ok' : 'err',
        text: res.ok ? `Position closed (${res.order_id})` : res.rejreason || 'Exit failed',
      });
      await syncAfterTradeAction();
    } catch (err) {
      setToast({ kind: 'err', text: err instanceof Error ? err.message : 'Exit failed' });
    } finally {
      setTradeBusy(false);
    }
  };

  const handleExitLivePosition = async (pos: BrokerPositionEntry) => {
    setTradeBusy(true);
    try {
      const res = await squareOffPosition({
        exchange: pos.exch,
        tsym: pos.tsym,
        prd: pos.prd,
        netqty: pos.netqty,
        lot_size: pos.lot_size,
      });
      setToast({
        kind: res.ok ? 'ok' : 'err',
        text: res.ok
          ? `Square-off sent for ${pos.tsym}: #${res.order_id}`
          : `Square-off rejected: ${res.rejreason || res.emsg || res.status}`,
      });
      await syncAfterTradeAction();
    } catch (err) {
      setToast({ kind: 'err', text: err instanceof Error ? err.message : 'Square-off failed' });
    } finally {
      setTradeBusy(false);
    }
  };

  const handleSquareOffAll = async () => {
    setTradeBusy(true);
    try {
      const res = await squareOffAll();
      setToast({
        kind: res.ok ? 'ok' : 'err',
        text: `Squared off ${res.closed_count} position(s) in ${res.mode} mode.`,
      });
      await syncAfterTradeAction();
    } catch (err) {
      setToast({ kind: 'err', text: err instanceof Error ? err.message : 'Square-off all failed' });
    } finally {
      setTradeBusy(false);
    }
  };

  const handleSelectPosition = (pos: OpenPosition) => {
    setChartSelection({
      instrument_token: pos.instrument_token,
      label: `${pos.underlying} ${pos.strike} ${pos.option_type} · ${formatShortDate(pos.expiry_date)}`,
      position_id: pos.id,
    });
  };

  const multiExpiryCells =
    snapshot.all_expiry_cells && snapshot.all_expiry_cells.length > 0
      ? snapshot.all_expiry_cells
      : snapshot.scanner_cells;

  return (
    <>
      <HeaderBar
        broker={snapshot.broker}
        source={snapshot.source}
        trading={snapshot.trading}
        wsConnected={wsConnected}
        clock={clock}
        backendError={backendError}
        onOpenFeedModal={() => {
          setBrokerModalSection('feed');
          setBrokerModalOpen(true);
        }}
        onOpenZebuModal={() => {
          setBrokerModalSection('zebu');
          setBrokerModalOpen(true);
        }}
        onLogout={onLogout}
      />

      <ZebuConnectModal
        open={brokerModalOpen}
        initialSection={brokerModalSection}
        broker={snapshot.broker}
        source={snapshot.source}
        trading={snapshot.trading}
        onSwitchTradingMode={handleSwitchTradingMode}
        onClose={() => setBrokerModalOpen(false)}
        onStatusChanged={() => {
          void refresh();
          void refreshTradingBooks();
        }}
      />

      <TradeCalendarModal open={calendarOpen} onClose={() => setCalendarOpen(false)} />

      <main className="band" style={{ paddingTop: 18 }}>
        <div className="wrap">
          <RulesBar
            config={snapshot.config}
            onChangeConfig={saveConfig}
            showQuickTrade={quickTradeOpen}
            openCount={
              snapshot.trading.mode === 'LIVE'
                ? livePositions.filter((p) => p.netqty !== 0).length
                : snapshot.open_positions.length
            }
            onToggleQuickTrade={() => setQuickTradeOpen((v) => !v)}
            onOpenCalendar={() => setCalendarOpen(true)}
            showAuto390={auto390Open}
            onToggleAuto390={() => setAuto390Open((v) => !v)}
            showN390800={n390800Open}
            onToggleN390800={() => setN390800Open((v) => !v)}
          />

          <Nifty390800Dashboard open={n390800Open} onClose={() => setN390800Open(false)} />

          <Nifty390AutoPanel open={auto390Open} onClose={() => setAuto390Open(false)} />

          {quickTradeOpen ? (() => {
            const isLiveMode = snapshot.trading.mode === 'LIVE';
            const activeLiveOpen = livePositions.filter((p) => p.netqty !== 0);
            const activeClosed = isLiveMode ? liveClosedPositions : snapshot.closed_positions;
            const activePnl = isLiveMode
              ? {
                  open_pnl: livePnl.open_pnl,
                  booked_pnl: livePnl.booked_pnl,
                  open_count: activeLiveOpen.length,
                }
              : snapshot.pnl;

            return (
              <section className="card trade" style={{ marginBottom: 14 }}>
                <div className="row" style={{ justifyContent: 'space-between' }}>
                  <h3 style={{ margin: 0 }}>Live trade panel</h3>
                  <div className="row" style={{ gap: 8 }}>
                    {activePnl.open_count > 0 ? (
                      <button
                        type="button"
                        className="x"
                        disabled={tradeBusy}
                        onClick={() => void handleSquareOffAll()}
                      >
                        Square-Off All
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="ghost"
                      style={{ minHeight: 32, padding: '5px 12px', fontSize: 13 }}
                      onClick={() => setQuickTradeOpen(false)}
                    >
                      Hide
                    </button>
                  </div>
                </div>

                <div className="sum">
                  <div>
                    <span>Open P&amp;L</span>
                    <b className={`num ${activePnl.open_pnl >= 0 ? 'up' : 'dn'}`}>
                      {formatInr(activePnl.open_pnl)}
                    </b>
                  </div>
                  <div>
                    <span>Booked P&amp;L</span>
                    <b className={`num ${activePnl.booked_pnl >= 0 ? 'up' : 'dn'}`}>
                      {formatInr(activePnl.booked_pnl)}
                    </b>
                  </div>
                  <div>
                    <span>Open trades</span>
                    <b className="num">{activePnl.open_count}</b>
                  </div>
                </div>

                <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))' }}>
                  <div>
                    <h4>Open positions</h4>
                    {isLiveMode ? (
                      <div style={{ display: 'grid', gap: 8 }}>
                        {activeLiveOpen.length === 0 ? (
                          <p className="empty-msg">No open live Zebu positions.</p>
                        ) : (
                          activeLiveOpen.map((pos) => (
                            <div key={`${pos.exch}-${pos.tsym}-${pos.prd}`} className="pos">
                              <div className="pt">
                                <b>{pos.tsym}</b>
                                <span className="badge">
                                  {pos.exch} · {pos.prd}
                                </span>
                                <button
                                  type="button"
                                  className="x"
                                  disabled={tradeBusy}
                                  onClick={() => void handleExitLivePosition(pos)}
                                >
                                  Exit
                                </button>
                              </div>
                              <div className="pg">
                                <span>
                                  Qty<b>{pos.netqty}</b>
                                </span>
                                <span>
                                  Avg<b>{formatPrice(pos.netavgprc)}</b>
                                </span>
                                <span>
                                  LTP<b>{formatPrice(pos.lp)}</b>
                                </span>
                                <span>
                                  MTM
                                  <b className={pos.urmtom >= 0 ? 'up' : 'dn'}>
                                    {formatInr(pos.urmtom)}
                                  </b>
                                </span>
                              </div>
                              {pos.target_pct && pos.target_price ? (
                                <div className="note num">
                                  Auto-exit target <b>+{pos.target_pct}%</b> · ₹
                                  {formatPrice(pos.target_price)}
                                  {pos.target_order_id ? ` · #${pos.target_order_id}` : ''}
                                </div>
                              ) : null}
                            </div>
                          ))
                        )}
                      </div>
                    ) : (
                      <div style={{ display: 'grid', gap: 8 }}>
                        {snapshot.open_positions.length === 0 ? (
                          <p className="empty-msg">No open trades.</p>
                        ) : (
                          snapshot.open_positions.map((pos) => {
                            const ltp = pos.ltp ?? pos.entry_price;
                            const pl = pos.unrealized_pnl ?? (ltp - pos.entry_price) * pos.quantity;
                            return (
                              <div key={pos.id} className="pos">
                                <div className="pt">
                                  <b>
                                    {pos.underlying} {pos.strike} {pos.option_type}
                                  </b>
                                  <button
                                    type="button"
                                    className="x"
                                    disabled={tradeBusy}
                                    onClick={() => void handleExitPaperPosition(pos.id)}
                                  >
                                    Exit
                                  </button>
                                </div>
                                <div className="pg">
                                  <span>
                                    Qty<b>{pos.quantity}</b>
                                  </span>
                                  <span>
                                    Buy<b>{formatPrice(pos.entry_price)}</b>
                                  </span>
                                  <span>
                                    LTP<b>{formatPrice(ltp)}</b>
                                  </span>
                                  <span>
                                    P&amp;L
                                    <b className={pl >= 0 ? 'up' : 'dn'}>{formatInr(pl)}</b>
                                  </span>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>

                  <div>
                    <h4>Closed today{activeClosed.length > 0 ? ` (${activeClosed.length})` : ''}</h4>
                    <div className="scroll">
                      <table>
                        <tbody>
                          {activeClosed.length === 0 ? (
                            <tr>
                              <td className="note">Nothing closed yet.</td>
                            </tr>
                          ) : (
                            <>
                              <tr>
                                <th>Option</th>
                                <th>Closed %</th>
                                <th>Reason</th>
                                <th>P&amp;L</th>
                              </tr>
                              {activeClosed.map((c) => {
                                const pct = c.close_pct;
                                const label =
                                  c.underlying && c.strike !== undefined && c.option_type
                                    ? `${c.underlying} ${c.strike} ${c.option_type}`
                                    : c.trading_symbol;
                                return (
                                  <tr key={`q-${c.mode}-${c.id}-${c.trading_symbol}`}>
                                    <td>
                                      <b>{label}</b>
                                    </td>
                                    <td
                                      className={`num ${
                                        pct !== null && pct !== undefined
                                          ? pct >= 0
                                            ? 'up'
                                            : 'dn'
                                          : ''
                                      }`}
                                    >
                                      {pct !== null && pct !== undefined
                                        ? `${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%`
                                        : '—'}
                                    </td>
                                    <td>{c.close_reason}</td>
                                    <td className={`num ${c.realized_pnl >= 0 ? 'up' : 'dn'}`}>
                                      {formatInr(c.realized_pnl)}
                                    </td>
                                  </tr>
                                );
                              })}
                            </>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              </section>
            );
          })() : null}

          <ScannerGrid
            config={snapshot.config}
            tickers={snapshot.tickers}
            expiries={snapshot.expiries}
            cells={multiExpiryCells}
            openPositions={snapshot.open_positions}
            ticket={ticket}
            chartSelection={chartSelection}
            onSelectCellForChart={handleSelectCellForChart}
            onToggleCellCheckbox={handleToggleCellCheckbox}
          />

          <div className="lower">
            <PremiumChart
              selection={chartSelection}
              points={chartPoints}
              activePosition={activePosition}
              expiries={snapshot.expiries}
            />

            <TradePanel
              trading={snapshot.trading}
              zebuConnected={snapshot.broker.connected}
              limits={limits}
              orders={orders}
              livePositions={livePositions}
              pnl={
                snapshot.trading.mode === 'LIVE'
                  ? {
                      open_pnl: livePnl.open_pnl,
                      booked_pnl: livePnl.booked_pnl,
                      open_count: livePositions.filter((p) => p.netqty !== 0).length,
                    }
                  : snapshot.pnl
              }
              ticket={ticket}
              openPositions={snapshot.open_positions}
              closedPositions={
                snapshot.trading.mode === 'LIVE' ? liveClosedPositions : snapshot.closed_positions
              }
              chartSelection={chartSelection}
              toast={toast}
              busy={tradeBusy}
              onDismissToast={() => setToast(null)}
              onSwitchTradingMode={(m) => void handleSwitchTradingMode(m)}
              onUpdateTicket={(patch) =>
                setTicket((prev) => (prev ? { ...prev, ...patch } : null))
              }
              onCancelTicket={() => setTicket(null)}
              onSubmitTicket={() => void handleSubmitTicket()}
              onModifyOrder={(ord, px) => void handleModifyOrder(ord, px)}
              onCancelOrder={(id) => void handleCancelOrder(id)}
              onSelectPosition={handleSelectPosition}
              onUpdatePositionTarget={() => {
                // Target updated on next refresh
              }}
              onExitPosition={(id) => void handleExitPaperPosition(id)}
              onExitLivePosition={(pos) => void handleExitLivePosition(pos)}
              onSquareOffAll={() => void handleSquareOffAll()}
            />
          </div>

          <LiveOptionChain
            activeCells={multiExpiryCells}
            optionChain={snapshot.option_chain ?? []}
            chartSelection={chartSelection}
            onSelectScannerOption={handleSelectCellForChart}
          />
        </div>
      </main>
    </>
  );
}
