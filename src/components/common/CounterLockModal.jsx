import { Lock, Unlock } from 'lucide-react';
import { useState } from 'react';
import { useAppContext } from '../../context/AppContext';
import { Button } from './Button';
import { Modal } from './Modal';

export function CounterLockModal() {
  const { isCounterLocked, activeOperator, unlockCounter } = useAppContext();
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);

  if (!isCounterLocked) return null;

  const handleUnlock = async (e) => {
    e.preventDefault();
    setChecking(true);
    setError('');
    try {
      const ok = await unlockCounter(pin);
      if (ok) {
        setPin('');
        setError('');
      } else {
        setError('Incorrect Counter PIN. Try again.');
      }
    } finally {
      setChecking(false);
    }
  };

  return (
    <Modal
      open={isCounterLocked}
      onClose={() => {}}
      title="Counter Screen Locked"
      subtitle={`${activeOperator.name} (${activeOperator.role}) · Enter your 4–6 digit PIN to resume`}
    >
      <form onSubmit={handleUnlock} noValidate className="stack-md">
        <div className="products-action-banner" role="status">
          <Lock size={14} aria-hidden="true" /> POS terminal is locked to protect shop records.
        </div>

        <div className="form-field">
          <label htmlFor="unlock-pin-input" className="form-label">
            Counter PIN *
          </label>
          <input
            id="unlock-pin-input"
            type="password"
            inputMode="numeric"
            autoFocus
            value={pin}
            onChange={(e) => {
              setPin(e.target.value);
              setError('');
            }}
            placeholder="Enter 4–6 digit PIN"
            className={`form-control font-mono ${error ? 'form-control-error' : ''}`}
          />
          {error && <span className="form-error-text">{error}</span>}
        </div>

        <div className="modal-form-actions">
          <Button type="submit" variant="success" icon={Unlock} disabled={checking}>
            {checking ? 'Verifying...' : 'Unlock Counter'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
