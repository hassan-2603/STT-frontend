import { useEffect, useMemo, useRef, useState } from 'react';

import {
  daysLeft,
  formatPrice,
  formatShortDate,
} from '../services/format';
import type {
  ChartPoint,
  ChartSelection,
  ExpiryInfo,
  OpenPosition,
} from '../types/scanner';

interface PremiumChartProps {
  selection: ChartSelection | null;
  points: ChartPoint[];
  activePosition: OpenPosition | null;
  expiries: ExpiryInfo[];
}

function formatTimeHmIst(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-IN', {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
  });
}

const DEFAULT_VISIBLE = 24;
const MIN_VISIBLE = 6;
const MAX_VISIBLE = 120;
const PRESETS: { label: string; count: number | 'all' }[] = [
  { label: '15', count: 15 },
  { label: '30', count: 30 },
  { label: '60', count: 60 },
  { label: 'All', count: 'all' },
];

export function PremiumChart({
  selection,
  points,
  activePosition,
  expiries,
}: PremiumChartProps) {
  const figRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ width: 640, height: 360 });
  const [visibleCount, setVisibleCount] = useState<number>(DEFAULT_VISIBLE);
  const [isFitAll, setIsFitAll] = useState(false);
  // Continuous right offset in candles (0 = pinned to latest candle)
  const [panRightOffset, setPanRightOffset] = useState<number>(0);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [hoverPrice, setHoverPrice] = useState<number | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startOffset: number;
  } | null>(null);
  const [dragging, setDragging] = useState(false);

  // Reset view when switching contracts
  useEffect(() => {
    setVisibleCount(DEFAULT_VISIBLE);
    setIsFitAll(false);
    setPanRightOffset(0);
    setHoverIdx(null);
    setHoverPrice(null);
  }, [selection?.instrument_token]);

  useEffect(() => {
    const el = figRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 0 && rect.height > 0) {
        setSize({ width: rect.width, height: rect.height });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const candles = useMemo(
    () =>
      points.map((p) => {
        const close = p.close ?? p.ltp;
        const open = p.open ?? p.ltp;
        const high = Math.max(p.high ?? close, open, close);
        const low = Math.min(p.low ?? close, open, close);
        return { ts: p.ts, open, high, low, close };
      }),
    [points]
  );

  const total = candles.length;
  const targetVisible = isFitAll ? Math.max(total, MIN_VISIBLE) : visibleCount;
  const effectiveVisible =
    total > 0
      ? Math.min(Math.max(targetVisible, MIN_VISIBLE), Math.max(total, MIN_VISIBLE))
      : DEFAULT_VISIBLE;
  const maxOffset = Math.max(0, total - effectiveVisible);
  const clampedOffset = Math.max(0, Math.min(panRightOffset, maxOffset));

  // Continuous window slice — clamp start >= 0 so few candles align cleanly from the left
  const viewEndFloat = total - clampedOffset;
  const viewStartFloat = Math.max(0, viewEndFloat - effectiveVisible);
  const startIdx = Math.max(0, Math.floor(viewStartFloat));
  const endIdx = Math.min(total, Math.ceil(viewEndFloat));
  const visibleCandles = candles.slice(startIdx, endIdx);

  const W = size.width;
  const H = size.height;
  const L = 12;
  const R = W < 520 ? 68 : 82;
  const T = 16;
  const B = 30;
  const iw = Math.max(10, W - L - R);
  const ih = Math.max(10, H - T - B);

  // Add slight right breathing room when showing latest candle
  const visibleSlots = Math.max(
    Math.min(effectiveVisible, Math.max(total, MIN_VISIBLE)),
    1
  );
  const rightPadSlots = clampedOffset < 0.5 ? 1.0 : 0.4;
  const slotW = iw / Math.max(visibleSlots + rightPadSlots, 1);
  const bodyW = Math.max(4, Math.min(20, slotW * 0.66));

  // Attach non-passive wheel listener so zoom/pan is smooth without console warnings
  const stateRef = useRef({ total, maxOffset, effectiveVisible });
  stateRef.current = { total, maxOffset, effectiveVisible };

  useEffect(() => {
    const el = figRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      const { total: t, maxOffset: maxOff } = stateRef.current;
      if (t === 0) return;
      // Horizontal swipe or Shift+Wheel pans left/right
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.shiftKey) {
        e.preventDefault();
        const raw = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        const deltaBars = (raw / 60) * 2.5;
        setPanRightOffset((prev) => Math.max(0, Math.min(maxOff, prev - deltaBars)));
        return;
      }
      // Vertical wheel zooms in/out smoothly
      e.preventDefault();
      setIsFitAll(false);
      const factor = e.deltaY > 0 ? 1.16 : 0.86;
      setVisibleCount((prev) => {
        const next = Math.round(prev * factor);
        const stepped = next === prev ? prev + (e.deltaY > 0 ? 2 : -2) : next;
        return Math.max(MIN_VISIBLE, Math.min(Math.max(t, MAX_VISIBLE), stepped));
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  // Price bounds for currently visible candles
  const priceBounds = useMemo(() => {
    if (visibleCandles.length === 0) return { mn: 0, mx: 100 };
    const extras = activePosition
      ? [activePosition.entry_price, activePosition.target_price]
      : [];
    let mn = Math.min(...visibleCandles.map((c) => c.low), ...extras);
    let mx = Math.max(...visibleCandles.map((c) => c.high), ...extras);
    const span = mx - mn;
    const pad = span > 0 ? span * 0.14 : Math.max(2, mx * 0.03);
    mn = Math.max(0, mn - pad);
    mx += pad;
    return { mn, mx };
  }, [visibleCandles, activePosition]);

  const inspected =
    hoverIdx !== null && candles[hoverIdx]
      ? candles[hoverIdx]
      : candles.length > 0
        ? candles[candles.length - 1]
        : null;
  const inspectedChange = inspected ? inspected.close - inspected.open : null;
  const firstOpen = candles.length > 0 ? candles[0].open : null;
  const latest = candles.length > 0 ? candles[candles.length - 1] : null;
  const change = latest && firstOpen !== null ? latest.close - firstOpen : null;

  const zoomBy = (factor: number) => {
    setIsFitAll(false);
    setVisibleCount((prev) => {
      const base = Math.min(prev, Math.max(total, MIN_VISIBLE));
      const next = Math.round(base * factor);
      const stepped = next === base ? base + (factor > 1 ? 3 : -3) : next;
      return Math.max(MIN_VISIBLE, Math.min(Math.max(total, MAX_VISIBLE), stepped));
    });
  };

  const panBy = (stepCandles: number) => {
    setPanRightOffset((prev) => Math.max(0, Math.min(maxOffset, prev + stepCandles)));
  };

  const applyPreset = (count: number | 'all') => {
    if (count === 'all') {
      setIsFitAll(true);
      setVisibleCount(Math.max(MIN_VISIBLE, total || DEFAULT_VISIBLE));
      setPanRightOffset(0);
    } else {
      setIsFitAll(false);
      setVisibleCount(count);
      setPanRightOffset(0);
    }
  };

  const jumpToLatest = () => {
    setPanRightOffset(0);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (candles.length === 0 || maxOffset <= 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startOffset: clampedOffset,
    };
    setDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = figRef.current?.getBoundingClientRect();
    if (dragRef.current) {
      const dx = e.clientX - dragRef.current.startX;
      // Continuous smooth pixel-to-bar panning
      const shifted = dx / Math.max(slotW, 4);
      setPanRightOffset(
        Math.max(0, Math.min(maxOffset, dragRef.current.startOffset + shifted))
      );
      return;
    }
    if (!rect || candles.length === 0) return;
    const relX = e.clientX - rect.left - L;
    const relY = e.clientY - rect.top;
    const globalIdx = Math.floor(viewStartFloat + relX / slotW);
    if (globalIdx >= startIdx && globalIdx < endIdx) {
      setHoverIdx(globalIdx);
    } else {
      setHoverIdx(null);
    }
    if (relY >= T && relY <= T + ih) {
      const ratio = 1 - (relY - T) / ih;
      setHoverPrice(priceBounds.mn + ratio * (priceBounds.mx - priceBounds.mn));
    } else {
      setHoverPrice(null);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current && e.currentTarget.hasPointerCapture(dragRef.current.pointerId)) {
      e.currentTarget.releasePointerCapture(dragRef.current.pointerId);
    }
    dragRef.current = null;
    setDragging(false);
  };

  const renderSvgContent = () => {
    if (!selection || visibleCandles.length === 0) {
      return (
        <text x={W / 2} y={H / 2} textAnchor="middle" fill="var(--mute)">
          {selection
            ? 'Loading 5m candlesticks for selected option...'
            : 'Click any option above or below to view its 5m candlestick chart'}
        </text>
      );
    }

    const { mn, mx } = priceBounds;
    const X = (globalIdx: number) => L + (globalIdx - viewStartFloat + 0.5) * slotW;
    const Y = (v: number) => T + (1 - (v - mn) / Math.max(mx - mn, 0.01)) * ih;

    const rawStep = Math.pow(10, Math.floor(Math.log10((mx - mn) / 4 || 1)));
    const nice =
      [1, 2, 5, 10].map((m) => m * rawStep).find((s) => (mx - mn) / s <= 5) ?? rawStep;

    const yTicks: number[] = [];
    for (let v = Math.ceil(mn / nice) * nice; v <= mx; v += nice) {
      yTicks.push(v);
    }

    const nt = Math.min(visibleCandles.length, W < 520 ? 4 : 6);
    const xTickGlobals =
      nt <= 1
        ? [startIdx]
        : Array.from({ length: nt }, (_, k) =>
            startIdx + Math.round((k / (nt - 1)) * (visibleCandles.length - 1))
          );

    const lastClose = candles[candles.length - 1].close;
    const lastY = Y(lastClose);

    return (
      <>
        <defs>
          <clipPath id="chartPlotClip">
            <rect x={L} y={T - 4} width={iw} height={ih + 8} />
          </clipPath>
        </defs>

        {/* Horizontal price grid + right axis */}
        {yTicks.map((v) => (
          <g key={v}>
            <line x1={L} x2={L + iw} y1={Y(v)} y2={Y(v)} stroke="var(--line)" strokeOpacity="0.85" />
            <text x={L + iw + 8} y={Y(v) + 4} fill="var(--mute)">
              {v.toFixed(nice < 1 ? 1 : 0)}
            </text>
          </g>
        ))}

        {/* Clipped candle plot area */}
        <g clipPath="url(#chartPlotClip)">
          {/* Subtle highlight behind hovered candle */}
          {hoverIdx !== null && candles[hoverIdx] ? (
            <rect
              x={X(hoverIdx) - slotW / 2}
              y={T}
              width={slotW}
              height={ih}
              fill="var(--acc)"
              fillOpacity="0.06"
            />
          ) : null}

          {/* 5-minute OHLC candlesticks */}
          {visibleCandles.map((c, localIdx) => {
            const gIdx = startIdx + localIdx;
            const cx = X(gIdx);
            const isBull = c.close >= c.open;
            const color = isBull ? 'var(--up)' : 'var(--dn)';
            const yHigh = Y(c.high);
            const yLow = Y(c.low);
            const yTop = Y(Math.max(c.open, c.close));
            const yBot = Y(Math.min(c.open, c.close));
            const bodyH = Math.max(2.5, yBot - yTop);

            return (
              <g key={`${c.ts}-${gIdx}`}>
                <line
                  x1={cx}
                  x2={cx}
                  y1={yHigh}
                  y2={yLow}
                  stroke={color}
                  strokeWidth="1.6"
                />
                <rect
                  x={cx - bodyW / 2}
                  y={yTop}
                  width={bodyW}
                  height={bodyH}
                  fill={color}
                  rx="1.5"
                />
              </g>
            );
          })}

          {/* Crosshair vertical line */}
          {hoverIdx !== null && candles[hoverIdx] ? (
            <line
              x1={X(hoverIdx)}
              x2={X(hoverIdx)}
              y1={T}
              y2={T + ih}
              stroke="var(--ink)"
              strokeDasharray="3 3"
              strokeOpacity="0.35"
            />
          ) : null}
        </g>

        {/* Current LTP dashed line + right-axis price pill */}
        <line
          x1={L}
          x2={L + iw}
          y1={lastY}
          y2={lastY}
          stroke="var(--acc)"
          strokeDasharray="3 3"
          strokeOpacity="0.7"
        />
        <rect
          x={L + iw + 3}
          y={lastY - 10}
          width={Math.max(54, R - 8)}
          height={20}
          rx={5}
          fill="var(--acc)"
        />
        <text
          x={L + iw + 9}
          y={lastY + 4}
          fill="#ffffff"
          fontWeight="700"
          style={{ stroke: 'none' }}
        >
          {lastClose.toFixed(1)}
        </text>

        {/* Crosshair horizontal price line + axis pill */}
        {hoverPrice !== null ? (
          <>
            <line
              x1={L}
              x2={L + iw}
              y1={Y(hoverPrice)}
              y2={Y(hoverPrice)}
              stroke="var(--ink)"
              strokeDasharray="3 3"
              strokeOpacity="0.28"
            />
            <rect
              x={L + iw + 3}
              y={Y(hoverPrice) - 9}
              width={Math.max(54, R - 8)}
              height={18}
              rx={4}
              fill="var(--ink)"
            />
            <text
              x={L + iw + 9}
              y={Y(hoverPrice) + 4}
              fill="#ffffff"
              fontWeight="600"
              style={{ stroke: 'none' }}
            >
              {hoverPrice.toFixed(1)}
            </text>
          </>
        ) : null}

        {activePosition ? (
          <>
            <line
              x1={L}
              x2={L + iw}
              y1={Y(activePosition.entry_price)}
              y2={Y(activePosition.entry_price)}
              stroke="var(--mute)"
              strokeDasharray="4 4"
            />
            <line
              x1={L}
              x2={L + iw}
              y1={Y(activePosition.target_price)}
              y2={Y(activePosition.target_price)}
              stroke="var(--up)"
              strokeDasharray="6 4"
              strokeWidth="1.5"
            />
            <text
              x={L + 6}
              y={Y(activePosition.target_price) - 6}
              fill="var(--up)"
              fontWeight="700"
            >
              Target {activePosition.target_pct}% · {formatPrice(activePosition.target_price)}
            </text>
            <text x={L + 6} y={Y(activePosition.entry_price) + 16} fill="var(--mute)">
              Buy {formatPrice(activePosition.entry_price)}
            </text>
          </>
        ) : null}

        {/* Bottom time axis */}
        {xTickGlobals.map((gIdx, k) => {
          const c = candles[gIdx];
          if (!c) return null;
          const xPos = Math.max(L + 16, Math.min(L + iw - 16, X(gIdx)));
          return (
            <text
              key={`${k}-${gIdx}`}
              x={xPos}
              y={H - 7}
              textAnchor={k === 0 ? 'start' : k === xTickGlobals.length - 1 ? 'end' : 'middle'}
              fill="var(--mute)"
            >
              {formatTimeHmIst(c.ts)}
            </text>
          );
        })}
      </>
    );
  };

  const sliderSteps = Math.max(0, Math.round(maxOffset * 10));
  const sliderValue = Math.max(0, Math.min(sliderSteps, Math.round((maxOffset - clampedOffset) * 10)));
  const isScrolledBack = clampedOffset > 0.25;

  return (
    <section className="card">
      <div className="chh">
        <div className="row" style={{ gap: 8 }}>
          <h3 id="chName">{selection ? selection.label : 'Candlestick Chart'}</h3>
          <span className="badge" style={{ background: 'var(--accbg)', color: 'var(--acc)', borderColor: '#bfdbfe' }}>
            5m
          </span>
        </div>
        <span className="num" id="chLtp">
          {latest && change !== null ? (
            <>
              {formatPrice(latest.close)}{' '}
              <span className={change >= 0 ? 'up' : 'dn'} style={{ fontSize: 14 }}>
                {change >= 0 ? '+' : '−'}
                {formatPrice(Math.abs(change))}
              </span>
            </>
          ) : (
            ''
          )}
        </span>
      </div>

      {/* Simple, uncluttered chart toolbar: Range presets + Zoom + Live jump + OHLC readout */}
      <div className="chart-bar">
        <div className="chart-tools">
          <div className="chart-seg" role="group" aria-label="Visible bars">
            {PRESETS.map((p) => {
              const active =
                p.count === 'all' ? isFitAll : !isFitAll && visibleCount === p.count;
              return (
                <button
                  key={p.label}
                  type="button"
                  aria-pressed={active}
                  disabled={total === 0}
                  onClick={() => applyPreset(p.count)}
                  title={p.count === 'all' ? 'Show entire session' : `Show last ${p.count} candles`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          <div className="chart-seg" role="group" aria-label="Zoom">
            <button
              type="button"
              onClick={() => zoomBy(0.75)}
              disabled={effectiveVisible <= MIN_VISIBLE || total === 0}
              title="Zoom in"
              aria-label="Zoom in"
            >
              +
            </button>
            <button
              type="button"
              onClick={() => zoomBy(1.33)}
              disabled={effectiveVisible >= Math.max(total, MIN_VISIBLE) || total === 0}
              title="Zoom out"
              aria-label="Zoom out"
            >
              −
            </button>
          </div>

          {isScrolledBack ? (
            <button
              type="button"
              className="chart-live-btn"
              onClick={jumpToLatest}
              title="Jump back to the latest candle"
            >
              Latest ⏭
            </button>
          ) : null}
        </div>

        {inspected ? (
          <div className="chart-ohlc num">
            <span className="chart-ohlc-time">{formatTimeHmIst(inspected.ts)}</span>
            <span>
              O <b>{formatPrice(inspected.open)}</b>
            </span>
            <span>
              H <b className="up">{formatPrice(inspected.high)}</b>
            </span>
            <span>
              L <b className="dn">{formatPrice(inspected.low)}</b>
            </span>
            <span>
              C{' '}
              <b className={inspectedChange !== null && inspectedChange >= 0 ? 'up' : 'dn'}>
                {formatPrice(inspected.close)}
              </b>
            </span>
          </div>
        ) : null}
      </div>

      <div
        className={`fig chart-interactive${dragging ? ' dragging' : ''}${maxOffset <= 0 ? ' static' : ''}`}
        id="fig"
        ref={figRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={() => {
          setHoverIdx(null);
          setHoverPrice(null);
        }}
        onDoubleClick={() => applyPreset('all')}
      >
        <svg
          id="chart"
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          role="img"
          aria-label="5-minute candlestick chart"
        >
          {renderSvgContent()}
        </svg>
      </div>

      {/* Effortless horizontal scrollbar / timeline slider with arrow nudges */}
      {total > 0 ? (
        <div className="chart-slider-row">
          {maxOffset > 0 ? (
            <>
              <button
                type="button"
                className="chart-nudge"
                onClick={() => panBy(Math.max(3, Math.round(effectiveVisible * 0.25)))}
                disabled={clampedOffset >= maxOffset}
                title="Slide left to earlier candles"
                aria-label="Slide left"
              >
                ◀
              </button>
              <span className="note num">
                {visibleCandles.length > 0 ? formatTimeHmIst(visibleCandles[0].ts) : ''}
              </span>
              <input
                type="range"
                className="chart-slider"
                min={0}
                max={sliderSteps}
                value={sliderValue}
                aria-label="Slide candlestick chart timeline"
                onChange={(e) => {
                  const v = Number(e.target.value) / 10;
                  setPanRightOffset(Math.max(0, Math.min(maxOffset, maxOffset - v)));
                }}
              />
              <span className="note num">
                {visibleCandles.length > 0
                  ? formatTimeHmIst(visibleCandles[visibleCandles.length - 1].ts)
                  : ''}
              </span>
              <button
                type="button"
                className="chart-nudge"
                onClick={() => panBy(-Math.max(3, Math.round(effectiveVisible * 0.25)))}
                disabled={clampedOffset <= 0}
                title="Slide right to newer candles"
                aria-label="Slide right"
              >
                ▶
              </button>
            </>
          ) : (
            <span className="note">
              Showing all {total} candles · Scroll or click <b>+</b> to zoom in and pan
            </span>
          )}
        </div>
      ) : null}

      <div className="cal">
        <h4>Expiry calendar · days left</h4>
        <div className="scroll">
          <table id="cal">
            <thead>
              <tr>
                <th>Index</th>
                <th>Expiry 1</th>
                <th>Expiry 2</th>
                <th>Expiry 3</th>
              </tr>
            </thead>
            <tbody>
              {expiries.map((row) => (
                <tr key={row.index}>
                  <td>
                    <b>{row.index}</b>
                  </td>
                  {[0, 1, 2].map((idx) => {
                    const iso = row.expiries[idx];
                    return (
                      <td className="num" key={idx}>
                        {iso ? (
                          <>
                            {formatShortDate(iso)}{' '}
                            <span className="note">· {daysLeft(iso)}d</span>
                          </>
                        ) : (
                          <span className="note">—</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}
