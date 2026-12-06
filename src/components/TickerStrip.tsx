import { formatPrice } from '../services/format';
import type { IndexTicker } from '../types/scanner';

interface TickerStripProps {
  tickers: IndexTicker[];
}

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

export function TickerStrip({ tickers }: TickerStripProps) {
  return (
    <section className="band tickers">
      <div className="wrap tk3" id="tickers">
        {tickers.map((tkr) => {
          const hasSpot = tkr.spot !== null;
          const hasChange = tkr.change !== null && tkr.change_pct !== null;
          const dir = (tkr.change ?? 0) >= 0 ? 'up' : 'dn';
          const geom = buildSparklineGeometry(tkr.sparkline, tkr.spot);
          return (
            <div className="tkr" key={tkr.index}>
              <h2>{tkr.index}</h2>
              <div className="px num">{hasSpot ? formatPrice(tkr.spot!) : '—'}</div>
              <div className={`ch num ${hasChange ? dir : ''}`}>
                {hasChange
                  ? `${tkr.change! >= 0 ? '+' : '−'}${formatPrice(Math.abs(tkr.change!))} (${tkr.change_pct!.toFixed(2)}%)`
                  : hasSpot
                    ? 'Live'
                    : 'Awaiting live feed'}
              </div>
              <svg viewBox="0 0 120 48" preserveAspectRatio="none" aria-hidden="true">
                {geom ? (
                  <>
                    <path
                      d={geom.path}
                      fill="none"
                      stroke={`var(--${dir})`}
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
          );
        })}
      </div>
    </section>
  );
}
