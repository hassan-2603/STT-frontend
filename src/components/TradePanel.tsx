import { useState } from 'react';

import {
  daysLeftText,
  formatInr,
  formatPrice,
  formatShortDate,
  round05,
} from '../services/format';
import type {
  AccountLimits,
  BrokerPositionEntry,
  ChartSelection,
  ClosedPosition,
  OpenPosition,
  OrderBookEntry,
  PnlSummary,
  TicketDraft,
  TradingMode,
  TradingModeState,
} from '../types/scanner';

const TARGET_CHIPS: readonly (5 | 25 | 40)[] = [5, 25, 40];

interface TradePanelProps {
  trading: TradingModeState;
  zebuConnected: boolean;
  limits: AccountLimits | null;
  orders: OrderBookEntry[];
  livePositions: BrokerPositionEntry[];
  pnl: PnlSummary;
  ticket: TicketDraft | null;
  openPositions: OpenPosition[];
  closedPositions: ClosedPosition[];
  chartSelection: ChartSelection | null;
  toast: { kind: 'ok' | 'err'; text: string } | null;
  busy: boolean;
  onDismissToast: () => void;
  onSwitchTradingMode: (mode: TradingMode) => void;
  onUpdateTicket: (patch: Partial<TicketDraft>) => void;
  onCancelTicket: () => void;
  onSubmitTicket: () => void;
  onModifyOrder: (order: OrderBookEntry, newPrice: number) => void;
  onCancelOrder: (orderId: string) => void;
  onSelectPosition: (pos: OpenPosition) => void;
  onUpdatePositionTarget: (positionId: number, targetPct: 5 | 25 | 40) => void;
  onExitPosition: (positionId: number) => void;
  onExitLivePosition: (pos: BrokerPositionEntry) => void;
  onSquareOffAll: () => void;
}

export function TradePanel({
  trading,
  limits,
  orders,
  livePositions,
  pnl,
  ticket,
  openPositions,
  closedPositions,
  chartSelection,
  toast,
  busy,
  onDismissToast,
  onUpdateTicket,
  onCancelTicket,
  onSubmitTicket,
  onModifyOrder,
  onCancelOrder,
  onSelectPosition,
  onUpdatePositionTarget,
  onExitPosition,
  onExitLivePosition,
  onSquareOffAll,
}: TradePanelProps) {
  const [editingOrderId, setEditingOrderId] = useState<string | null>(null);
  const [editPrice, setEditPrice] = useState<string>('');
  const [orderFilter, setOrderFilter] = useState<'ALL' | 'OPEN' | 'EXECUTED'>('ALL');

  const isOpenOrder = (status: string) =>
    status === 'OPEN' || status === 'PENDING' || status === 'TRIGGER_PENDING';
  const isExecutedOrder = (status: string) => status === 'COMPLETE' || status === 'EXECUTED';
  const displayOrderStatus = (status: string) => (status === 'COMPLETE' ? 'EXECUTED' : status);

  const filteredOrders = orders.filter((ord) => {
    if (orderFilter === 'OPEN') return isOpenOrder(ord.status);
    if (orderFilter === 'EXECUTED') return isExecutedOrder(ord.status);
    return true;
  });

  const ticketQty = ticket ? ticket.lots * ticket.lot_size : 0;
  const isLimitLike = ticket?.order_type === 'LIMIT' || ticket?.order_type === 'SL-LMT';
  const isSlLike = ticket?.order_type === 'SL-LMT' || ticket?.order_type === 'SL-MKT';
  const effectivePrice = ticket
    ? isLimitLike
      ? Math.max(0.05, ticket.limit_price)
      : ticket.ltp
    : 0;
  const ticketTargetPrice = ticket
    ? round05(effectivePrice * (1 + ticket.target_pct / 100))
    : 0;

  const isLive = trading.mode === 'LIVE';
  const openCount = isLive
    ? livePositions.filter((p) => p.netqty !== 0).length
    : openPositions.length;

  return (
    <aside className="card trade">
      <h3>Live trade panel</h3>

      {limits && limits.zebu_connected ? (
        <div className="limits-bar num">
          <span>
            Avail. Margin <b>₹{Math.round(limits.available_margin).toLocaleString('en-IN')}</b>
          </span>
          <span>
            Used <b>₹{Math.round(limits.marginused).toLocaleString('en-IN')}</b>
          </span>
        </div>
      ) : null}

      {toast ? (
        <div className={`trade-toast ${toast.kind}`} role="status">
          <span>{toast.text}</span>
          <button type="button" className="x" onClick={onDismissToast} aria-label="Dismiss">
            ✕
          </button>
        </div>
      ) : null}

      <div className="sum">
        <div>
          <span>Open P&amp;L</span>
          <b className={`num ${pnl.open_pnl >= 0 ? 'up' : 'dn'}`} id="sOpen">
            {formatInr(pnl.open_pnl)}
          </b>
        </div>
        <div>
          <span>Booked P&amp;L</span>
          <b className={`num ${pnl.booked_pnl >= 0 ? 'up' : 'dn'}`} id="sBook">
            {formatInr(pnl.booked_pnl)}
          </b>
        </div>
        <div>
          <span>Open trades</span>
          <b className="num" id="sCnt">
            {openCount}
          </b>
        </div>
      </div>

      <div id="ticket">
        {ticket ? (
          <div className="ticket">
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <b>
                {ticket.side} {ticket.index} {formatShortDate(ticket.expiry_date)} {ticket.strike}{' '}
                {ticket.option_type}
              </b>
              <span className="num">
                LTP <b>{formatPrice(ticket.ltp)}</b>
              </span>
            </div>

            <div className="row" style={{ justifyContent: 'space-between' }}>
              <div className="chips" role="group" aria-label="Side">
                {(['BUY', 'SELL'] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={ticket.side === s}
                    onClick={() => onUpdateTicket({ side: s })}
                  >
                    {s}
                  </button>
                ))}
              </div>
              <div className="chips" role="group" aria-label="Product">
                {(['NRML', 'MIS'] as const).map((prd) => (
                  <button
                    key={prd}
                    type="button"
                    aria-pressed={ticket.product === prd}
                    onClick={() => onUpdateTicket({ product: prd })}
                  >
                    {prd}
                  </button>
                ))}
              </div>
            </div>

            <div className="row">
              <label htmlFor="kQty">Qty</label>
              <button
                type="button"
                className="x"
                disabled={ticket.lots <= 1}
                onClick={() => onUpdateTicket({ lots: Math.max(1, ticket.lots - 1) })}
                aria-label="Decrease 1 lot"
              >
                −
              </button>
              <input
                id="kQty"
                type="number"
                min={ticket.lot_size}
                step={ticket.lot_size}
                value={ticketQty}
                onChange={(e) => {
                  const raw = parseInt(e.target.value, 10);
                  const nextLots = Number.isFinite(raw)
                    ? Math.max(1, Math.round(raw / ticket.lot_size))
                    : 1;
                  onUpdateTicket({ lots: nextLots });
                }}
              />
              <button
                type="button"
                className="x"
                onClick={() => onUpdateTicket({ lots: ticket.lots + 1 })}
                aria-label="Increase 1 lot"
              >
                +
              </button>
              <span className="num note">
                {ticket.lots} {ticket.lots === 1 ? 'lot' : 'lots'} · {ticket.index} lot size{' '}
                <b>{ticket.lot_size}</b>
              </span>
            </div>

            <div className="row">
              <span>Order</span>
              <div className="chips" role="group" aria-label="Order price type">
                <button
                  type="button"
                  aria-pressed={ticket.order_type === 'MARKET'}
                  onClick={() => onUpdateTicket({ order_type: 'MARKET' })}
                >
                  Buy at market
                </button>
                <button
                  type="button"
                  aria-pressed={ticket.order_type === 'LIMIT'}
                  onClick={() =>
                    onUpdateTicket({
                      order_type: 'LIMIT',
                      limit_price: ticket.limit_price || round05(ticket.ltp),
                    })
                  }
                >
                  Price at limit
                </button>
                <button
                  type="button"
                  aria-pressed={ticket.order_type === 'SL-LMT'}
                  onClick={() =>
                    onUpdateTicket({
                      order_type: 'SL-LMT',
                      limit_price: ticket.limit_price || round05(ticket.ltp),
                      trigger_price: ticket.trigger_price || round05(ticket.ltp),
                    })
                  }
                >
                  SL-LMT
                </button>
                <button
                  type="button"
                  aria-pressed={ticket.order_type === 'SL-MKT'}
                  onClick={() =>
                    onUpdateTicket({
                      order_type: 'SL-MKT',
                      trigger_price: ticket.trigger_price || round05(ticket.ltp),
                    })
                  }
                >
                  SL-MKT
                </button>
              </div>
            </div>

            {isLimitLike || isSlLike ? (
              <div className="row">
                {isLimitLike ? (
                  <label className="row" style={{ gap: 6 }}>
                    <span>Limit ₹</span>
                    <input
                      id="kLimit"
                      type="number"
                      min={0.05}
                      step={0.05}
                      value={ticket.limit_price}
                      onChange={(e) =>
                        onUpdateTicket({
                          limit_price: Math.max(0.05, Number(e.target.value) || 0.05),
                        })
                      }
                    />
                  </label>
                ) : null}
                {isSlLike ? (
                  <label className="row" style={{ gap: 6 }}>
                    <span>Trigger ₹</span>
                    <input
                      id="kTrig"
                      type="number"
                      min={0.05}
                      step={0.05}
                      value={ticket.trigger_price}
                      onChange={(e) =>
                        onUpdateTicket({
                          trigger_price: Math.max(0.05, Number(e.target.value) || 0.05),
                        })
                      }
                    />
                  </label>
                ) : null}
              </div>
            ) : null}

            <div className="row">
              <span>Target</span>
              <div className="chips">
                {TARGET_CHIPS.map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    aria-pressed={ticket.target_pct === pct}
                    onClick={() => onUpdateTicket({ target_pct: pct })}
                  >
                    {pct}%
                  </button>
                ))}
              </div>
              <span className="num">→ {formatPrice(ticketTargetPrice)}</span>
            </div>

            <p className="note">
              Approx. cost ₹{Math.round(effectivePrice * ticketQty).toLocaleString('en-IN')} · profit
              at target {formatInr((effectivePrice * ticket.target_pct) / 100 * ticketQty)} ·{' '}
              {daysLeftText(ticket.expiry_date)} ({formatShortDate(ticket.expiry_date)})
            </p>

            <div className="row">
              <button type="button" className="pri" disabled={busy} onClick={onSubmitTicket}>
                {busy
                  ? 'Sending...'
                  : `${ticket.side === 'SELL' ? 'Sell' : 'Buy'} ${
                      isLimitLike ? `at limit ₹${formatPrice(effectivePrice)}` : 'at market'
                    }${isLive ? ' (LIVE)' : ''}`}
              </button>
              <button type="button" className="ghost" disabled={busy} onClick={onCancelTicket}>
                Cancel
              </button>
            </div>
          </div>
        ) : null}
      </div>

      <div>
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
          <h4 style={{ margin: 0 }}>Open positions</h4>
          {openCount > 0 ? (
            <button type="button" className="x" disabled={busy} onClick={onSquareOffAll}>
              Square-Off All
            </button>
          ) : null}
        </div>

        {isLive ? (
          <div id="plist" style={{ display: 'grid', gap: 8 }}>
            {livePositions
              .filter((p) => p.netqty !== 0)
              .map((pos) => (
                <div key={`${pos.exch}-${pos.tsym}-${pos.prd}`} className="pos">
                  <div className="pt">
                    <b>{pos.tsym}</b>
                    <span className="badge">
                      {pos.exch} · {pos.prd}
                    </span>
                    <button
                      type="button"
                      className="x"
                      disabled={busy}
                      onClick={() => onExitLivePosition(pos)}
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
                      <b className={pos.urmtom >= 0 ? 'up' : 'dn'}>{formatInr(pos.urmtom)}</b>
                    </span>
                  </div>
                  {pos.target_pct && pos.target_price ? (
                    <div className="note num">
                      Auto-exit target <b>+{pos.target_pct}%</b> · ₹{formatPrice(pos.target_price)}
                      {pos.target_order_id ? ` · #${pos.target_order_id}` : ''}
                    </div>
                  ) : null}
                </div>
              ))}
            <p className="empty-msg" hidden={openCount > 0}>
              No open live Zebu positions.
            </p>
          </div>
        ) : (
          <>
            <div id="plist" style={{ display: 'grid', gap: 8 }}>
              {openPositions.map((pos) => {
                const ltp = pos.ltp ?? pos.entry_price;
                const pl = pos.unrealized_pnl ?? (ltp - pos.entry_price) * pos.quantity;
                const plPct = pos.entry_price > 0 ? (ltp / pos.entry_price - 1) * 100 : 0;
                const awayPct = ltp > 0 ? Math.max(0, (pos.target_price / ltp - 1) * 100) : 0;
                const denom = Math.max(0.01, pos.target_price - pos.entry_price);
                const prog = Math.max(0, Math.min(1, (ltp - pos.entry_price) / denom)) * 100;
                const isSel = chartSelection?.position_id === pos.id;

                return (
                  <div
                    key={pos.id}
                    className={`pos${isSel ? ' sel' : ''}`}
                    onClick={() => onSelectPosition(pos)}
                  >
                    <div className="pt">
                      <b>
                        {pos.underlying} {pos.strike} {pos.option_type}
                      </b>
                      <span className="badge">
                        {formatShortDate(pos.expiry_date)} · {daysLeftText(pos.expiry_date)}
                      </span>
                      <button
                        type="button"
                        className="x"
                        disabled={busy}
                        onClick={(e) => {
                          e.stopPropagation();
                          onExitPosition(pos.id);
                        }}
                      >
                        Exit
                      </button>
                    </div>

                    <div className="pg">
                      <span>
                        Qty
                        <b>
                          {pos.lots} lots · {pos.quantity}
                        </b>
                      </span>
                      <span>
                        Buy<b>{formatPrice(pos.entry_price)}</b>
                      </span>
                      <span>
                        LTP<b>{pos.ltp !== null ? formatPrice(pos.ltp) : '—'}</b>
                      </span>
                      <span>
                        P&amp;L
                        <b className={pl >= 0 ? 'up' : 'dn'}>
                          {formatInr(pl)} ({plPct.toFixed(1)}%)
                        </b>
                      </span>
                    </div>

                    <div className="row" style={{ justifyContent: 'space-between' }}>
                      <div className="chips">
                        {TARGET_CHIPS.map((pct) => (
                          <button
                            key={pct}
                            type="button"
                            aria-pressed={pos.target_pct === pct}
                            onClick={(e) => {
                              e.stopPropagation();
                              onUpdatePositionTarget(pos.id, pct);
                            }}
                          >
                            {pct}%
                          </button>
                        ))}
                      </div>
                      <span className="num note">
                        Target {formatPrice(pos.target_price)} · {awayPct.toFixed(1)}% away
                      </span>
                    </div>

                    <i className="prog">
                      <b style={{ width: `${prog}%` }} />
                    </i>
                  </div>
                );
              })}
            </div>
            <p className="empty-msg" id="pempty" hidden={openPositions.length > 0}>
              No open trades. Tick a scanner box to buy.
            </p>
          </>
        )}
      </div>

      <div>
        <h4>Closed today{closedPositions.length > 0 ? ` (${closedPositions.length})` : ''}</h4>
        <div className="scroll">
          <table id="clist">
            <tbody>
              {closedPositions.length === 0 ? (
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
                  {closedPositions.map((c) => {
                    const pct = c.close_pct;
                    const label =
                      c.underlying && c.strike !== undefined && c.option_type
                        ? `${c.underlying} ${c.strike} ${c.option_type}`
                        : c.trading_symbol;
                    return (
                      <tr key={`${c.mode}-${c.id}-${c.trading_symbol}`}>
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

      {orders.length > 0 ? (
        <div>
          <div className="row" style={{ justifyContent: 'space-between', marginBottom: 6 }}>
            <h4 style={{ margin: 0 }}>
              Orders ({filteredOrders.length}
              {orderFilter !== 'ALL' ? `/${orders.length}` : ''})
            </h4>
            <div className="chips" role="group" aria-label="Filter orders">
              <button
                type="button"
                aria-pressed={orderFilter === 'OPEN'}
                onClick={() => setOrderFilter((prev) => (prev === 'OPEN' ? 'ALL' : 'OPEN'))}
              >
                Open
              </button>
              <button
                type="button"
                aria-pressed={orderFilter === 'EXECUTED'}
                onClick={() => setOrderFilter((prev) => (prev === 'EXECUTED' ? 'ALL' : 'EXECUTED'))}
              >
                Executed
              </button>
            </div>
          </div>
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Symbol</th>
                  <th>Qty</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredOrders.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="note">
                      No {orderFilter === 'OPEN' ? 'open' : 'executed'} orders.
                    </td>
                  </tr>
                ) : (
                  filteredOrders.slice(0, 20).map((ord) => {
                    const canModify = isOpenOrder(ord.status);
                    const isEditing = editingOrderId === ord.norenordno;
                    return (
                      <tr key={ord.norenordno}>
                        <td>
                          <b>{ord.tsym}</b>
                          <div className="note">
                            {ord.trantype} · {ord.prctyp} · #{ord.norenordno}
                          </div>
                          {ord.rejreason ? (
                            <div className="note dn">{ord.rejreason}</div>
                          ) : null}
                        </td>
                        <td className="num">
                          {ord.fillshares}/{ord.qty}
                        </td>
                        <td>{displayOrderStatus(ord.status)}</td>
                        <td>
                          {canModify ? (
                            isEditing ? (
                              <div className="row" style={{ gap: 4 }}>
                                <input
                                  type="number"
                                  step={0.05}
                                  style={{ width: 64, padding: '2px 4px' }}
                                  value={editPrice}
                                  onChange={(e) => setEditPrice(e.target.value)}
                                />
                                <button
                                  type="button"
                                  className="x"
                                  disabled={busy}
                                  onClick={() => {
                                    const nextPx = Number(editPrice);
                                    if (nextPx > 0) onModifyOrder(ord, nextPx);
                                    setEditingOrderId(null);
                                  }}
                                >
                                  Save
                                </button>
                              </div>
                            ) : (
                              <div className="row" style={{ gap: 4 }}>
                                <button
                                  type="button"
                                  className="x"
                                  disabled={busy}
                                  onClick={() => {
                                    setEditingOrderId(ord.norenordno);
                                    setEditPrice(String(ord.prc || 0.05));
                                  }}
                                >
                                  Mod
                                </button>
                                <button
                                  type="button"
                                  className="x"
                                  disabled={busy}
                                  onClick={() => onCancelOrder(ord.norenordno)}
                                >
                                  Cancel
                                </button>
                              </div>
                            )
                          ) : (
                            <span className="note num">
                              {ord.avgprc > 0 ? formatPrice(ord.avgprc) : '—'}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </aside>
  );
}
