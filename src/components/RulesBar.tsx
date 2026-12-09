import { useEffect, useState } from 'react';

import type { ScannerConfig } from '../types/scanner';

interface RulesBarProps {
  config: ScannerConfig;
  onChangeConfig: (patch: Partial<ScannerConfig>) => void;
  showQuickTrade?: boolean;
  openCount?: number;
  onToggleQuickTrade?: () => void;
  onOpenCalendar?: () => void;
  showAuto390?: boolean;
  onToggleAuto390?: () => void;
  showN390800?: boolean;
  onToggleN390800?: () => void;
}

export function RulesBar({
  config,
  onChangeConfig,
  showQuickTrade = false,
  openCount = 0,
  onToggleQuickTrade,
  onOpenCalendar,
  showAuto390 = false,
  onToggleAuto390,
  showN390800 = false,
  onToggleN390800,
}: RulesBarProps) {
  const [t0, setT0] = useState(String(config.targets[0]));
  const [t1, setT1] = useState(String(config.targets[1]));
  const [t2, setT2] = useState(String(config.targets[2]));
  const [bd, setBd] = useState(String(config.buffer));
  const [hd, setHd] = useState(String(config.hold_seconds));

  useEffect(() => {
    setT0(String(config.targets[0]));
    setT1(String(config.targets[1]));
    setT2(String(config.targets[2]));
    setBd(String(config.buffer));
    setHd(String(config.hold_seconds));
  }, [config]);

  const commit = (
    nextT0 = t0,
    nextT1 = t1,
    nextT2 = t2,
    nextBd = bd,
    nextHd = hd
  ) => {
    const targets: [number, number, number] = [
      Number(nextT0) || 390,
      Number(nextT1) || 190,
      Number(nextT2) || 90,
    ];
    const buffer = Math.max(0, Number(nextBd) || 0);
    const hold_seconds = Math.max(0, Math.round(Number(nextHd) || 0));
    onChangeConfig({ targets, buffer, hold_seconds });
  };

  return (
    <div className="rules">
      <div className="cfg">
        <span>Targets</span>
        <input
          id="t0"
          type="number"
          value={t0}
          aria-label="Target 1"
          onChange={(e) => setT0(e.target.value)}
          onBlur={() => commit()}
          onKeyDown={(e) => e.key === 'Enter' && commit()}
        />
        <input
          id="t1"
          type="number"
          value={t1}
          aria-label="Target 2"
          onChange={(e) => setT1(e.target.value)}
          onBlur={() => commit()}
          onKeyDown={(e) => e.key === 'Enter' && commit()}
        />
        <input
          id="t2"
          type="number"
          value={t2}
          aria-label="Target 3"
          onChange={(e) => setT2(e.target.value)}
          onBlur={() => commit()}
          onKeyDown={(e) => e.key === 'Enter' && commit()}
        />
        <label htmlFor="bd">Buffer ±</label>
        <input
          id="bd"
          type="number"
          value={bd}
          min={0}
          onChange={(e) => setBd(e.target.value)}
          onBlur={() => commit()}
          onKeyDown={(e) => e.key === 'Enter' && commit()}
        />
        <label htmlFor="hd">Hold (s)</label>
        <input
          id="hd"
          type="number"
          value={hd}
          min={0}
          onChange={(e) => setHd(e.target.value)}
          onBlur={() => commit()}
          onKeyDown={(e) => e.key === 'Enter' && commit()}
        />
        {onToggleQuickTrade || onOpenCalendar || onToggleAuto390 || onToggleN390800 ? (
          <div className="row" style={{ marginLeft: 'auto', gap: 8 }}>
            {onToggleN390800 ? (
              <button
                type="button"
                className="ghost"
                style={{
                  minHeight: 32,
                  padding: '5px 12px',
                  fontSize: 13,
                  fontWeight: 600,
                  borderColor: showN390800 ? 'var(--acc)' : undefined,
                  color: showN390800 ? '#000000' : undefined,
                  background: showN390800 ? 'var(--accbg)' : undefined,
                }}
                onClick={onToggleN390800}
              >
                {showN390800 ? 'Hide NIFTY 390 (₹800)' : 'NIFTY 390 (₹800)'}
              </button>
            ) : null}
            {onToggleAuto390 ? (
              <button
                type="button"
                className="ghost"
                style={{
                  minHeight: 32,
                  padding: '5px 12px',
                  fontSize: 13,
                  fontWeight: 600,
                  borderColor: showAuto390 ? 'var(--acc)' : undefined,
                  color: showAuto390 ? '#000000' : undefined,
                  background: showAuto390 ? 'var(--accbg)' : undefined,
                }}
                onClick={onToggleAuto390}
              >
                {showAuto390 ? 'Hide NIFTY 390 (40%)' : 'NIFTY 390 (40%)'}
              </button>
            ) : null}
            {onOpenCalendar ? (
              <button
                type="button"
                className="ghost"
                style={{
                  minHeight: 32,
                  padding: '5px 12px',
                  fontSize: 13,
                  fontWeight: 600,
                }}
                onClick={onOpenCalendar}
              >
                Trade Calendar
              </button>
            ) : null}
            {onToggleQuickTrade ? (
              <button
                type="button"
                className="ghost"
                style={{
                  minHeight: 32,
                  padding: '5px 12px',
                  fontSize: 13,
                  fontWeight: 600,
                  borderColor: showQuickTrade ? 'var(--acc)' : undefined,
                  color: showQuickTrade ? '#000000' : undefined,
                  background: showQuickTrade ? 'var(--accbg)' : undefined,
                }}
                onClick={onToggleQuickTrade}
              >
                {showQuickTrade ? 'Hide Live Trade Panel' : 'Live Trade Panel'}
                {openCount > 0 ? ` (${openCount})` : ''}
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}
