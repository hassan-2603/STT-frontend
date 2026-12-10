import { useEffect, useRef, useState } from 'react';

import {
  connectN390800Account,
  disconnectN390800Account,
  emergencyFlattenN390800,
  fetchN390800State,
  reconcileN390800,
  setN390800KillSwitch,
  startN390800,
  stopN390800,
  updateN390800Config,
  useMainAccountN390800,
  type StrategyAccountConnectPayload,
} from '../services/api';
import { formatInr, formatPrice, formatShortDate } from '../services/format';
import type { N390800LegState, N390800StateSnapshot, TradingMode } from '../types/scanner';
import { StrategyAccountBox } from './StrategyAccountBox';

interface Nifty390800DashboardProps {
  open: boolean;
  onClose: () => void;
}

const STATUS_BADGE_STYLE: Record<string, { bg: string; border: string }> = {
  WAITING_FOR_ENTRY: { bg: '#E8F4FD', border: '#9CC7EB' },
  POSITION_OPEN: { bg: '#E6F7EE', border: '#7BC99F' },
  AVERAGE_1_COMPLETED: { bg: '#FFF7E0', border: '#E6BE5A' },
  AVERAGE_2_COMPLETED: { bg: '#FFEFE5', border: '#E5925C' },
  CARRY_FORWARD: { bg: '#EDF4FC', border: '#8BB8E0' },
  STOPPED_OUT: { bg: '#FDECEC', border: '#E08C8C' },
  RECONCILIATION_REQUIRED: { bg: '#FDECEC', border: '#D45757' },
  ERROR_SAFE_MODE: { bg: '#FDECEC', border: '#D45757' },
};

export function Nifty390800Dashboard({ open, onClose }: Nifty390800DashboardProps) {
  const [state, setState] = useState<N390800StateSnapshot | null>(null);
  const [baseQtyInput, setBaseQtyInput] = useState('65');
  const [maxExpInput, setMaxExpInput] = useState('5000000');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string; isPollErr?: boolean } | null>(null);
  const [activeTab, setActiveTab] = useState<'trades' | 'orders' | 'events'>('trades');
  const pollFailuresRef = useRef(0);
  const pollInFlightRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    let first = true;
    pollFailuresRef.current = 0;
    const sync = async () => {
      if (pollInFlightRef.current) return;
      pollInFlightRef.current = true;
      try {
        const next = await fetchN390800State();
        pollFailuresRef.current = 0;
        setState(next);
        setNotice((prev) => (prev?.isPollErr ? null : prev));
        if (first) {
          setBaseQtyInput(String(next.config.base_quantity));
          setMaxExpInput(String(Math.round(next.config.max_capital_exposure)));
          first = false;
        }
      } catch (err) {
        pollFailuresRef.current += 1;
        if (pollFailuresRef.current >= 3) {
          setNotice({
            kind: 'err',
            text: err instanceof Error ? `Connection unstable (${err.message}) — retrying automatically…` : 'Connection unstable — retrying automatically…',
            isPollErr: true,
          });
        }
      } finally {
        pollInFlightRef.current = false;
      }
    };
    void sync();
    const id = window.setInterval(() => {
      if (document.visibilityState === 'visible') void sync();
    }, 2000);
    return () => window.clearInterval(id);
  }, [open]);

  if (!open) return null;

  const cfg = state?.config;
  const lotSize = cfg?.verified_lot_size ?? 65;

  const handleSaveConfig = async () => {
    const qty = Math.round(Number(baseQtyInput));
    const maxExp = Number(maxExpInput);
    if (!Number.isFinite(qty) || qty <= 0) {
      setNotice({ kind: 'err', text: 'Base quantity must be a positive integer.' });
      return;
    }
    if (qty % lotSize !== 0) {
      setNotice({
        kind: 'err',
        text: `Base quantity ${qty} must be an exact multiple of verified NIFTY lot size (${lotSize}).`,
      });
      return;
    }
    setBusy(true);
    try {
      const next = await updateN390800Config({
        base_quantity: qty,
        max_capital_exposure: Number.isFinite(maxExp) && maxExp >= 1000 ? maxExp : undefined,
      });
      setState(next);
      setBaseQtyInput(String(next.config.base_quantity));
      setMaxExpInput(String(Math.round(next.config.max_capital_exposure)));
      setNotice({
        kind: 'ok',
        text: `Saved Base Qty ${next.config.base_quantity} (${next.config.base_quantity / lotSize} lots) · 1B=${next.config.stage_quantities.initial}, 5B=${next.config.stage_quantities.average_1}, 25B=${next.config.stage_quantities.average_2}, Max=${next.config.stage_quantities.total} units.`,
      });
    } catch (err) {
      setNotice({ kind: 'err', text: err instanceof Error ? err.message : 'Config update failed' });
    } finally {
      setBusy(false);
    }
  };

  const handleSwitchMode = async (mode: TradingMode) => {
    if (!cfg || cfg.execution_mode === mode) return;
    if (mode === 'LIVE') {
      const ok = window.confirm(
        `Switch NIFTY 390 -> 800 strategy to LIVE REAL-MONEY execution?\n\n` +
          `Base Quantity: ${cfg.base_quantity} units (${cfg.base_quantity / lotSize} lots)\n` +
          `Max Position (31B): ${cfg.stage_quantities.total} units\n` +
          `Max Capital Exposure: ${formatInr(cfg.max_capital_exposure)}\n` +
          `Target: Fixed ₹800 | SL after Avg 2: ₹75\n\n` +
          `Paper positions will NOT transfer into LIVE mode.`
      );
      if (!ok) return;
    }
    setBusy(true);
    try {
      const next = await updateN390800Config({ execution_mode: mode });
      setState(next);
      setNotice({ kind: 'ok', text: `Execution mode set to ${next.config.execution_mode}.` });
    } catch (err) {
      setNotice({ kind: 'err', text: err instanceof Error ? err.message : 'Mode switch failed' });
    } finally {
      setBusy(false);
    }
  };

  const handleToggleRun = async () => {
    if (!cfg) return;
    setBusy(true);
    try {
      const next = cfg.enabled ? await stopN390800() : await startN390800();
      setState(next);
      setNotice({
        kind: 'ok',
        text: next.config.enabled
          ? `NIFTY 390 -> 800 STARTED in ${next.config.execution_mode} mode.`
          : 'NIFTY 390 -> 800 STOPPED.',
      });
    } catch (err) {
      setNotice({ kind: 'err', text: err instanceof Error ? err.message : 'Start/Stop failed' });
    } finally {
      setBusy(false);
    }
  };

  const handleKillSwitch = async () => {
    if (!cfg) return;
    const activating = !cfg.kill_switch_active;
    if (activating) {
      const ok = window.confirm(
        'ACTIVATE EMERGENCY KILL SWITCH?\n\nThis will immediately stop both CE and PE engines, cancel pending entry/averaging orders, and block all new entries until manually reset.'
      );
      if (!ok) return;
    }
    setBusy(true);
    try {
      const res = await setN390800KillSwitch(activating);
      setState(res.state);
      setNotice({
        kind: activating ? 'err' : 'ok',
        text: activating
          ? 'EMERGENCY KILL SWITCH ACTIVATED. Pending orders cancelled and engines halted.'
          : 'Kill switch reset. Engine remains STOPPED until you press Start.',
      });
    } catch (err) {
      setNotice({ kind: 'err', text: err instanceof Error ? err.message : 'Kill switch failed' });
    } finally {
      setBusy(false);
    }
  };

  const handleEmergencyFlatten = async () => {
    const ok = window.confirm(
      'EMERGENCY FLATTEN ALL OPEN POSITIONS?\n\nThis will immediately submit MARKET SELL orders to close ALL open NIFTY 390 -> 800 CE and PE positions and halt the strategy.'
    );
    if (!ok) return;
    setBusy(true);
    try {
      const res = await emergencyFlattenN390800();
      setState(res.state);
      setNotice({
        kind: 'ok',
        text: `Emergency flatten executed (${JSON.stringify(res.result.results ?? res.result)}).`,
      });
    } catch (err) {
      setNotice({ kind: 'err', text: err instanceof Error ? err.message : 'Flatten failed' });
    } finally {
      setBusy(false);
    }
  };

  const handleConnectAccount = async (payload: StrategyAccountConnectPayload) => {
    setBusy(true);
    try {
      const res = await connectN390800Account(payload);
      setState(res.state);
      setNotice({
        kind: 'ok',
        text: `Connected dedicated Zebu account (${res.state.broker_user_id_masked ?? 'OK'}) for NIFTY 390 (₹800).`,
      });
    } catch (err) {
      setNotice({ kind: 'err', text: err instanceof Error ? err.message : 'Account connection failed' });
      throw err;
    } finally {
      setBusy(false);
    }
  };

  const handleUseMainAccount = async () => {
    setBusy(true);
    try {
      const res = await useMainAccountN390800();
      setState(res.state);
      setNotice({
        kind: 'ok',
        text: `Linked NIFTY 390 (₹800) to main website Zebu account (${res.state.broker_user_id_masked ?? 'OK'}).`,
      });
    } catch (err) {
      setNotice({ kind: 'err', text: err instanceof Error ? err.message : 'Failed to link main account' });
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnectAccount = async () => {
    setBusy(true);
    try {
      const res = await disconnectN390800Account();
      setState(res.state);
      setNotice({ kind: 'ok', text: 'Disconnected dedicated Zebu account for NIFTY 390 (₹800).' });
    } catch (err) {
      setNotice({ kind: 'err', text: err instanceof Error ? err.message : 'Disconnect failed' });
    } finally {
      setBusy(false);
    }
  };

  const handleReconcile = async () => {
    setBusy(true);
    try {
      const res = await reconcileN390800();
      setState(res.state);
      const reconciled = Boolean(res.reconciliation.reconciled);
      setNotice({
        kind: reconciled ? 'ok' : 'err',
        text: reconciled
          ? 'Broker OrderBook & PositionBook reconciled cleanly.'
          : 'Reconciliation mismatch detected — check CE/PE engine cards for details.',
      });
    } catch (err) {
      setNotice({ kind: 'err', text: err instanceof Error ? err.message : 'Reconciliation failed' });
    } finally {
      setBusy(false);
    }
  };

  const renderLegCard = (leg: N390800LegState) => {
    const badgeStyle = STATUS_BADGE_STYLE[leg.status] ?? { bg: '#F2F8FD', border: '#C7DFF2' };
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
              Target: ₹{formatPrice(leg.target_price)}
            </div>
            <div className="note num">
              SL:{' '}
              <b>{leg.stop_loss_eligible ? `ACTIVE @ ₹${formatPrice(leg.stop_loss_price)}` : 'Inactive (Stage 2 only)'}</b>
            </div>
          </div>

          <div>
            <span className="note">Lots (Qty)</span>
            <div className="num" style={{ fontWeight: 700 }}>
              {Math.round(leg.total_filled_qty / lotSize)} ({leg.total_filled_qty})
            </div>
            <div className="note num">Initial: {leg.initial_filled_qty}</div>
          </div>
          <div>
            <span className="note">Stage</span>
            <div style={{ fontWeight: 700 }}>
              Stage {leg.second_avg_done ? 2 : leg.first_avg_done ? 1 : 0} / 2
            </div>
            <div className="note">
              Avg 1: {leg.first_avg_done ? 'Done' : 'Pending'} · Avg 2: {leg.second_avg_done ? 'Done' : 'Pending'}
            </div>
          </div>
          <div>
            <span className="note">Avg Price</span>
            <div className="num" style={{ fontWeight: 700 }}>
              {leg.weighted_avg_price !== null ? `₹${formatPrice(leg.weighted_avg_price)}` : '—'}
            </div>
            <div className="note num">Val: {formatInr(leg.open_position_value)}</div>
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
            <b className={`num ${leg.realized_pnl_today >= 0 ? 'up' : 'dn'}`}>
              {formatInr(leg.realized_pnl_today)}
            </b>
          </span>
          {leg.pending_order_group ? (
            <span className="note num">Order Group: {leg.pending_order_group}</span>
          ) : null}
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
          <h3 style={{ margin: 0 }}>NIFTY 390 Auto — ₹800 Target</h3>
          <span className="badge">
            {cfg?.enabled ? `RUNNING · ${cfg.execution_mode}` : `STOPPED · ${cfg?.execution_mode ?? 'PAPER'}`}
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
            className={cfg?.enabled ? 'x' : 'pri'}
            style={{ minHeight: 32, padding: '5px 14px' }}
            disabled={busy || !cfg}
            onClick={() => void handleToggleRun()}
          >
            {cfg?.enabled ? 'Stop Automation' : 'Start Automation'}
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

      {notice ? (
        <div
          style={{
            marginBottom: 10,
            padding: '8px 12px',
            borderRadius: 8,
            background: notice.kind === 'ok' ? '#E6F7EE' : '#FDECEC',
            border: `1px solid ${notice.kind === 'ok' ? '#7BC99F' : '#E08C8C'}`,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: 13,
            color: '#000000',
          }}
        >
          <span>{notice.text}</span>
          <button
            type="button"
            className="ghost"
            style={{ minHeight: 24, padding: '0 8px', fontSize: 12 }}
            onClick={() => setNotice(null)}
          >
            ×
          </button>
        </div>
      ) : null}

      {state ? (
        <StrategyAccountBox
          strategyLabel="NIFTY 390 (₹800)"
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
                disabled={busy || !cfg}
                aria-pressed={cfg?.execution_mode === m}
                onClick={() => void handleSwitchMode(m)}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        <div className="row" style={{ gap: 6, fontSize: 12 }}>
          <label htmlFor="n390800-base-qty" style={{ fontWeight: 600 }}>
            Base Qty (units, lot={lotSize}):
          </label>
          <input
            id="n390800-base-qty"
            type="number"
            step={lotSize}
            min={lotSize}
            value={baseQtyInput}
            onChange={(e) => setBaseQtyInput(e.target.value)}
            style={{ width: 84, padding: '5px 8px', borderRadius: 6, border: '1px solid #BBD7EE' }}
          />
          <label htmlFor="n390800-max-exp" style={{ fontWeight: 600 }}>
            Max Exposure ₹:
          </label>
          <input
            id="n390800-max-exp"
            type="number"
            step={50000}
            min={1000}
            value={maxExpInput}
            onChange={(e) => setMaxExpInput(e.target.value)}
            style={{ width: 110, padding: '5px 8px', borderRadius: 6, border: '1px solid #BBD7EE' }}
          />
          <button
            type="button"
            className="x"
            disabled={busy}
            onClick={() => void handleSaveConfig()}
          >
            Save
          </button>
        </div>

        {cfg ? (
          <div className="note num" style={{ fontSize: 12 }}>
            1B: <b>{cfg.stage_quantities.initial}</b> · 5B: <b>{cfg.stage_quantities.average_1}</b> · 25B:{' '}
            <b>{cfg.stage_quantities.average_2}</b> · Max 31B: <b>{cfg.stage_quantities.total}</b>
          </div>
        ) : null}

        <div className="row" style={{ marginLeft: 'auto', gap: 8 }}>
          <button
            type="button"
            disabled={busy || !cfg}
            onClick={() => void handleKillSwitch()}
            style={{
              minHeight: 34,
              padding: '6px 12px',
              borderRadius: 8,
              fontWeight: 700,
              fontSize: 12,
              cursor: 'pointer',
              background: cfg?.kill_switch_active ? '#D93838' : '#FFF1F1',
              border: '1px solid #D93838',
              color: cfg?.kill_switch_active ? '#FFFFFF' : '#000000',
            }}
          >
            {cfg?.kill_switch_active ? 'KILL SWITCH ACTIVE (Reset)' : 'Emergency Kill Switch'}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleEmergencyFlatten()}
            style={{
              minHeight: 34,
              padding: '6px 12px',
              borderRadius: 8,
              fontWeight: 700,
              fontSize: 12,
              cursor: 'pointer',
              background: '#FFF4E5',
              border: '1px solid #D9822B',
              color: '#000000',
            }}
          >
            Emergency Flatten All
          </button>
        </div>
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
              {formatInr(state.summary.total_capital_deployed)}
            </div>
          </div>
          <div className="pos" style={{ background: '#FFFFFF', margin: 0 }}>
            <span className="note">Unrealized P&amp;L</span>
            <div className={`num ${state.summary.total_unrealized_pnl >= 0 ? 'up' : 'dn'}`} style={{ fontSize: 16, fontWeight: 700 }}>
              {formatInr(state.summary.total_unrealized_pnl)}
            </div>
          </div>
          <div className="pos" style={{ background: '#FFFFFF', margin: 0 }}>
            <span className="note">Realized Gross P&amp;L</span>
            <div className={`num ${state.summary.total_realized_gross_pnl >= 0 ? 'up' : 'dn'}`} style={{ fontSize: 16, fontWeight: 700 }}>
              {formatInr(state.summary.total_realized_gross_pnl)}
            </div>
          </div>
          <div className="pos" style={{ background: '#FFFFFF', margin: 0 }}>
            <span className="note">Est. Charges (STT/GST/Brk)</span>
            <div className="num" style={{ fontSize: 16, fontWeight: 700 }}>
              {formatInr(state.summary.total_estimated_charges)}
            </div>
          </div>
          <div className="pos" style={{ background: '#FFFFFF', margin: 0 }}>
            <span className="note">Realized Net P&amp;L</span>
            <div className={`num ${state.summary.total_realized_net_pnl >= 0 ? 'up' : 'dn'}`} style={{ fontSize: 16, fontWeight: 700 }}>
              {formatInr(state.summary.total_realized_net_pnl)}
            </div>
          </div>
          <div className="pos" style={{ background: '#FFFFFF', margin: 0 }}>
            <span className="note">Today W / L</span>
            <div className="num" style={{ fontSize: 16, fontWeight: 700 }}>
              {state.summary.today_wins}W / {state.summary.today_losses}L ({state.summary.today_trades})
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

      {/* Tabs: Completed Trades / Orders / Event Audit Log */}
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
            <button
              type="button"
              className="ghost"
              style={{
                minHeight: 30,
                padding: '4px 12px',
                fontSize: 12,
                fontWeight: 700,
                background: activeTab === 'events' ? '#E3F2FD' : undefined,
              }}
              onClick={() => setActiveTab('events')}
            >
              Audit Log ({state.events.length})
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
                    <th>Gross P&amp;L</th>
                    <th>Charges</th>
                    <th>Net P&amp;L</th>
                    <th>Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {state.history.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="note">
                        No completed NIFTY 390 → 800 trades yet.
                      </td>
                    </tr>
                  ) : (
                    state.history.map((h) => (
                      <tr key={h.id}>
                        <td className="num">{h.trade_date}</td>
                        <td><b>{h.side}</b></td>
                        <td className="num">{h.trading_symbol}</td>
                        <td className="num">{h.total_qty}</td>
                        <td className="num">₹{formatPrice(h.weighted_avg_entry)}</td>
                        <td className="num">₹{formatPrice(h.exit_price)}</td>
                        <td className={`num ${h.gross_pnl >= 0 ? 'up' : 'dn'}`}>{formatInr(h.gross_pnl)}</td>
                        <td className="num">{formatInr(h.estimated_charges)}</td>
                        <td className={`num ${h.net_pnl >= 0 ? 'up' : 'dn'}`}><b>{formatInr(h.net_pnl)}</b></td>
                        <td>{h.exit_reason}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            ) : activeTab === 'orders' ? (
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
                        No NIFTY 390 → 800 orders submitted yet.
                      </td>
                    </tr>
                  ) : (
                    state.orders.map((o) => (
                      <tr key={o.id}>
                        <td><b>{o.side}</b></td>
                        <td>{o.purpose}</td>
                        <td className="num">{o.trading_symbol}</td>
                        <td>{o.trantype} {o.order_type}</td>
                        <td className="num">{o.filled_qty}/{o.requested_qty}</td>
                        <td className="num">₹{formatPrice(o.requested_price)}</td>
                        <td className="num">{o.avg_fill_price !== null ? `₹${formatPrice(o.avg_fill_price)}` : '—'}</td>
                        <td><b>{o.status}</b>{o.rejection_reason ? ` (${o.rejection_reason})` : ''}</td>
                        <td className="num">{o.broker_order_id ?? '—'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Side</th>
                    <th>State</th>
                    <th>Trigger</th>
                    <th>Action</th>
                    <th>Exec</th>
                    <th>Result</th>
                  </tr>
                </thead>
                <tbody>
                  {state.events.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="note">
                        No audit events recorded yet.
                      </td>
                    </tr>
                  ) : (
                    state.events.map((e) => (
                      <tr key={e.id}>
                        <td className="num">{e.ts.replace('T', ' ').slice(0, 19)}</td>
                        <td><b>{e.side}</b></td>
                        <td>{e.state}</td>
                        <td>{e.trigger_condition}</td>
                        <td>{e.action}{e.error_detail ? ` · ${e.error_detail}` : ''}</td>
                        <td className="num">{e.actual_execution ?? '—'}</td>
                        <td><b>{e.result}</b></td>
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
