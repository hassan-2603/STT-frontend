import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  LineStyle,
  createChart,
  type CandlestickData,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type UTCTimestamp,
} from 'lightweight-charts';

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

interface OhlcReadout {
  timeLabel: string;
  open: number;
  high: number;
  low: number;
  close: number;
}

const IST_OFFSET_SEC = 19800; // +05:30 so TradingView time axis renders exact IST wall-clock times

function formatIstFromShiftedSec(shiftedSec: number): string {
  const d = new Date(shiftedSec * 1000);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function PremiumChart({
  selection,
  points,
  activePosition,
  expiries,
}: PremiumChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ISeriesApi<'Candlestick'> | null>(null);
  const priceLinesRef = useRef<IPriceLine[]>([]);
  const lastTokenRef = useRef<string | null>(null);
  const hasFittedTokenRef = useRef<string | null>(null);

  const [hovered, setHovered] = useState<OhlcReadout | null>(null);

  // Deduplicate by timestamp & sort strictly ascending (required by Lightweight Charts)
  const candles = useMemo<CandlestickData<UTCTimestamp>[]>(() => {
    const byTime = new Map<number, CandlestickData<UTCTimestamp>>();
    for (const p of points) {
      const ms = Date.parse(p.ts);
      if (!Number.isFinite(ms)) continue;
      const close = p.close ?? p.ltp;
      if (!Number.isFinite(close) || close <= 0) continue;
      const open = p.open ?? close;
      const high = Math.max(p.high ?? close, open, close);
      const low = Math.min(p.low ?? close, open, close);
      const shiftedSec = Math.floor(ms / 1000) + IST_OFFSET_SEC;
      byTime.set(shiftedSec, {
        time: shiftedSec as UTCTimestamp,
        open,
        high,
        low,
        close,
      });
    }
    return Array.from(byTime.values()).sort((a, b) => Number(a.time) - Number(b.time));
  }, [points]);

  // Create TradingView Lightweight Chart instance once
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const chart = createChart(el, {
      width: el.clientWidth || 640,
      height: 380,
      layout: {
        background: { type: ColorType.Solid, color: '#fafdff' },
        textColor: '#000000',
        fontFamily: '"IBM Plex Sans", -apple-system, "Segoe UI", Roboto, sans-serif',
        fontSize: 12,
        attributionLogo: false,
      },
      grid: {
        vertLines: { color: '#eef6fc' },
        horzLines: { color: '#e2f0fa' },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: '#6b7280',
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: '#000000',
        },
        horzLine: {
          color: '#6b7280',
          width: 1,
          style: LineStyle.Dashed,
          labelBackgroundColor: '#000000',
        },
      },
      rightPriceScale: {
        borderColor: '#d8eaf8',
        scaleMargins: { top: 0.12, bottom: 0.12 },
      },
      timeScale: {
        borderColor: '#d8eaf8',
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 4,
        barSpacing: 12,
        minBarSpacing: 4,
      },
      handleScroll: {
        mouseWheel: true,
        pressedMouseMove: true,
        horzTouchDrag: true,
        vertTouchDrag: true,
      },
      handleScale: {
        axisPressedMouseMove: true,
        mouseWheel: true,
        pinch: true,
      },
    });

    const series = chart.addSeries(CandlestickSeries, {
      upColor: '#059669',
      downColor: '#dc2626',
      borderVisible: false,
      wickUpColor: '#059669',
      wickDownColor: '#dc2626',
      priceFormat: {
        type: 'price',
        precision: 2,
        minMove: 0.05,
      },
    });

    chart.subscribeCrosshairMove((param) => {
      if (!param.time || !param.seriesData) {
        setHovered(null);
        return;
      }
      const bar = param.seriesData.get(series) as CandlestickData<UTCTimestamp> | undefined;
      if (bar && typeof bar.open === 'number') {
        setHovered({
          timeLabel: formatIstFromShiftedSec(Number(bar.time)),
          open: bar.open,
          high: bar.high,
          low: bar.low,
          close: bar.close,
        });
      } else {
        setHovered(null);
      }
    });

    chartRef.current = chart;
    seriesRef.current = series;

    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 0) {
        chart.applyOptions({ width: Math.floor(rect.width) });
      }
    });
    ro.observe(el);

    return () => {
      ro.disconnect();
      chart.remove();
      chartRef.current = null;
      seriesRef.current = null;
      priceLinesRef.current = [];
    };
  }, []);

  // Push candle updates into TradingView chart without resetting user's zoom/pan
  useEffect(() => {
    const series = seriesRef.current;
    const chart = chartRef.current;
    if (!series || !chart) return;

    const currentToken = selection?.instrument_token ?? null;
    if (currentToken !== lastTokenRef.current) {
      lastTokenRef.current = currentToken;
      hasFittedTokenRef.current = null;
      setHovered(null);
    }

    series.setData(candles);

    if (candles.length > 0 && currentToken && hasFittedTokenRef.current !== currentToken) {
      hasFittedTokenRef.current = currentToken;
      chart.timeScale().fitContent();
    }
  }, [candles, selection?.instrument_token]);

  // Draw Entry / Target price lines when an open position is selected
  useEffect(() => {
    const series = seriesRef.current;
    if (!series) return;

    for (const line of priceLinesRef.current) {
      series.removePriceLine(line);
    }
    priceLinesRef.current = [];

    if (activePosition) {
      priceLinesRef.current.push(
        series.createPriceLine({
          price: activePosition.entry_price,
          color: '#64748b',
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: 'Buy',
        }),
        series.createPriceLine({
          price: activePosition.target_price,
          color: '#059669',
          lineWidth: 2,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: true,
          title: `Target +${activePosition.target_pct}%`,
        })
      );
    }
  }, [activePosition]);

  const latest = candles.length > 0 ? candles[candles.length - 1] : null;
  const firstOpen = candles.length > 0 ? candles[0].open : null;
  const sessionChange = latest && firstOpen !== null ? latest.close - firstOpen : null;

  const readout: OhlcReadout | null =
    hovered ??
    (latest
      ? {
          timeLabel: formatIstFromShiftedSec(Number(latest.time)),
          open: latest.open,
          high: latest.high,
          low: latest.low,
          close: latest.close,
        }
      : null);

  const handleZoom = (direction: 'in' | 'out') => {
    const ts = chartRef.current?.timeScale();
    if (!ts) return;
    const range = ts.getVisibleLogicalRange();
    if (!range) return;
    const span = range.to - range.from;
    const factor = direction === 'in' ? 0.72 : 1.38;
    const nextSpan = Math.max(6, Math.min(300, span * factor));
    const center = (range.from + range.to) / 2;
    ts.setVisibleLogicalRange({
      from: center - nextSpan / 2,
      to: center + nextSpan / 2,
    });
  };

  const handleFit = () => {
    chartRef.current?.timeScale().fitContent();
  };

  const handleLatest = () => {
    chartRef.current?.timeScale().scrollToRealTime();
  };

  return (
    <section className="card">
      <div className="chh">
        <div className="row" style={{ gap: 8 }}>
          <h3 id="chName">{selection ? selection.label : 'Candlestick Chart'}</h3>
          <span
            className="badge"
            style={{ background: 'var(--accbg)', color: '#000000', borderColor: 'var(--accbd)' }}
          >
            5m
          </span>
        </div>
        <span className="num" id="chLtp">
          {latest && sessionChange !== null ? (
            <>
              {formatPrice(latest.close)}{' '}
              <span className={sessionChange >= 0 ? 'up' : 'dn'} style={{ fontSize: 14 }}>
                {sessionChange >= 0 ? '+' : '−'}
                {formatPrice(Math.abs(sessionChange))}
              </span>
            </>
          ) : (
            ''
          )}
        </span>
      </div>

      {/* Clean TradingView-style OHLC readout + zoom/fit controls */}
      <div className="chart-bar">
        <div className="chart-tools">
          <div className="chart-seg" role="group" aria-label="Chart zoom">
            <button
              type="button"
              onClick={() => handleZoom('in')}
              disabled={candles.length === 0}
              title="Zoom in"
            >
              +
            </button>
            <button
              type="button"
              onClick={() => handleZoom('out')}
              disabled={candles.length === 0}
              title="Zoom out"
            >
              −
            </button>
            <button
              type="button"
              onClick={handleFit}
              disabled={candles.length === 0}
              title="Fit all candles"
            >
              Fit
            </button>
            <button
              type="button"
              onClick={handleLatest}
              disabled={candles.length === 0}
              title="Jump to latest candle"
            >
              Latest
            </button>
          </div>
        </div>

        {readout ? (
          <div className="chart-ohlc num">
            <span className="chart-ohlc-time">{readout.timeLabel}</span>
            <span>
              O <b>{formatPrice(readout.open)}</b>
            </span>
            <span>
              H <b className="up">{formatPrice(readout.high)}</b>
            </span>
            <span>
              L <b className="dn">{formatPrice(readout.low)}</b>
            </span>
            <span>
              C{' '}
              <b className={readout.close >= readout.open ? 'up' : 'dn'}>
                {formatPrice(readout.close)}
              </b>
            </span>
          </div>
        ) : null}
      </div>

      <div
        className="tv-chart-wrap"
        style={{
          position: 'relative',
          height: 380,
          marginTop: 10,
          border: '1px solid var(--line)',
          borderRadius: 12,
          overflow: 'hidden',
          background: '#fafdff',
        }}
      >
        <div ref={containerRef} style={{ width: '100%', height: '100%' }} />
        {!selection || candles.length === 0 ? (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'grid',
              placeItems: 'center',
              pointerEvents: 'none',
              color: 'var(--mute)',
              fontSize: 13,
              background: 'rgba(250,253,255,0.88)',
              padding: 16,
              textAlign: 'center',
            }}
          >
            {selection
              ? 'Loading 5m candlesticks for selected option...'
              : 'Click any option above or below to view its 5m candlestick chart'}
          </div>
        ) : null}
      </div>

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
