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

const STATUS_BADGE_STYLE: Record<string, { bg: string; border: string }> = {
  SEARCHING: { bg: '#E8F4FD', border: '#9CC7EB' },
  WAITING_FOR_ENTRY: { bg: '#E8F4FD', border: '#9CC7EB' },
  STAGE_0: { bg: '#E6F7EE', border: '#7BC99F' },
  STAGE_1: { bg: '#FFF7E0', border: '#E6BE5A' },
  STAGE_2: { bg: '#FFEFE5', border: '#E5925C' },
  CARRY_FORWARD: { bg: '#EDF4FC', border: '#8BB8E0' },
  CLOSED_TODAY: { bg: '#EDF4FC', border: '#9CC7EB' },
  RECONCILIATION_REQUIRED: { bg: '#FDECEC', border: '#D45757' },
};

export function Nifty390AutoPanel({ open, onClose }: Nifty390AutoPanelProps) {
  const [state, setState] = useState<Auto390StateSnapshot | null>(null);
  const [baseQtyInput, setBaseQtyInput] = useState('65');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string; isPollErr?: boolean } | null>(null);
  const [activeTab, setActiveTab] = useState<'trades' | 'orders'>('trades');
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
          text:
            err instanceof Error
              ? `Connection unstable (${err.message}) — retrying automatically…`
              : 'Connection unstable — retrying automatically…',
          isPollErr: true,
        });
      }
    } finally {
      pollInFlightRef.current = false;
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    pollFailuresRef.current = 0;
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
    if (!state || state.config.execution_mode === mode) return;
    if (mode === 'LIVE') {
      const confirmed = window.confirm(
        `Switch NIFTY 390 Auto (40% Target) to LIVE REAL-MONEY execution?\n\n` +
          `Base Quantity: ${baseQtyUnits} units (${state.config.base_lots} lots)\n` +
          `Max Position (31B): ${baseQtyUnits * 31} units\n` +
          `Target: +40% | SL after Avg 2: ₹75`
      );
      if (!confirmed) return;
    }
    setBusy(true);
    setMsg(null);
    try {
      const updated = await updateAuto390Config({ execution_mode: mode });
      setState(updated);
      setMsg({ kind: 'ok', text: `Execution mode set to ${updated.config.execution_mode}.` });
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
          ? `NIFTY 390 Auto (40%) STARTED in ${updated.config.execution_mode} mode.`
          : 'NIFTY 390 Auto (40%) STOPPED.',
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
          ? 'Broker OrderBook & PositionBook reconciled cleanly.'
          : 'Reconciliation mismatch detected — check CE/PE engine cards for details.',
      });
    } catch (err) {
      setMsg({ kind: 'err', text: err instanceof Error ? err.message : 'Reconciliation failed' });
    } finally {
      setBusy(false);
    }
  };

  // Portfolio summary computed from live state (matching ₹800 dashboard)
  const todayIso = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  const ceLeg = state?.legs.CE;
  const peLeg = state?.legs.PE;
  const ceVal = ceLeg && ceLeg.avg_price ? ceLeg.avg_price * ceLeg.current_total_qty : 0;
  const peVal = peLeg && peLeg.avg_price ? peLeg.avg_price * peLeg.current_total_qty : 0;
  const totalCapitalDeployed = ceVal + peVal;
  const totalUnrealizedPnl = (ceLeg?.unrealized_pnl ?? 0) + (peLeg?.unrealized_pnl ?? 0);
  const todayHistory = (state?.history ?? []).filter((h) => h.trade_date === todayIso);
  const totalRealizedPnl = todayHistory.reduce((acc, h) => acc + (h.realized_pnl ?? 0), 0);
  const todayWins = todayHistory.filter((h) => (h.realized_pnl ?? 0) >= 0).length;
  const todayLosses = todayHistory.length - todayWins;

  const legRealizedToday = (side: 'CE' | 'PE') =>
    todayHistory.filter((h) => h.side === side).reduce((acc, h) => acc + (h.realized_pnl ?? 0), 0);

  const renderLegCard = (leg: Auto390LegState) => {
    const badgeStyle = STATUS_BADGE_STYLE[leg.status] ?? { bg: '#F2F8FD', border: '#C7DFF2' };
    const posValue = leg.avg_price !== null ? leg.avg_price * leg.current_total_qty : 0;
    const bookedToday = legRealizedToday(leg.side);
    const activeGroup = leg.active_entry_group_id || leg.active_target_group_id;

    return (
      <div
        key={leg.side}
        style={{
          background: '#FAFDFF',
          border: '1px solid #C9E1F4',
          borderRadius: 12,
          padding: 14,
          color: '#000000',
        }}
      >
        <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
          <div className="row" style={{ gap: 8 }}>
            <b style={{ fontSize: 15 }}>NIFTY {leg.side} Engine</b>
            {leg.selected_expiry ? (
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 600,
                  padding: '2px 8px',
                  borderRadius: 999,
                  background: '#EAF4FC',
                  border: '1px solid #C2DDF2',
                }}
              >
                Exp 2: {formatShortDate(leg.selected_expiry)}
              </span>
            ) : null}
          </div>
          <span
            style={{
              fontSize: 11,
              fontWeight: 700,
              padding: '3px 9px',
              borderRadius: 999,
              background: badgeStyle.bg,
              border: `1px solid ${badgeStyle.border}`,
              color: '#000000',
            }}
          >
            {leg.status}
          </span>
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
            gap: 8,
            fontSize: 12,
          }}
        >
          <div>
            <span className="note">Strike</span>
            <div className="num" style={{ fontWeight: 700 }}>
              {leg.trading_symbol ?? 'Searching ₹390'}
            </div>
            <div className="note num">{leg.strike ? `${leg.strike} ${leg.side}` : '—'}</div>
          </div>
          <div>
            <span className="note">Premium</span>
            <div className="num" style={{ fontWeight: 700, fontSize: 14 }}>
              {leg.current_premium !== null ? `₹${formatPrice(leg.current_premium)}` : '—'}
            </div>
            <div className="note num">
              Entry: {leg.entry_price !== null ? `₹${formatPrice(leg.entry_price)}` : '—'}
            </div>
          </div>
          <div>
            <span className="note">Target / SL</span>
            <div className="num" style={{ fontWeight: 700 }}>
              Target:{' '}
              {leg.executable_target !== null ? `₹${formatPrice(leg.executable_target)}` : '—'}
            </div>
            <div className="note num">
              SL:{' '}
              <b>
                {leg.stop_loss_active
                  ? `ACTIVE @ ₹${formatPrice(leg.stop_loss_price)}`
                  : 'Inactive (Stage 2 only)'}
              </b>
            </div>
          </div>

          <div>
            <span className="note">Lots (Qty)</span>
            <div className="num" style={{ fontWeight: 700 }}>
              {leg.current_total_lots} ({leg.current_total_qty})
            </div>
            <div className="note num">Base: {leg.base_lots * leg.lot_size}</div>
          </div>
          <div>
            <span className="note">Stage</span>
            <div style={{ fontWeight: 700 }}>Stage {leg.averaging_stage} / 2</div>
            <div className="note">
              Avg 1: {leg.averaging_stage >= 1 ? 'Done' : 'Pending'} · Avg 2:{' '}
              {leg.averaging_stage >= 2 ? 'Done' : 'Pending'}
            </div>
          </div>
          <div>
            <span className="note">Avg Price</span>
            <div className="num" style={{ fontWeight: 700 }}>
              {leg.avg_price !== null ? `₹${formatPrice(leg.avg_price)}` : '—'}
            </div>
            <div className="note num">Val: {formatInr(posValue)}</div>
          </div>
        </div>

        <div
          className="row"
          style={{
            justifyContent: 'space-between',
            marginTop: 10,
            paddingTop: 8,
            borderTop: '1px solid #DFEFFB',
            fontSize: 12,
          }}
        >
          <span>
            Trade P&amp;L:{' '}
            <b className={`num ${leg.unrealized_pnl >= 0 ? 'up' : 'dn'}`}>
              {formatInr(leg.unrealized_pnl)}
            </b>
          </span>
          <span>
            Booked P&amp;L Today:{' '}
            <b className={`num ${bookedToday >= 0 ? 'up' : 'dn'}`}>{formatInr(bookedToday)}</b>
          </span>
          {activeGroup ? <span className="note num">Order Group: {activeGroup}</span> : null}
        </div>

        {leg.locked_until_next_day ? (
          <div className="note" style={{ marginTop: 6, color: '#000000' }}>
            Locked for remainder of {leg.locked_until_next_day} — resumes 9:15 AM next trading day.
          </div>
        ) : null}
        {leg.reconciliation_note ? (
          <div
            style={{
              marginTop: 8,
              padding: '6px 8px',
              borderRadius: 8,
              background: '#FDECEC',
              border: '1px solid #E08C8C',
              fontSize: 12,
              color: '#000000',
            }}
          >
            <b>Reconciliation Warning:</b> {leg.reconciliation_note}
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <section
      className="card"
      style={{
        marginBottom: 14,
        background: '#F5FAFE',
        border: '1px solid #BDD9F0',
        color: '#000000',
      }}
    >
      <div className="row" style={{ justifyContent: 'space-between', marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
        <div className="row" style={{ gap: 8 }}>
          <h3 style={{ margin: 0 }}>NIFTY 390 Auto — 40% Target</h3>
          <span className="badge">
            {state?.config.enabled
              ? `RUNNING · ${state.config.execution_mode}`
              : `STOPPED · ${state?.config.execution_mode ?? 'PAPER'}`}
          </span>
        </div>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <span className="note">
            Broker: <b>{state?.broker_connected ? 'Connected' : 'Disconnected'}</b>
          </span>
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

      {msg ? (
        <div
          style={{
            marginBottom: 10,
            padding: '8px 12px',
            borderRadius: 8,
            background: msg.kind === 'ok' ? '#E6F7EE' : '#FDECEC',
            border: `1px solid ${msg.kind === 'ok' ? '#7BC99F' : '#E08C8C'}`,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: 13,
            color: '#000000',
          }}
        >
          <span>{msg.text}</span>
          <button
            type="button"
            className="ghost"
            style={{ minHeight: 24, padding: '0 8px', fontSize: 12 }}
            onClick={() => setMsg(null)}
          >
            ×
          </button>
        </div>
      ) : null}

      {state ? (
        <StrategyAccountBox
          strategyLabel="NIFTY 390 (40%)"
          connected={state.broker_connected}
          maskedUserId={state.broker_user_id_masked}
          busy={busy}
          onConnect={handleConnectAccount}
          onUseMainAccount={handleUseMainAccount}
          onDisconnect={handleDisconnectAccount}
        />
      ) : null}

      {/* Controls Bar */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 10,
          alignItems: 'center',
          padding: 12,
          borderRadius: 10,
          background: '#FFFFFF',
          border: '1px solid #CFE3F4',
          marginBottom: 12,
        }}
      >
        <div className="row" style={{ gap: 8 }}>
          <span className="note">Mode:</span>
          <div className="chips">
            {(['PAPER', 'LIVE'] as const).map((m) => (
              <button
                key={m}
                type="button"
                disabled={busy || !state}
                aria-pressed={state?.config.execution_mode === m}
                onClick={() => void handleModeChange(m)}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        <div className="row" style={{ gap: 6, fontSize: 12 }}>
          <label htmlFor="a390Base" style={{ fontWeight: 600 }}>
            Base Qty (units, lot={lotSize}):
          </label>
          <input
            id="a390Base"
            type="number"
            step={lotSize}
            min={lotSize}
            value={baseQtyInput}
            onChange={(e) => setBaseQtyInput(e.target.value)}
            style={{ width: 84, padding: '5px 8px', borderRadius: 6, border: '1px solid #BBD7EE' }}
          />
          <button
            type="button"
            className="x"
            disabled={busy}
            onClick={() => void handleSaveBaseQty()}
          >
            Save
          </button>
        </div>

        {state ? (
          <div className="note num" style={{ fontSize: 12 }}>
            1B: <b>{baseQtyUnits}</b> · 5B: <b>{baseQtyUnits * 5}</b> · 25B:{' '}
            <b>{baseQtyUnits * 25}</b> · Max 31B: <b>{baseQtyUnits * 31}</b>
          </div>
        ) : null}
      </div>

      {/* Portfolio Summary */}
      {state ? (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
            gap: 8,
            marginBottom: 12,
          }}
        >
          <div className="pos" style={{ background: '#FFFFFF', margin: 0 }}>
            <span className="note">Capital Deployed</span>
            <div className="num" style={{ fontSize: 16, fontWeight: 700 }}>
              {formatInr(totalCapitalDeployed)}
            </div>
          </div>
          <div className="pos" style={{ background: '#FFFFFF', margin: 0 }}>
            <span className="note">Unrealized P&amp;L</span>
            <div
              className={`num ${totalUnrealizedPnl >= 0 ? 'up' : 'dn'}`}
              style={{ fontSize: 16, fontWeight: 700 }}
            >
              {formatInr(totalUnrealizedPnl)}
            </div>
          </div>
          <div className="pos" style={{ background: '#FFFFFF', margin: 0 }}>
            <span className="note">Realized P&amp;L</span>
            <div
              className={`num ${totalRealizedPnl >= 0 ? 'up' : 'dn'}`}
              style={{ fontSize: 16, fontWeight: 700 }}
            >
              {formatInr(totalRealizedPnl)}
            </div>
          </div>
          <div className="pos" style={{ background: '#FFFFFF', margin: 0 }}>
            <span className="note">Today W / L</span>
            <div className="num" style={{ fontSize: 16, fontWeight: 700 }}>
              {todayWins}W / {todayLosses}L ({todayHistory.length})
            </div>
          </div>
        </div>
      ) : null}

      {/* Independent CE & PE Engine Cards */}
      {state ? (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))',
            gap: 12,
            marginBottom: 12,
          }}
        >
          {renderLegCard(state.legs.CE)}
          {renderLegCard(state.legs.PE)}
        </div>
      ) : null}

      {/* Tabs: Trade History / Orders */}
      {state ? (
        <div style={{ background: '#FFFFFF', border: '1px solid #CFE3F4', borderRadius: 10, padding: 10 }}>
          <div className="row" style={{ gap: 8, marginBottom: 8 }}>
            <button
              type="button"
              className="ghost"
              style={{
                minHeight: 30,
                padding: '4px 12px',
                fontSize: 12,
                fontWeight: 700,
                background: activeTab === 'trades' ? '#E3F2FD' : undefined,
              }}
              onClick={() => setActiveTab('trades')}
            >
              Trade History ({state.history.length})
            </button>
            <button
              type="button"
              className="ghost"
              style={{
                minHeight: 30,
                padding: '4px 12px',
                fontSize: 12,
                fontWeight: 700,
                background: activeTab === 'orders' ? '#E3F2FD' : undefined,
              }}
              onClick={() => setActiveTab('orders')}
            >
              Orders ({state.orders.length})
            </button>
          </div>

          <div className="scroll" style={{ maxHeight: 220 }}>
            {activeTab === 'trades' ? (
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Side</th>
                    <th>Contract</th>
                    <th>Qty</th>
                    <th>Avg Entry</th>
                    <th>Exit</th>
                    <th>P&amp;L</th>
                    <th>Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {state.history.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="note">
                        No completed NIFTY 390 (40%) trades yet.
                      </td>
                    </tr>
                  ) : (
                    state.history.map((h) => (
                      <tr key={h.id}>
                        <td className="num">{h.trade_date}</td>
                        <td>
                          <b>{h.side}</b>
                        </td>
                        <td className="num">{h.trading_symbol}</td>
                        <td className="num">{h.total_qty_units}</td>
                        <td className="num">₹{formatPrice(h.avg_entry_price)}</td>
                        <td className="num">₹{formatPrice(h.exit_price)}</td>
                        <td className={`num ${h.realized_pnl >= 0 ? 'up' : 'dn'}`}>
                          <b>{formatInr(h.realized_pnl)}</b> ({h.close_pct >= 0 ? '+' : ''}
                          {h.close_pct.toFixed(1)}%)
                        </td>
                        <td>{h.exit_reason}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Side</th>
                    <th>Purpose</th>
                    <th>Contract</th>
                    <th>Type</th>
                    <th>Qty (Fill/Req)</th>
                    <th>Price</th>
                    <th>Fill Avg</th>
                    <th>Status</th>
                    <th>Broker ID</th>
                  </tr>
                </thead>
                <tbody>
                  {state.orders.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="note">
                        No NIFTY 390 (40%) orders submitted yet.
                      </td>
                    </tr>
                  ) : (
                    state.orders.map((o) => (
                      <tr key={o.id}>
                        <td>
                          <b>{o.side}</b>
                        </td>
                        <td>{o.purpose}</td>
                        <td className="num">{o.trading_symbol}</td>
                        <td>
                          {o.trantype} {o.order_type}
                        </td>
                        <td className="num">
                          {o.filled_qty}/{o.intended_qty}
                        </td>
                        <td className="num">
                          {o.limit_price > 0 ? `₹${formatPrice(o.limit_price)}` : 'MKT'}
                        </td>
                        <td className="num">
                          {o.avg_fill_price !== null ? `₹${formatPrice(o.avg_fill_price)}` : '—'}
                        </td>
                        <td>
                          <b>{o.status}</b>
                          {o.rejection_reason && o.rejection_reason.trim()
                            ? ` (${o.rejection_reason.trim()})`
                            : ''}
                        </td>
                        <td className="num">{o.broker_order_id ?? '—'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}
          </div>
        </div>
      ) : null}
    </section>
  );
}
