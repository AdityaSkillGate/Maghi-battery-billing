import { Loader2 } from 'lucide-react';

export function LoadingSpinner({ label = 'Loading module...' }) {
  return (
    <div className="loading-spinner-wrap" role="status">
      <Loader2 size={24} className="loading-spinner-icon" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}
