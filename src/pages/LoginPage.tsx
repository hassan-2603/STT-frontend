import { useState, type FormEvent } from 'react';

interface LoginPageProps {
  onLoginSuccess: () => void;
}

export function LoginPage({ onLoginSuccess }: LoginPageProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (username.trim() === 'admin' && password === 'admin123') {
      setError(null);
      onLoginSuccess();
    } else {
      setError('Invalid username or password.');
    }
  };

  return (
    <div className="login-shell">
      <div className="login-card">
        <div className="login-brand">
          <div className="brand-mark" aria-hidden="true">STT</div>
          <div>
            <h1>
              STT <span>Trading Portal</span>
            </h1>
            <p className="modal-sub">Sign in to access live market data and trade execution</p>
          </div>
        </div>

        {error ? <p className="modal-msg err">{error}</p> : null}

        <form className="modal-form" onSubmit={handleSubmit}>
          <label>
            Username
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Enter username"
              autoComplete="username"
              autoFocus
              required
            />
          </label>
          <label>
            Password
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
              autoComplete="current-password"
              required
            />
          </label>
          <button type="submit" className="modal-btn pri" style={{ width: '100%', marginTop: 6 }}>
            Sign In
          </button>
        </form>
      </div>
    </div>
  );
}
