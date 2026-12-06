import { formatClockIst } from '../services/format';
import type { BrokerStatus, MarketSourceState, TradingModeState } from '../types/scanner';

interface HeaderBarProps {
  broker: BrokerStatus;
  source?: MarketSourceState;
  trading: TradingModeState;
  wsConnected: boolean;
  clock: Date;
  backendError: string | null;
  onOpenFeedModal: () => void;
  onOpenZebuModal: () => void;
  onLogout: () => void;
}

export function HeaderBar({
  broker,
  source,
  wsConnected,
  clock,
  backendError,
  onOpenFeedModal,
  onOpenZebuModal,
  onLogout,
}: HeaderBarProps) {
  const isPublicActive = source?.active_source === 'public_nse_bse' && !broker.connected;
  const isFeedLive = (broker.connected && broker.ws_connected) || isPublicActive;
  const statusLabel = backendError
    ? 'Backend offline'
    : isPublicActive
      ? 'PUBLIC NSE/BSE FEED'
      : broker.connected && broker.ws_connected
        ? 'Zebu live feed'
        : broker.connected
          ? 'Zebu connected · feed idle'
          : wsConnected
            ? 'Broker disconnected'
            : 'Reconnecting...';

  return (
    <header className="band top">
      <div className="wrap">
        <div className="brand-row">
          <div className="brand-mark" aria-hidden="true">STT</div>
          <div>
            <h1>
              STT <span>Trading Portal</span>
            </h1>
            <p className="sub">390 / 190 / 90 live premium scanner</p>
          </div>
        </div>
        <div className="clock">
          <button
            type="button"
            className={`live${isFeedLive ? '' : ' paused'}`}
            id="live"
            onClick={onOpenFeedModal}
            title="View market data source status"
          >
            <i className="dot" />
            <span>{statusLabel}</span>
            <b className="num" id="clk">
              {formatClockIst(clock)}
            </b>
          </button>
          {!broker.connected ? (
            <button
              type="button"
              className="live zebu-cta"
              onClick={onOpenZebuModal}
              title="Connect Zebu MYNT broker account"
            >
              Connect Zebu
            </button>
          ) : null}
          <button
            type="button"
            className="live logout-btn"
            onClick={onLogout}
            title="Sign out of STT Trading Portal"
          >
            Logout
          </button>
        </div>
      </div>
    </header>
  );
}
