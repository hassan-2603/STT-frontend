import { Fragment } from 'react';

import { daysLeftText, formatPrice, formatShortDate } from '../services/format';
import type {
  ChartSelection,
  ExpiryInfo,
  IndexName,
  IndexTicker,
  OpenPosition,
  OptionType,
  ScannerCell,
  ScannerConfig,
  TicketDraft,
} from '../types/scanner';

const INDICES: IndexName[] = ['NIFTY', 'BANKNIFTY', 'SENSEX'];
const EXPIRY_SLOTS = [
  { idx: 0, label: 'Expiry 1 · Near' },
  { idx: 1, label: 'Expiry 2 · Next' },
  { idx: 2, label: 'Expiry 3 · Far' },
] as const;
const SIDES: OptionType[] = ['CE', 'PE'];

function buildSparklineGeometry(
  points: number[],
  fallbackSpot: number | null
): { path: string; lastX: number; lastY: number } | null {
  const series = points.length > 0 ? points : fallbackSpot !== null ? [fallbackSpot] : [];
  if (series.length === 0) return null;
  if (series.length === 1) {
    return { path: 'M2,24L116,24', lastX: 116, lastY: 24 };
  }
  const min = Math.min(...series);
  const max = Math.max(...series);
  const flat = max - min < 1e-6;
  const range = flat ? 1 : max - min;
  let lastX = 116;
  let lastY = 24;
  const path = series
    .map((val, idx) => {
      const x = 2 + (idx / (series.length - 1)) * 114;
      const y = flat ? 24 : 42 - ((val - min) / range) * 36;
      lastX = x;
      lastY = y;
      return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join('');
  return { path, lastX, lastY };
}

interface ScannerGridProps {
  config: ScannerConfig;
  tickers: IndexTicker[];
  expiries: ExpiryInfo[];
  cells: ScannerCell[];
  openPositions: OpenPosition[];
  ticket: TicketDraft | null;
  chartSelection: ChartSelection | null;
  onSelectCellForChart: (cell: ScannerCell) => void;
  onToggleCellCheckbox: (cell: ScannerCell, checked: boolean) => void;
}

export function ScannerGrid({
  config,
  tickers,
  expiries,
  cells,
  openPositions,
  ticket,
  chartSelection,
  onSelectCellForChart,
  onToggleCellCheckbox,
}: ScannerGridProps) {
  const cellMap = new Map<string, ScannerCell>();
  for (const cell of cells) {
    cellMap.set(
      `${cell.index}|${cell.expiry_index}|${cell.target_index}|${cell.option_type}`,
      cell
    );
  }

  return (
    <>
      <div className="idx-rows" id="scanner">
        {INDICES.map((index) => {
          const tkr = tickers.find((t) => t.index === index);
          const expInfo = expiries.find((e) => e.index === index);
          const hasSpot = tkr != null && tkr.spot !== null;
          const hasChange = tkr != null && tkr.change !== null && tkr.change_pct !== null;
          const dir = (tkr?.change ?? 0) >= 0 ? 'up' : 'dn';
          const geom = tkr ? buildSparklineGeometry(tkr.sparkline, tkr.spot) : null;

          return (
            <section className="idx-row" key={index}>
              {/* Index current price ticker directly above its 3-expiry row */}
              <div className={`idx-ticker${hasChange && dir === 'dn' ? ' is-dn' : ''}`}>
                <div className="idx-ticker-left">
                  <h2>{index}</h2>
                  <div className="px num">{hasSpot ? formatPrice(tkr!.spot!) : '—'}</div>
                  <div className={`ch num ${hasChange ? dir : ''}`}>
                    {hasChange
                      ? `${tkr!.change! >= 0 ? '+' : '−'}${formatPrice(Math.abs(tkr!.change!))} (${tkr!.change_pct!.toFixed(2)}%)`
                      : hasSpot
                        ? 'Live'
                        : 'Awaiting live feed'}
                  </div>
                </div>
                <svg viewBox="0 0 120 48" preserveAspectRatio="none" aria-hidden="true">
                  {geom ? (
                    <>
                      <path
                        d={geom.path}
                        fill="none"
                        stroke={dir === 'up' ? '#34d399' : '#f87171'}
                        strokeWidth="2"
                        vectorEffect="non-scaling-stroke"
                      />
                      <circle
                        cx={geom.lastX}
                        cy={geom.lastY}
                        r="3"
                        fill={dir === 'up' ? '#34d399' : '#f87171'}
                      />
                    </>
                  ) : null}
                </svg>
              </div>

              {/* 3 boxes in one row: Expiry 1, Expiry 2, Expiry 3 */}
              <div className="scanner">
                {EXPIRY_SLOTS.map(({ idx: expIdx, label }) => {
                  const expDate = expInfo?.expiries[expIdx] ?? null;

                  return (
                    <article className="idx" key={`${index}-exp-${expIdx}`}>
                      <header>
                        <h3>{label}</h3>
                        <span className="exp">
                          {expDate ? (
                            <>
                              <b>{formatShortDate(expDate)}</b> · {daysLeftText(expDate)}
                            </>
                          ) : (
                            'Expiry awaiting feed'
                          )}
                        </span>
                      </header>
                      <div className="tbl">
                        <div className="th">Premium</div>
                        <div className="th">CE option</div>
                        <div className="th">PE option</div>

                        {config.targets.map((targetVal, targetIdx) => (
                          <Fragment key={`${index}-${expIdx}-${targetIdx}`}>
                            <div className="tg num">
                              {targetVal}
                              <small>
                                {targetVal - config.buffer}–{targetVal + config.buffer}
                              </small>
                            </div>
                            {SIDES.map((side) => {
                              const cell = cellMap.get(
                                `${index}|${expIdx}|${targetIdx}|${side}`
                              );
                              const isEmpty =
                                !cell || cell.status === 'EMPTY' || cell.strike === null;
                              const isSelected =
                                !isEmpty &&
                                chartSelection?.instrument_token === cell.instrument_token;
                              const isChecked =
                                !isEmpty &&
                                (openPositions.some(
                                  (p) => p.instrument_token === cell.instrument_token
                                ) ||
                                  ticket?.instrument_token === cell.instrument_token);

                              const holdPct = isEmpty
                                ? 0
                                : cell.status === 'IN_BUFFER'
                                  ? 100
                                  : (cell.hold_remaining_sec / Math.max(config.hold_seconds, 1)) *
                                    100;

                              const cls = isEmpty
                                ? 'cell empty'
                                : `cell ${cell.status === 'IN_BUFFER' ? 'on' : 'held'}${isSelected ? ' sel' : ''}`;

                              return (
                                <label
                                  key={`${index}-${expIdx}-${targetIdx}-${side}`}
                                  className={cls}
                                  onClick={() => {
                                    if (!isEmpty && cell) onSelectCellForChart(cell);
                                  }}
                                >
                                  <input
                                    type="checkbox"
                                    aria-label={`${index} E${expIdx + 1} ${targetVal} ${side}`}
                                    disabled={isEmpty}
                                    checked={isChecked}
                                    onChange={(e) => {
                                      if (!isEmpty && cell) {
                                        onToggleCellCheckbox(cell, e.target.checked);
                                      }
                                    }}
                                  />
                                  <span className="k">
                                    {isEmpty ? '—' : `${cell.strike} ${side}`}
                                  </span>
                                  <span className="p num">
                                    {isEmpty || cell.ltp === null ? '' : formatPrice(cell.ltp)}
                                  </span>
                                  <span className="st">
                                    {isEmpty
                                      ? 'No strike in range'
                                      : cell.status === 'IN_BUFFER'
                                        ? 'In buffer · tradable'
                                        : `Out of buffer · clears in ${cell.hold_remaining_sec}s`}
                                  </span>
                                  <i className="hold">
                                    <b style={{ width: `${holdPct}%` }} />
                                  </i>
                                </label>
                              );
                            })}
                          </Fragment>
                        ))}
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>

      <div className="legend">
        <span>
          <i style={{ background: 'var(--accbg)', borderColor: 'var(--acc)' }} />
          Premium inside buffer now
        </span>
        <span>
          <i style={{ background: 'var(--heldbg)', borderColor: 'var(--held)' }} />
          Left the buffer, held on screen until timer ends
        </span>
        <span>
          <i style={{ borderColor: 'var(--line)' }} />
          No strike in range: blank
        </span>
        <span>Tick the box to open a buy ticket</span>
      </div>
    </>
  );
}
