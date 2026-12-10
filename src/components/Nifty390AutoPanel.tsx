import { useCallback, useEffect, useRef, useState } from 'react';

import {
  connectAuto390Account,
  disconnectAuto390Account,
  fetchAuto390State,
  reconcileAuto390,
  startAuto390,
  stopAuto390,
  updateAuto390Config,
  useMainAccountAuto390,
  type StrategyAccountConnectPayload,
} from '../services/api';
import { formatInr, formatPrice, formatShortDate } from '../services/format';
import type { Auto390LegState, Auto390StateSnapshot, TradingMode } from '../types/scanner';
import { StrategyAccountBox } from './StrategyAccountBox';

interface Nifty390AutoPanelProps {
  open: boolean;
  onClose: () => void;
}

export function Nifty390AutoPanel({ open, onClose }: Nifty390AutoPanelProps) {
  const [state, setState] = useState<Auto390StateSnapshot | null>(null);
  const [baseQtyInput, setBaseQtyInput] = useState('65');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string; isPollErr?: boolean } | null>(null);
  const pollFailuresRef = useRef(0);
  const pollInFlightRef = useRef(false);

  const resolveLotSize = (snap: Auto390StateSnapshot | null): number =>
    snap?.legs?.CE?.lot_size || snap?.legs?.PE?.lot_size || 65;

  const loadState = useCallback(async (syncInput = false) => {
    if (pollInFlightRef.current) return;
    pollInFlightRef.current = true;
    try {
      const data = await fetchAuto390State();
      pollFailuresRef.current = 0;
      setState(data);
      setMsg((prev) => (prev?.isPollErr ? null : prev));
      if (syncInput) {
        const ls = resolveLotSize(data);
        setBaseQtyInput(String(data.config.base_lots * ls));
      }
    } catch (err) {
      pollFailuresRef.current += 1;
      if (pollFailuresRef.current >= 3) {
        setMsg({
          kind: 'err',
          text: err instanceof Error ? `Connection unstable (${err.message}) — retrying automatically…` : 'Connection unstable — retrying automatically…',
          isPollErr: true,
        });
      }
    } finally {
      pollInFlightRef.current = false;
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void loadState(true);
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void loadState(false);
      }
    }, 2500);
    return () => window.clearInterval(id);
  }, [open, loadState]);

  if (!open) return null;

  const lotSize = resolveLotSize(state);
  const baseQtyUnits = (state?.config.base_lots ?? 1) * lotSize;

  const handleSaveBaseQty = async () => {
    const qty = Math.round(Number(baseQtyInput));
    if (!Number.isFinite(qty) || qty <= 0) {
      setMsg({ kind: 'err', text: 'Base quantity must be a positive integer.' });
      return;
    }
    if (qty % lotSize !== 0) {
      setMsg({
        kind: 'err',
        text: `Base quantity ${qty} must be an exact multiple of verified NIFTY lot size (${lotSize}).`,
      });
      return;
    }
    const lots = Math.max(1, Math.round(qty / lotSize));
    setBusy(true);
    setMsg(null);
    try {
      const updated = await updateAuto390Config({ base_lots: lots });
      setState(updated);
      const savedQty = updated.config.base_lots * lotSize;
      setBaseQtyInput(String(savedQty));
      setMsg({
        kind: 'ok',
        text: `Saved Base Qty ${savedQty} (${updated.config.base_lots} lots) · 1B=${savedQty}, 5B=${savedQty * 5}, 25B=${savedQty * 25}, Max=${savedQty * 31} units.`,
      });
    } catch (err) {
      setMsg({ kind: 'err', text: err instanceof Error ? err.message : 'Update failed' });
    } finally {
      setBusy(false);
    }
  };

  const handleModeChange = async (mode: TradingMode) => {
    if (mode === 'LIVE') {
      const confirmed = window.confirm(
        'Switch NIFTY 390 Auto Strategy to LIVE real-money mode? Make sure Zebu MYNT is connected and your base lots B are verified.'
      );
      if (!confirmed) return;
    }
    setBusy(true);
    setMsg(null);
    try {
      const updated = await updateAuto390Config({ execution_mode: mode });
      setState(updated);
      setMsg({ kind: 'ok', text: `NIFTY 390 Auto mode set to ${mode}.` });
    } catch (err) {
      setMsg({ kind: 'err', text: err instanceof Error ? err.message : 'Mode change failed' });
    } finally {
      setBusy(false);
    }
  };

  const handleToggleRun = async () => {
    if (!state) return;
    setBusy(true);
    setMsg(null);
    try {
      const updated = state.config.enabled ? await stopAuto390() : await startAuto390();
      setState(updated);
      setMsg({
        kind: 'ok',
        text: updated.config.enabled
          ? `NIFTY 390 Auto STARTED (${updated.config.execution_mode} mode).`
          : 'NIFTY 390 Auto STOPPED.',
      });
    } catch (err) {
      setMsg({ kind: 'err', text: err instanceof Error ? err.message : 'Action failed' });
    } finally {
      setBusy(false);
    }
  };

  const handleConnectAccount = async (payload: StrategyAccountConnectPayload) => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await connectAuto390Account(payload);
      setState(res.state);
      setMsg({
        kind: 'ok',
        text: `Connected dedicated Zebu account (${res.state.broker_user_id_masked ?? 'OK'}) for NIFTY 390 (40%).`,
      });
    } catch (err) {
      setMsg({ kind: 'err', text: err instanceof Error ? err.message : 'Account connection failed' });
      throw err;
    } finally {
      setBusy(false);
    }
  };

  const handleUseMainAccount = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await useMainAccountAuto390();
      setState(res.state);
      setMsg({
        kind: 'ok',
        text: `Linked NIFTY 390 (40%) to main website Zebu account (${res.state.broker_user_id_masked ?? 'OK'}).`,
      });
    } catch (err) {
      setMsg({ kind: 'err', text: err instanceof Error ? err.message : 'Failed to link main account' });
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnectAccount = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await disconnectAuto390Account();
      setState(res.state);
      setMsg({ kind: 'ok', text: 'Disconnected dedicated Zebu account for NIFTY 390 (40%).' });
    } catch (err) {
      setMsg({ kind: 'err', text: err instanceof Error ? err.message : 'Disconnect failed' });
    } finally {
      setBusy(false);
    }
  };

  const handleReconcile = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const res = await reconcileAuto390();
      setState(res.state);
      setMsg({
        kind: res.state.reconciled ? 'ok' : 'err',
        text: res.state.reconciled
          ? 'Broker positions & orders reconciled cleanly with local strategy state.'
          : 'Reconciliation discrepancy detected — check leg notes before resuming.',
      });
    } catch (err) {
      setMsg({ kind: 'err', text: err instanceof Error ? err.message : 'Reconciliation failed' });
    } finally {
      setBusy(false);
    }
  };

  const renderLegCard = (leg: Auto390LegState) => (
    <div key={leg.side} className="pos" style={{ cursor: 'default' }}>
      <div className="pt">
        <b>NIFTY {leg.side} Engine</b>
        <span className="badge">{leg.status}</span>
      </div>

      {leg.reconciliation_note ? (
        <p className="modal-msg err" style={{ margin: 0 }}>
          {leg.reconciliation_note}
        </p>
      ) : null}

      <div className="pg">
        <span>
          Expiry 2
          <b>{leg.selected_expiry ? formatShortDate(leg.selected_expiry) : '—'}</b>
        </span>
        <span>
          Strike
          <b>{leg.strike !== null ? `${leg.strike} ${leg.side}` : 'Searching ₹390'}</b>
        </span>
        <span>
          Premium
          <b>{leg.current_premium !== null ? formatPrice(leg.current_premium) : '—'}</b>
        </span>
        <span>
          Trade P&amp;L
          <b className={leg.unrealized_pnl >= 0 ? 'up' : 'dn'}>
            {formatInr(leg.unrealized_pnl)}
          </b>
        </span>
      </div>

      <div className="pg">
        <span>
          Entry
          <b>{leg.entry_price !== null ? formatPrice(leg.entry_price) : '—'}</b>
        </span>
        <span>
          Avg Price
          <b>{leg.avg_price !== null ? formatPrice(leg.avg_price) : '—'}</b>
        </span>
        <span>
          Lots (B={leg.base_lots})
          <b>
            {leg.current_total_lots} ({leg.current_total_qty})
          </b>
        </span>
        <span>
          Stage
          <b>Stage {leg.averaging_stage} / 2</b>
        </span>
      </div>

      <div className="row" style={{ justifyContent: 'space-between', fontSize: 12 }}>
        <span className="num">
          Target:{' '}
          <b>
            {leg.executable_target !== null
              ? `₹${formatPrice(leg.executable_target)} (calc ₹${formatPrice(leg.theoretical_target ?? leg.executable_target)})`
              : '—'}
          </b>
        </span>
        <span className="num">
          SL:{' '}
          <b className={leg.stop_loss_active ? 'dn' : ''}>
            {leg.stop_loss_active ? `ACTIVE @ ₹${leg.stop_loss_price}` : 'Inactive (Stage 2 only)'}
          </b>
        </span>
      </div>
    </div>
  );

  return (
    <section className="card trade" style={{ marginBottom: 16 }}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <div className="row" style={{ gap: 8 }}>
          <h3 style={{ margin: 0 }}>NIFTY 390 Auto — 40% Target</h3>
          <span className="badge">
            {state?.config.enabled ? `RUNNING · ${state.config.execution_mode}` : `STOPPED · ${state?.config.execution_mode ?? 'PAPER'}`}
          </span>
        </div>
        <div className="row" style={{ gap: 8 }}>
          <button type="button" className="x" disabled={busy} onClick={() => void handleReconcile()}>
            Reconcile Broker
          </button>
          <button
            type="button"
            className={state?.config.enabled ? 'x' : 'pri'}
            style={{ minHeight: 32, padding: '5px 14px' }}
            disabled={busy || !state}
            onClick={() => void handleToggleRun()}
          >
            {state?.config.enabled ? 'Stop Automation' : 'Start Automation'}
          </button>
          <button
            type="button"
            className="ghost"
            style={{ minHeight: 32, padding: '5px 12px', fontSize: 13 }}
            onClick={onClose}
          >
            Hide
          </button>
        </div>
      </div>

      {msg ? <p className={`modal-msg ${msg.kind}`}>{msg.text}</p> : null}

      {state ? (
        <>
          <StrategyAccountBox
            strategyLabel="NIFTY 390 (40%)"
            connected={state.broker_connected}
            maskedUserId={state.broker_user_id_masked}
            busy={busy}
            onConnect={handleConnectAccount}
            onUseMainAccount={handleUseMainAccount}
            onDisconnect={handleDisconnectAccount}
          />

          <div className="row" style={{ justifyContent: 'space-between', gap: 12 }}>
            <div className="row" style={{ gap: 8 }}>
              <label htmlFor="a390Base" style={{ fontSize: 12, fontWeight: 600 }}>
                Base Qty (units, lot={lotSize}):
              </label>
              <input
                id="a390Base"
                type="number"
                step={lotSize}
                min={lotSize}
                style={{
                  width: 84,
                  padding: '5px 8px',
                  border: '1px solid var(--line)',
                  borderRadius: 7,
                  background: '#ffffff',
                  color: '#000000',
                  fontWeight: 700,
                }}
                value={baseQtyInput}
                onChange={(e) => setBaseQtyInput(e.target.value)}
              />
              <button
                type="button"
                className="x"
                disabled={busy}
                onClick={() => void handleSaveBaseQty()}
              >
                Save
              </button>
              <span className="note num" style={{ fontSize: 12 }}>
                1B: <b>{baseQtyUnits}</b> · 5B: <b>{baseQtyUnits * 5}</b> · 25B:{' '}
                <b>{baseQtyUnits * 25}</b> · Max 31B: <b>{baseQtyUnits * 31}</b>
              </span>
            </div>

            <div className="row" style={{ gap: 8 }}>
              <span className="note">Mode:</span>
              <div className="chips">
                {(['PAPER', 'LIVE'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    disabled={busy}
                    aria-pressed={state.config.execution_mode === m}
                    onClick={() => void handleModeChange(m)}
                  >
                    {m}
                  </button>
                ))}
              </div>
              <span className="note">
                Broker: <b>{state.broker_connected ? 'Connected' : 'Disconnected'}</b>
              </span>
            </div>
          </div>

          <div
            style={{
              display: 'grid',
              gap: 12,
              gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
            }}
          >
            {renderLegCard(state.legs.CE)}
            {renderLegCard(state.legs.PE)}
          </div>

          <div
            style={{
              display: 'grid',
              gap: 12,
              gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
            }}
          >
            <div>
              <h4>Trade History ({state.history.length})</h4>
              <div className="scroll" style={{ border: '1px solid var(--line)', borderRadius: 9, background: '#ffffff' }}>
                <table>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Side</th>
                      <th>Option</th>
                      <th>Stage</th>
                      <th>Lots</th>
                      <th>Reason</th>
                      <th>P&amp;L</th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.history.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="note">
                          No automated NIFTY 390 trades closed yet.
                        </td>
                      </tr>
                    ) : (
                      state.history.slice(0, 15).map((h) => (
                        <tr key={h.id}>
                          <td className="num">{h.trade_date}</td>
                          <td>
                            <b>{h.side}</b>
                          </td>
                          <td>{h.trading_symbol}</td>
                          <td className="num">S{h.max_stage_reached}</td>
                          <td className="num">{h.total_lots}</td>
                          <td>{h.exit_reason}</td>
                          <td className={`num ${h.realized_pnl >= 0 ? 'up' : 'dn'}`}>
                            {formatInr(h.realized_pnl)} ({h.close_pct >= 0 ? '+' : ''}
                            {h.close_pct.toFixed(1)}%)
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div>
              <h4>Orders ({state.orders.length})</h4>
              <div className="scroll" style={{ border: '1px solid var(--line)', borderRadius: 9, background: '#ffffff' }}>
                <table>
                  <thead>
                    <tr>
                      <th>Side</th>
                      <th>Purpose</th>
                      <th>Symbol</th>
                      <th>Qty</th>
                      <th>Price</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {state.orders.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="note">
                          No automated orders submitted yet.
                        </td>
                      </tr>
                    ) : (
                      state.orders.slice(0, 15).map((o) => (
                        <tr key={o.id}>
                          <td>
                            <b>{o.side}</b>
                          </td>
                          <td>{o.purpose}</td>
                          <td>{o.trading_symbol}</td>
                          <td className="num">
                            {o.filled_qty}/{o.intended_qty}
                          </td>
                          <td className="num">
                            {o.avg_fill_price
                              ? formatPrice(o.avg_fill_price)
                              : o.limit_price > 0
                                ? formatPrice(o.limit_price)
                                : 'MKT'}
                          </td>
                          <td>{o.status}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </>
      ) : (
        <p className="note">Loading NIFTY 390 Auto engine...</p>
      )}
    </section>
  );
}
