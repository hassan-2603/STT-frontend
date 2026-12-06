import { useMemo, useState } from 'react';

import { formatPrice, formatShortDate } from '../services/format';
import type {
  ChartSelection,
  IndexName,
  OptionChainContract,
  ScannerCell,
} from '../types/scanner';

const FILTER_UNDERLYINGS: readonly ('ALL' | IndexName)[] = ['ALL', 'NIFTY', 'BANKNIFTY', 'SENSEX'];

interface LiveOptionChainProps {
  activeCells: ScannerCell[];
  optionChain: OptionChainContract[];
  chartSelection: ChartSelection | null;
  onSelectScannerOption: (cell: ScannerCell) => void;
}

export function LiveOptionChain({
  activeCells,
  optionChain,
  chartSelection,
  onSelectScannerOption,
}: LiveOptionChainProps) {
  const [underlyingFilter, setUnderlyingFilter] = useState<'ALL' | IndexName>('ALL');

  const rows = useMemo(() => {
    const chainByToken = new Map(optionChain.map((c) => [c.instrument_token, c]));
    const seen = new Set<string>();
    const list: Array<{ cell: ScannerCell; details?: OptionChainContract }> = [];

    for (const cell of activeCells) {
      if (cell.status === 'EMPTY' || !cell.instrument_token || cell.strike === null) continue;
      if (underlyingFilter !== 'ALL' && cell.index !== underlyingFilter) continue;
      if (seen.has(cell.instrument_token)) continue;
      seen.add(cell.instrument_token);
      list.push({ cell, details: chainByToken.get(cell.instrument_token) });
    }
    return list;
  }, [activeCells, optionChain, underlyingFilter]);

  return (
    <section className="card chain-card" style={{ marginTop: 12 }}>
      <div className="chain-head">
        <div>
          <h3>Live Option Chain · Scanner CE / PE</h3>
          <span className="note">
            Showing {rows.length} active CE/PE option{rows.length === 1 ? '' : 's'} from the 3 rows
            above
          </span>
        </div>
        <div className="chain-filters">
          <div className="seg" role="group" aria-label="Underlying filter">
            {FILTER_UNDERLYINGS.map((u) => (
              <button
                key={u}
                type="button"
                aria-pressed={underlyingFilter === u}
                onClick={() => setUnderlyingFilter(u)}
              >
                {u}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="scroll chain-scroll">
        <table>
          <thead>
            <tr>
              <th>Index</th>
              <th>Expiry</th>
              <th>Target</th>
              <th>Contract</th>
              <th>LTP</th>
              <th>Status</th>
              <th>Bid / Ask</th>
              <th>OI</th>
              <th>Vol</th>
              <th>IV</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={10} className="note">
                  No active CE/PE options in range in the 3 scanner rows above.
                </td>
              </tr>
            ) : (
              rows.map(({ cell, details }) => {
                const token = cell.instrument_token!;
                const isSel = chartSelection?.instrument_token === token;
                const ltp = cell.ltp ?? details?.ltp ?? null;
                const bid = cell.bid ?? details?.bid ?? null;
                const ask = cell.ask ?? details?.ask ?? null;
                const oi = cell.open_interest ?? details?.open_interest ?? null;
                const vol = cell.volume ?? details?.volume ?? null;
                const iv = cell.iv ?? details?.iv ?? null;
                return (
                  <tr
                    key={token}
                    className={isSel ? 'chain-row sel' : 'chain-row'}
                    onClick={() => onSelectScannerOption(cell)}
                  >
                    <td>
                      <b>{cell.index}</b>
                    </td>
                    <td className="num">
                      {cell.expiry_date ? formatShortDate(cell.expiry_date) : '—'}
                    </td>
                    <td className="num">{cell.target_value}</td>
                    <td className="num">
                      <b>
                        {cell.strike} {cell.option_type}
                      </b>
                    </td>
                    <td className="num">
                      <b>{ltp !== null ? formatPrice(ltp) : '—'}</b>
                    </td>
                    <td>
                      {cell.status === 'IN_BUFFER'
                        ? 'In buffer'
                        : `Held (${cell.hold_remaining_sec}s)`}
                    </td>
                    <td className="num">
                      {bid != null && ask != null
                        ? `${formatPrice(bid)} / ${formatPrice(ask)}`
                        : '—'}
                    </td>
                    <td className="num">{oi != null ? oi.toLocaleString('en-IN') : '—'}</td>
                    <td className="num">{vol != null ? vol.toLocaleString('en-IN') : '—'}</td>
                    <td className="num">{iv != null ? `${iv.toFixed(1)}%` : '—'}</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
