import { useState } from 'react';

import { DashboardPage } from './pages/DashboardPage';
import { LoginPage } from './pages/LoginPage';

const AUTH_STORAGE_KEY = 'stt_portal_auth';

export function App() {
  const [authenticated, setAuthenticated] = useState<boolean>(
    () => window.sessionStorage.getItem(AUTH_STORAGE_KEY) === 'true'
  );

  const handleLoginSuccess = () => {
    window.sessionStorage.setItem(AUTH_STORAGE_KEY, 'true');
    setAuthenticated(true);
  };

  const handleLogout = () => {
    window.sessionStorage.removeItem(AUTH_STORAGE_KEY);
    setAuthenticated(false);
  };

  if (!authenticated) {
    return <LoginPage onLoginSuccess={handleLoginSuccess} />;
  }

  return <DashboardPage onLogout={handleLogout} />;
}
