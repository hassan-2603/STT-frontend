import { useEffect, useMemo, useState } from 'react';

import { fetchTradeCalendarMonth, fetchTradesByDate } from '../services/api';
import { formatInr, formatPrice } from '../services/format';
import type {
  TradeCalendarMonthResponse,
  TradesByDateResponse,
} from '../types/scanner';

interface TradeCalendarModalProps {
  open: boolean;
  onClose: () => void;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function todayIstIso(): string {
  const now = new Date();
  const ist = new Date(now.getTime() + 5.5 * 3600 * 1000);
  return ist.toISOString().slice(0, 10);
}

function formatTimeIst(iso: string): string {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function TradeCalendarModal({ open, onClose }: TradeCalendarModalProps) {
  const initialIso = useMemo(() => todayIstIso(), []);
  const [viewYear, setViewYear] = useState<number>(() => Number(initialIso.slice(0, 4)));
  const [viewMonth, setViewMonth] = useState<number>(() => Number(initialIso.slice(5, 7)));
  const [selectedDate, setSelectedDate] = useState<string>(initialIso);

  const [monthData, setMonthData] = useState<TradeCalendarMonthResponse | null>(null);
  const [dayData, setDayData] = useState<TradesByDateResponse | null>(null);
  const [loadingMonth, setLoadingMonth] = useState(false);
  const [loadingDay, setLoadingDay] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoadingMonth(true);
    setError(null);
    void fetchTradeCalendarMonth(viewYear, viewMonth)
      .then((res) => {
        if (!cancelled) setMonthData(res);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Failed to load calendar');
      })
      .finally(() => {
        if (!cancelled) setLoadingMonth(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, viewYear, viewMonth]);

  useEffect(() => {
    if (!open || !selectedDate) return;
    let cancelled = false;
    setLoadingDay(true);
    void fetchTradesByDate(selectedDate)
      .then((res) => {
        if (!cancelled) setDayData(res);
      })
      .catch(() => {
        if (!cancelled) setDayData(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingDay(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, selectedDate]);

  if (!open) return null;

  const firstWeekday = new Date(viewYear, viewMonth - 1, 1).getDay();
  const daysInMonth = new Date(viewYear, viewMonth, 0).getDate();
  const cells: Array<number | null> = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ];

  const stepMonth = (delta: number) => {
    const dt = new Date(viewYear, viewMonth - 1 + delta, 1);
    setViewYear(dt.getFullYear());
    setViewMonth(dt.getMonth() + 1);
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="calModalTitle"
      onClick={onClose}
    >
      <div
        className="modal-card"
        style={{ maxWidth: 820, maxHeight: '90vh', overflowY: 'auto' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-head">
          <div>
            <h3 id="calModalTitle">Trade Calendar</h3>
            <p className="modal-sub">
              Click any date to inspect all trades &amp; P&amp;L stored in PostgreSQL
            </p>
          </div>
          <button
            type="button"
            className="modal-close"
            onClick={onClose}
            aria-label="Close calendar"
          >
            ✕
          </button>
        </div>

        <div className="row" style={{ justifyContent: 'space-between' }}>
          <div className="row" style={{ gap: 6 }}>
            <button type="button" className="x" onClick={() => stepMonth(-1)}>
              ◀ Prev
            </button>
            <b style={{ fontSize: 15, minWidth: 140, textAlign: 'center' }}>
              {MONTH_NAMES[viewMonth - 1]} {viewYear}
            </b>
            <button type="button" className="x" onClick={() => stepMonth(1)}>
              Next ▶
            </button>
          </div>
          {monthData ? (
            <div className="row num" style={{ gap: 12, fontSize: 13 }}>
              <span>
                Month trades: <b>{monthData.total_trades}</b>
              </span>
              <span>
                Month P&amp;L:{' '}
                <b className={monthData.month_pnl >= 0 ? 'up' : 'dn'}>
                  {formatInr(monthData.month_pnl)}
                </b>
              </span>
            </div>
          ) : null}
        </div>

        {error ? <p className="modal-msg err">{error}</p> : null}

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(7, minmax(0, 1fr))',
            gap: 6,
          }}
        >
          {WEEKDAYS.map((wd) => (
            <div
              key={wd}
              style={{
                textAlign: 'center',
                fontSize: 11,
                fontWeight: 700,
                textTransform: 'uppercase',
                color: 'var(--mute)',
                paddingBottom: 4,
              }}
            >
              {wd}
            </div>
          ))}

          {cells.map((dayNum, idx) => {
            if (dayNum === null) {
              return <div key={`empty-${idx}`} />;
            }
            const iso = `${viewYear}-${String(viewMonth).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
            const summary = monthData?.days[iso];
            const isSelected = selectedDate === iso;
            const isProfit = summary ? summary.net_pnl >= 0 : false;

            return (
              <button
                key={iso}
                type="button"
                onClick={() => setSelectedDate(iso)}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'flex-start',
                  justifyContent: 'space-between',
                  minHeight: 58,
                  padding: '6px 8px',
                  borderRadius: 9,
                  border: isSelected
                    ? '2px solid #000000'
                    : summary
                      ? `1px solid ${isProfit ? 'var(--upbd)' : 'var(--dnbd)'}`
                      : '1px solid var(--line)',
                  background: summary
                    ? isProfit
                      ? 'var(--upbg)'
                      : 'var(--dnbg)'
                    : '#ffffff',
                  textAlign: 'left',
                }}
              >
                <span className="num" style={{ fontSize: 12, fontWeight: 700, color: '#000000' }}>
                  {dayNum}
                </span>
                {summary ? (
                  <div style={{ width: '100%' }}>
                    <div
                      className={`num ${isProfit ? 'up' : 'dn'}`}
                      style={{ fontSize: 11, fontWeight: 700 }}
                    >
                      {formatInr(summary.net_pnl)}
                    </div>
                    <div className="note" style={{ fontSize: 10 }}>
                      {summary.trade_count} {summary.trade_count === 1 ? 'trade' : 'trades'}
                    </div>
                  </div>
                ) : null}
              </button>
            );
          })}
        </div>

        <div style={{ borderTop: '1px solid var(--line)', paddingTop: 12, display: 'grid', gap: 10 }}>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <h4 style={{ margin: 0, fontSize: 13 }}>
              Trades on {selectedDate}
              {loadingMonth || loadingDay ? ' · Loading...' : ''}
            </h4>
            {dayData ? (
              <div className="row num" style={{ gap: 12, fontSize: 13 }}>
                <span>
                  Total: <b>{dayData.total_trades}</b>
                </span>
                <span className="up">
                  Wins: <b>{dayData.wins}</b>
                </span>
                <span className="dn">
                  Losses: <b>{dayData.losses}</b>
                </span>
                <span>
                  Net P&amp;L:{' '}
                  <b className={dayData.net_pnl >= 0 ? 'up' : 'dn'}>
                    {formatInr(dayData.net_pnl)}
                  </b>
                </span>
              </div>
            ) : null}
          </div>

          <div className="scroll" style={{ border: '1px solid var(--line)', borderRadius: 10, background: '#ffffff' }}>
            <table>
              <thead>
                <tr>
                  <th>Option</th>
                  <th>Mode</th>
                  <th>Qty</th>
                  <th>Entry</th>
                  <th>Exit</th>
                  <th>Closed %</th>
                  <th>Reason</th>
                  <th>P&amp;L</th>
                  <th>Time</th>
                </tr>
              </thead>
              <tbody>
                {!dayData || dayData.trades.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="note">
                      No trades recorded on {selectedDate}.
                    </td>
                  </tr>
                ) : (
                  dayData.trades.map((t) => {
                    const label =
                      t.underlying && t.strike !== null && t.strike !== undefined && t.option_type
                        ? `${t.underlying} ${t.strike} ${t.option_type}`
                        : t.trading_symbol;
                    const pct = t.close_pct;
                    return (
                      <tr key={t.id}>
                        <td>
                          <b>{label}</b>
                        </td>
                        <td>{t.mode}</td>
                        <td className="num">{t.quantity}</td>
                        <td className="num">
                          {t.entry_price !== null && t.entry_price !== undefined
                            ? formatPrice(t.entry_price)
                            : '—'}
                        </td>
                        <td className="num">
                          {t.exit_price !== null && t.exit_price !== undefined
                            ? formatPrice(t.exit_price)
                            : '—'}
                        </td>
                        <td
                          className={`num ${
                            pct !== null && pct !== undefined ? (pct >= 0 ? 'up' : 'dn') : ''
                          }`}
                        >
                          {pct !== null && pct !== undefined
                            ? `${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%`
                            : '—'}
                        </td>
                        <td>{t.close_reason}</td>
                        <td className={`num ${t.realized_pnl >= 0 ? 'up' : 'dn'}`}>
                          {formatInr(t.realized_pnl)}
                        </td>
                        <td className="num">{formatTimeIst(t.closed_at)}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
