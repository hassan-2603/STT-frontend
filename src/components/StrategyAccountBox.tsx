import { useState } from 'react';

import type { StrategyAccountConnectPayload } from '../services/api';

interface StrategyAccountBoxProps {
  strategyLabel: string;
  connected: boolean;
  maskedUserId?: string | null;
  busy: boolean;
  onConnect: (payload: StrategyAccountConnectPayload) => Promise<void>;
  onUseMainAccount: () => Promise<void>;
  onDisconnect: () => Promise<void>;
}

export function StrategyAccountBox({
  strategyLabel,
  connected,
  maskedUserId,
  busy,
  onConnect,
  onUseMainAccount,
  onDisconnect,
}: StrategyAccountBoxProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [userId, setUserId] = useState('');
  const [password, setPassword] = useState('');
  const [apiSecret, setApiSecret] = useState('');
  const [factor2, setFactor2] = useState('');
  const [vendorCode, setVendorCode] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await onConnect({
        user_id: userId.trim(),
        password,
        api_secret: apiSecret.trim(),
        factor2: factor2.trim(),
        vendor_code: vendorCode.trim(),
      });
      setPassword('');
      setFactor2('');
      setFormOpen(false);
    } catch {
      // Error banner is displayed by the parent dashboard
    }
  };

  return (
    <div
      style={{
        padding: '10px 12px',
        borderRadius: 10,
        background: '#FFFFFF',
        border: '1px solid #CFE3F4',
        marginBottom: 10,
        color: '#000000',
      }}
    >
      <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
        <div className="row" style={{ gap: 8, fontSize: 13 }}>
          <span>
            <b>{strategyLabel} Account:</b>{' '}
            {connected ? (
              <span className="up" style={{ fontWeight: 700 }}>
                Connected{maskedUserId ? ` (${maskedUserId})` : ''}
              </span>
            ) : (
              <span className="dn" style={{ fontWeight: 700 }}>
                Disconnected
              </span>
            )}
          </span>
          <span className="note" style={{ fontSize: 12 }}>
            (Trades strictly in this account only)
          </span>
        </div>

        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="ghost"
            style={{ minHeight: 30, padding: '4px 10px', fontSize: 12, fontWeight: 600 }}
            disabled={busy}
            onClick={() => void onUseMainAccount()}
          >
            Use Main Website Account
          </button>
          {connected ? (
            <>
              <button
                type="button"
                className="ghost"
                style={{ minHeight: 30, padding: '4px 10px', fontSize: 12, fontWeight: 600 }}
                disabled={busy}
                onClick={() => setFormOpen((v) => !v)}
              >
                {formOpen ? 'Cancel' : 'Change Account'}
              </button>
              <button
                type="button"
                className="x"
                style={{ minHeight: 30, padding: '4px 10px', fontSize: 12 }}
                disabled={busy}
                onClick={() => void onDisconnect()}
              >
                Disconnect Account
              </button>
            </>
          ) : (
            <button
              type="button"
              className="pri"
              style={{ minHeight: 30, padding: '4px 12px', fontSize: 12 }}
              disabled={busy}
              onClick={() => setFormOpen((v) => !v)}
            >
              {formOpen ? 'Cancel' : 'Connect Account'}
            </button>
          )}
        </div>
      </div>

      {formOpen ? (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          style={{
            marginTop: 10,
            paddingTop: 10,
            borderTop: '1px solid #E1EFFA',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
            gap: 8,
            alignItems: 'end',
          }}
        >
          <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 600 }}>
            Client ID
            <input
              type="text"
              required
              placeholder="e.g. Z12345"
              value={userId}
              onChange={(e) => setUserId(e.target.value)}
              style={{ padding: '6px 8px', borderRadius: 6, border: '1px solid #BBD7EE' }}
            />
          </label>
          <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 600 }}>
            Password
            <input
              type="password"
              required
              placeholder="MYNT password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              style={{ padding: '6px 8px', borderRadius: 6, border: '1px solid #BBD7EE' }}
            />
          </label>
          <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 600 }}>
            Base Key (API Secret)
            <input
              type="password"
              required
              placeholder="API secret key"
              value={apiSecret}
              onChange={(e) => setApiSecret(e.target.value)}
              style={{ padding: '6px 8px', borderRadius: 6, border: '1px solid #BBD7EE' }}
            />
          </label>
          <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 600 }}>
            TOTP / 2FA
            <input
              type="text"
              required
              placeholder="6-digit TOTP"
              value={factor2}
              onChange={(e) => setFactor2(e.target.value)}
              style={{ padding: '6px 8px', borderRadius: 6, border: '1px solid #BBD7EE' }}
            />
          </label>
          <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 600 }}>
            Vendor Code
            <input
              type="text"
              required
              placeholder="e.g. Z12345_U"
              value={vendorCode}
              onChange={(e) => setVendorCode(e.target.value)}
              style={{ padding: '6px 8px', borderRadius: 6, border: '1px solid #BBD7EE' }}
            />
          </label>
          <button
            type="submit"
            className="pri"
            disabled={busy}
            style={{ minHeight: 34, padding: '6px 14px', fontSize: 12 }}
          >
            Connect Zebu MYNT
          </button>
        </form>
      ) : null}
    </div>
  );
}
