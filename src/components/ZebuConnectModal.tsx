import { useEffect, useState, type FormEvent } from 'react';

import {
  disconnectZebu,
  loginZebu,
  refreshMarketChain,
  setMarketSource,
  syncInstruments,
} from '../services/api';
import type {
  BrokerStatus,
  DataSourceMode,
  MarketSourceState,
  TradingMode,
  TradingModeState,
} from '../types/scanner';

const SOURCE_OPTIONS: readonly { mode: DataSourceMode; label: string }[] = [
  { mode: 'auto', label: 'Auto' },
  { mode: 'public', label: 'Public NSE/BSE' },
  { mode: 'zebu', label: 'Zebu MYNT' },
];

interface ZebuConnectModalProps {
  open: boolean;
  initialSection?: 'feed' | 'zebu';
  broker: BrokerStatus;
  source?: MarketSourceState;
  trading?: TradingModeState;
  onSwitchTradingMode?: (mode: TradingMode) => void;
  onClose: () => void;
  onStatusChanged: () => void;
}

export function ZebuConnectModal({
  open,
  initialSection = 'feed',
  broker,
  source,
  trading,
  onSwitchTradingMode,
  onClose,
  onStatusChanged,
}: ZebuConnectModalProps) {
  const [userId, setUserId] = useState('');
  const [password, setPassword] = useState('');
  const [factor2, setFactor2] = useState('');
  const [vendorCode, setVendorCode] = useState('');
  const [apiSecret, setApiSecret] = useState('');
  const [showZebuForm, setShowZebuForm] = useState(initialSection === 'zebu');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setShowZebuForm(initialSection === 'zebu' || source?.mode === 'zebu');
      setError(null);
      setInfo(null);
    }
  }, [open, initialSection, source?.mode]);

  if (!open) return null;

  const currentMode: DataSourceMode = source?.mode ?? 'auto';
  const isPublicMode = currentMode === 'public';
  const isPublicActive = source?.active_source === 'public_nse_bse' && !broker.connected;

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      await loginZebu({
        user_id: userId.trim() || undefined,
        password,
        factor2: factor2.trim() || undefined,
        vendor_code: vendorCode.trim() || undefined,
        api_secret: apiSecret.trim() || undefined,
        sync_instruments: false,
        start_stream: true,
      });
      setInfo('Authenticated with Zebu MYNT. Syncing symbol masters...');
      const syncRes = await syncInstruments(false);
      setInfo(`Connected to Zebu MYNT (${syncRes.synced} instruments synced).`);
      setPassword('');
      setFactor2('');
      onStatusChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Zebu login failed');
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnect = async () => {
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      await disconnectZebu();
      setInfo('Disconnected from Zebu MYNT.');
      onStatusChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Disconnect failed');
    } finally {
      setBusy(false);
    }
  };

  const handleRefreshChain = async () => {
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      const res = await refreshMarketChain(true);
      setInfo(
        `Feed refreshed: ${res.synced_instruments} contracts, ${res.hydrated_quotes} quotes updated.`
      );
      onStatusChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Feed refresh failed');
    } finally {
      setBusy(false);
    }
  };

  const handleSourceChange = async (mode: DataSourceMode) => {
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      const updated = await setMarketSource(mode);
      setShowZebuForm(mode === 'zebu');
      setInfo(
        mode === 'public'
          ? 'Public NSE/BSE feed selected — no broker login required.'
          : `Data source switched to ${updated.mode.toUpperCase()}.`
      );
      onStatusChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to switch data source');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="zebuModalTitle"
      onClick={onClose}
    >
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <h3 id="zebuModalTitle">
              {showZebuForm && !isPublicMode ? 'Zebu MYNT Broker Login' : 'Market Data Connection'}
            </h3>
            <span className="ro-badge">
              {broker.connected
                ? 'ZEBU MYNT CONNECTED'
                : isPublicActive || isPublicMode
                  ? 'PUBLIC NSE & BSE FEED · NO LOGIN REQUIRED'
                  : 'STT TRADING PORTAL'}
            </span>
          </div>
          <button
            type="button"
            className="modal-close"
            onClick={onClose}
            aria-label="Close modal"
          >
            ✕
          </button>
        </div>

        <div className="modal-source">
          <span className="modal-sub">Data Source</span>
          <div className="seg" role="group" aria-label="Market data source mode">
            {SOURCE_OPTIONS.map((opt) => (
              <button
                key={opt.mode}
                type="button"
                disabled={busy}
                aria-pressed={currentMode === opt.mode}
                onClick={() => void handleSourceChange(opt.mode)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="modal-status">
          <i className={`dot ${broker.connected || isPublicActive ? '' : 'off'}`} />
          <div>
            <b>
              {broker.connected
                ? 'Zebu MYNT Active'
                : isPublicActive || isPublicMode
                  ? 'Public NSE & BSE Feed Active'
                  : 'Not Connected'}
            </b>
            <p className="modal-sub">
              {broker.connected
                ? `${broker.user_id_masked ? `Account: ${broker.user_id_masked} · ` : ''}${broker.message}`
                : isPublicActive || isPublicMode
                  ? 'Streaming NIFTY, BANKNIFTY & SENSEX directly from public exchange endpoints. No credentials required.'
                  : broker.message}
            </p>
          </div>
        </div>

        {error ? <p className="modal-msg err">{error}</p> : null}
        {info ? <p className="modal-msg ok">{info}</p> : null}

        {broker.connected && trading && onSwitchTradingMode ? (
          <div className="modal-source">
            <span className="modal-sub">Order Execution</span>
            <div className="seg" role="group" aria-label="Order execution mode">
              {(['LIVE', 'PAPER'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  disabled={busy}
                  aria-pressed={trading.mode === m}
                  onClick={() => onSwitchTradingMode(m)}
                >
                  {m === 'LIVE' ? 'Live (Zebu)' : 'Paper'}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {broker.connected ? (
          <div className="modal-actions">
            <button
              type="button"
              className="modal-btn sec"
              disabled={busy}
              onClick={handleRefreshChain}
            >
              {busy ? 'Refreshing...' : 'Refresh Option Chain'}
            </button>
            <button
              type="button"
              className="modal-btn danger"
              disabled={busy}
              onClick={handleDisconnect}
            >
              {busy ? 'Disconnecting...' : 'Disconnect Zebu'}
            </button>
          </div>
        ) : isPublicMode || !showZebuForm ? (
          <div className="modal-actions">
            <button
              type="button"
              className="modal-btn pri"
              disabled={busy}
              onClick={handleRefreshChain}
            >
              {busy ? 'Refreshing...' : 'Refresh NSE/BSE Feed'}
            </button>
            {!isPublicMode ? (
              <button
                type="button"
                className="modal-btn sec"
                disabled={busy}
                onClick={() => setShowZebuForm(true)}
              >
                Connect Zebu MYNT
              </button>
            ) : null}
            <button type="button" className="modal-btn sec" onClick={onClose} disabled={busy}>
              Close
            </button>
          </div>
        ) : (
          <form className="modal-form" onSubmit={handleLogin}>
            <p className="modal-sub">
              Sign in with your Zebu MYNT credentials for live broker WebSocket &amp; order
              execution. Leave optional fields blank to use server defaults.
            </p>
            <label>
              User ID
              <input
                type="text"
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
                placeholder="e.g. Z12345 (optional if in .env)"
                autoComplete="username"
              />
            </label>
            <label>
              Password *
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Zebu MYNT password"
                required
                autoComplete="current-password"
              />
            </label>
            <label>
              TOTP / 2FA Code
              <input
                type="text"
                inputMode="numeric"
                value={factor2}
                onChange={(e) => setFactor2(e.target.value)}
                placeholder="6-digit TOTP (optional if configured)"
              />
            </label>
            <div className="modal-grid2">
              <label>
                Vendor Code
                <input
                  type="text"
                  value={vendorCode}
                  onChange={(e) => setVendorCode(e.target.value)}
                  placeholder="Optional (.env)"
                />
              </label>
              <label>
                API Secret
                <input
                  type="password"
                  value={apiSecret}
                  onChange={(e) => setApiSecret(e.target.value)}
                  placeholder="Optional (.env)"
                />
              </label>
            </div>
            <div className="modal-actions">
              <button type="submit" className="modal-btn pri" disabled={busy || !password}>
                {busy ? 'Connecting...' : 'Connect Zebu MYNT'}
              </button>
              <button type="button" className="modal-btn sec" onClick={onClose} disabled={busy}>
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
