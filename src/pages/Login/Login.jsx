import { AlertCircle, Eye, EyeOff, Lock, LogIn, ShieldCheck, Wifi, WifiOff } from 'lucide-react';
import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Button } from '../../components/common/Button';
import { useAppContext } from '../../context/AppContext';
import './Login.css';

const OPERATOR_PRESETS = [
  { name: 'Shop Owner', role: 'Admin' },
  { name: 'Counter Staff', role: 'Cashier' },
];

export default function Login() {
  const { business, isAuthenticated, activeOperator, pinLockEnabled, isOnline, loginWithPin } =
    useAppContext();
  const navigate = useNavigate();
  const location = useLocation();

  const [selectedRole, setSelectedRole] = useState(() => activeOperator?.role || 'Admin');
  const [operatorName, setOperatorName] = useState(() => activeOperator?.name || 'Shop Owner');
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (isAuthenticated) {
    const dest = location.state?.from
      ? `${location.state.from.pathname || '/dashboard'}${location.state.from.search || ''}`
      : '/dashboard';
    return <Navigate to={dest} replace />;
  }

  const handleSelectPreset = (preset) => {
    setSelectedRole(preset.role);
    setOperatorName(preset.name);
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!operatorName.trim()) {
      setError('Enter an Operator Name to sign in.');
      return;
    }
    if (!pin.trim()) {
      setError('Enter your 4–6 digit Counter PIN.');
      return;
    }

    setSubmitting(true);
    setError('');
    try {
      const res = await loginWithPin({
        operatorName: operatorName.trim(),
        operatorRole: selectedRole,
        pin,
      });
      if (res.ok) {
        const dest = location.state?.from
          ? `${location.state.from.pathname || '/dashboard'}${location.state.from.search || ''}`
          : '/dashboard';
        navigate(dest, { replace: true });
      } else {
        setError(res.error || 'Incorrect Counter PIN. Try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="login-card-header">
          <div className="login-brand-row">
            <div className="login-logo-mark" aria-hidden="true">
              M
            </div>
            <div>
              <h1 className="login-brand-title">{business.name}</h1>
              <p className="login-brand-sub">
                GSTIN {business.gstin} · Uthumalai, Sankaran Kovil
              </p>
            </div>
          </div>
          <div className="login-heading-block">
            <h2 className="login-title">Counter Sign In</h2>
            <p className="login-subtitle">
              Sign in to access billing, GST invoices, and inventory controls.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} noValidate className="login-card-body">
          <div className="form-field">
            <span className="form-label">Operator Role</span>
            <div className="login-role-grid" role="group" aria-label="Select operator role">
              {OPERATOR_PRESETS.map((preset) => (
                <button
                  key={preset.role}
                  type="button"
                  onClick={() => handleSelectPreset(preset)}
                  className={`login-role-btn ${selectedRole === preset.role ? 'is-active' : ''}`}
                >
                  <span className="login-role-name">{preset.name}</span>
                  <span className="login-role-tag">{preset.role} Access</span>
                </button>
              ))}
            </div>
          </div>

          <div className="form-field">
            <label htmlFor="login-operator-name" className="form-label">
              Operator Name *
            </label>
            <input
              id="login-operator-name"
              type="text"
              value={operatorName}
              onChange={(e) => {
                setOperatorName(e.target.value);
                setError('');
              }}
              placeholder="e.g. Shop Owner"
              className="form-control"
              autoComplete="username"
            />
          </div>

          <div className="form-field">
            <label htmlFor="login-pin" className="form-label">
              Counter PIN *
            </label>
            <div className="login-pin-wrap">
              <input
                id="login-pin"
                type={showPin ? 'text' : 'password'}
                inputMode="numeric"
                value={pin}
                onChange={(e) => {
                  setPin(e.target.value);
                  setError('');
                }}
                placeholder="Enter 4–6 digit PIN"
                className={`form-control font-mono login-pin-input ${error ? 'form-control-error' : ''}`}
                autoComplete="current-password"
                autoFocus
              />
              <button
                type="button"
                onClick={() => setShowPin((v) => !v)}
                className="login-pin-toggle"
                aria-label={showPin ? 'Hide PIN' : 'Show PIN'}
              >
                {showPin ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <div className="login-info-banner">
            {pinLockEnabled ? (
              <>
                <ShieldCheck size={16} aria-hidden="true" />
                <span>Custom SHA-256 Counter PIN is enabled for this terminal.</span>
              </>
            ) : (
              <>
                <Lock size={16} aria-hidden="true" />
                <span>
                  Default shop PIN is <strong>1234</strong>. You can change it anytime in Settings.
                </span>
              </>
            )}
          </div>

          {error && (
            <div className="login-error-banner" role="alert">
              <AlertCircle size={16} aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <Button type="submit" variant="success" size="lg" fullWidth icon={LogIn} disabled={submitting}>
            {submitting ? 'Signing In...' : 'Sign In to Counter'}
          </Button>
        </form>

        <div className="login-card-footer">
          <span>Offline-first POS Terminal</span>
          <span className="login-status-pill">
            {isOnline ? <Wifi size={14} /> : <WifiOff size={14} />}
            {isOnline ? 'Online Ready' : 'Offline Mode'}
          </span>
        </div>
      </div>
    </div>
  );
}
