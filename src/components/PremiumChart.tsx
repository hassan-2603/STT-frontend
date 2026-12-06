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

const DEFAULT_VISIBLE = 30;
const MIN_VISIBLE = 8;
const MAX_VISIBLE = 120;

export function PremiumChart({
  selection,
  points,
  activePosition,
  expiries,
}: PremiumChartProps) {
  const figRef = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ width: 640, height: 340 });
  const [visibleCount, setVisibleCount] = useState(DEFAULT_VISIBLE);
  const [panRightOffset, setPanRightOffset] = useState(0); // 0 = pinned to latest candle
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [hoverPrice, setHoverPrice] = useState<number | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startOffset: number;
  } | null>(null);
  const [dragging, setDragging] = useState(false);

  // Reset pan/zoom when switching to a different contract
  useEffect(() => {
    setVisibleCount(DEFAULT_VISIBLE);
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
  const effectiveVisible = Math.min(Math.max(visibleCount, MIN_VISIBLE), Math.max(total, MIN_VISIBLE));
  const maxOffset = Math.max(0, total - effectiveVisible);
  const clampedOffset = Math.max(0, Math.min(panRightOffset, maxOffset));
  const endIdx = total - clampedOffset;
  const startIdx = Math.max(0, endIdx - effectiveVisible);
  const visibleCandles = candles.slice(startIdx, endIdx);

  const W = size.width;
  const H = size.height;
  const L = 12;
  const R = W < 520 ? 72 : 88;
  const T = 16;
  const B = 30;
  const iw = Math.max(10, W - L - R);
  const ih = Math.max(10, H - T - B);

  // Keep candle widths comfortable regardless of how many bars exist
  const slotCapacity = Math.max(visibleCandles.length, Math.min(effectiveVisible, 20));
  const slotW = iw / Math.max(slotCapacity, 1);
  const bodyW = Math.max(5, Math.min(16, slotW * 0.64));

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
    hoverIdx !== null && visibleCandles[hoverIdx]
      ? visibleCandles[hoverIdx]
      : candles.length > 0
        ? candles[candles.length - 1]
        : null;
  const firstOpen = candles.length > 0 ? candles[0].open : null;
  const latest = candles.length > 0 ? candles[candles.length - 1] : null;
  const change = latest && firstOpen !== null ? latest.close - firstOpen : null;

  const zoomBy = (delta: number) => {
    setVisibleCount((prev) => {
      const base = Math.min(prev, Math.max(total, MIN_VISIBLE));
      return Math.max(MIN_VISIBLE, Math.min(MAX_VISIBLE, base + delta));
    });
  };

  const panBy = (stepCandles: number) => {
    setPanRightOffset((prev) => Math.max(0, Math.min(maxOffset, prev + stepCandles)));
  };

  const handleFitAll = () => {
    setVisibleCount(Math.max(MIN_VISIBLE, Math.min(MAX_VISIBLE, total || DEFAULT_VISIBLE)));
    setPanRightOffset(0);
  };

  const handleReset = () => {
    setVisibleCount(DEFAULT_VISIBLE);
    setPanRightOffset(0);
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (candles.length === 0) return;
    e.preventDefault();
    if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
      // Horizontal trackpad swipe -> pan smoothly
      const step = Math.sign(e.deltaX) * 2;
      panBy(-step);
    } else {
      // Vertical scroll -> zoom in/out
      const step = e.deltaY > 0 ? 5 : -5;
      zoomBy(step);
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (candles.length === 0) return;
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
      const shifted = Math.round(dx / Math.max(slotW, 6));
      setPanRightOffset(Math.max(0, Math.min(maxOffset, dragRef.current.startOffset + shifted)));
      return;
    }
    if (!rect || visibleCandles.length === 0) return;
    const relX = e.clientX - rect.left - L;
    const relY = e.clientY - rect.top;
    const idx = Math.floor(relX / slotW);
    if (idx >= 0 && idx < visibleCandles.length) {
      setHoverIdx(idx);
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
    const X = (i: number) => L + slotW * (i + 0.5);
    const Y = (v: number) => T + (1 - (v - mn) / Math.max(mx - mn, 0.01)) * ih;

    const rawStep = Math.pow(10, Math.floor(Math.log10((mx - mn) / 4 || 1)));
    const nice =
      [1, 2, 5, 10].map((m) => m * rawStep).find((s) => (mx - mn) / s <= 5) ?? rawStep;

    const yTicks: number[] = [];
    for (let v = Math.ceil(mn / nice) * nice; v <= mx; v += nice) {
      yTicks.push(v);
    }

    const nt = Math.min(visibleCandles.length, W < 520 ? 4 : 6);
    const xTickIndices =
      nt <= 1
        ? [0]
        : Array.from({ length: nt }, (_, k) =>
            Math.round((k / (nt - 1)) * (visibleCandles.length - 1))
          );

    const lastClose = visibleCandles[visibleCandles.length - 1].close;
    const lastY = Y(lastClose);

    return (
      <>
        {yTicks.map((v) => (
          <g key={v}>
            <line x1={L} x2={L + iw} y1={Y(v)} y2={Y(v)} stroke="var(--line)" />
            <text x={L + iw + 8} y={Y(v) + 4} fill="var(--mute)">
              {v.toFixed(nice < 1 ? 1 : 0)}
            </text>
          </g>
        ))}

        {/* 5-minute OHLC candlesticks */}
        {visibleCandles.map((c, idx) => {
          const cx = X(idx);
          const isBull = c.close >= c.open;
          const color = isBull ? 'var(--up)' : 'var(--dn)';
          const yHigh = Y(c.high);
          const yLow = Y(c.low);
          const yTop = Y(Math.max(c.open, c.close));
          const yBot = Y(Math.min(c.open, c.close));
          const bodyH = Math.max(2.5, yBot - yTop);

          return (
            <g key={`${c.ts}-${idx}`}>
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

        {/* Interactive crosshair (vertical + horizontal) */}
        {hoverIdx !== null && visibleCandles[hoverIdx] ? (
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

        {xTickIndices.map((idx, k) => (
          <text
            key={`${k}-${idx}`}
            x={X(idx)}
            y={H - 7}
            textAnchor={k === 0 ? 'start' : k === xTickIndices.length - 1 ? 'end' : 'middle'}
            fill="var(--mute)"
          >
            {formatTimeHmIst(visibleCandles[idx].ts)}
          </text>
        ))}
      </>
    );
  };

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

      {/* Clean, clearly labeled chart navigation toolbar */}
      <div className="chart-bar">
        <div className="chart-tools">
          <button
            type="button"
            onClick={() => panBy(5)}
            disabled={clampedOffset >= maxOffset}
            title="Slide left to older candles"
          >
            ◀ Older
          </button>
          <button
            type="button"
            onClick={() => panBy(-5)}
            disabled={clampedOffset <= 0}
            title="Slide right to newer candles"
          >
            Newer ▶
          </button>
          <button
            type="button"
            onClick={() => zoomBy(-6)}
            disabled={effectiveVisible <= MIN_VISIBLE || total === 0}
            title="Zoom in (fewer, wider candles)"
          >
            Zoom +
          </button>
          <button
            type="button"
            onClick={() => zoomBy(6)}
            disabled={effectiveVisible >= Math.max(total, MIN_VISIBLE) || total === 0}
            title="Zoom out (more candles)"
          >
            Zoom −
          </button>
          <button
            type="button"
            onClick={handleFitAll}
            disabled={total === 0}
            title="Fit entire session in view"
          >
            Fit All
          </button>
          <button
            type="button"
            onClick={handleReset}
            disabled={total === 0}
            title="Reset zoom and jump to latest candle"
          >
            Latest
          </button>
        </div>

        {inspected ? (
          <div className="chart-ohlc num">
            <span>{formatTimeHmIst(inspected.ts)}</span>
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
              C <b>{formatPrice(inspected.close)}</b>
            </span>
          </div>
        ) : null}
      </div>

      <div
        className={`fig chart-interactive${dragging ? ' dragging' : ''}`}
        id="fig"
        ref={figRef}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={() => {
          setHoverIdx(null);
          setHoverPrice(null);
        }}
        onDoubleClick={handleFitAll}
      >
        <svg id="chart" role="img" aria-label="5-minute candlestick chart">
          {renderSvgContent()}
        </svg>
      </div>

      {/* Smooth horizontal timeline slider for effortless left/right sliding */}
      {total > 0 ? (
        <div className="chart-slider-row">
          <span className="note num">
            {visibleCandles.length > 0 ? formatTimeHmIst(visibleCandles[0].ts) : ''}
          </span>
          <input
            type="range"
            className="chart-slider"
            min={0}
            max={maxOffset}
            value={maxOffset - clampedOffset}
            disabled={maxOffset === 0}
            aria-label="Slide candlestick chart timeline"
            onChange={(e) => {
              const sliderVal = Number(e.target.value);
              setPanRightOffset(Math.max(0, Math.min(maxOffset, maxOffset - sliderVal)));
            }}
          />
          <span className="note num">
            {visibleCandles.length > 0
              ? formatTimeHmIst(visibleCandles[visibleCandles.length - 1].ts)
              : ''}
          </span>
          <span className="note num">
            ({visibleCandles.length}/{total} bars)
          </span>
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
