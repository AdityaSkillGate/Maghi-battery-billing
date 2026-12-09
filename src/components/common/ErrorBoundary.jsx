import { AlertTriangle, RefreshCw } from 'lucide-react';
import { Component } from 'react';
import { Button } from './Button';

function ErrorFallback({ error, onReset }) {
  return (
    <div className="card not-found-box stack-md" role="alert">
      <div className="empty-state">
        <AlertTriangle size={28} className="text-amber" aria-hidden="true" />
        <h2 className="empty-state-title">Something went wrong in this module</h2>
        <p className="empty-state-subtitle">
          {error?.message || 'An unexpected UI rendering error occurred.'}
        </p>
      </div>
      <div className="page-header-actions">
        <Button variant="primary" icon={RefreshCw} onClick={onReset}>
          Reload View
        </Button>
      </div>
    </div>
  );
}

/**
 * React Error Boundary required to isolate rendering failures per module/shell.
 */
export class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null });
    if (typeof this.props.onReset === 'function') {
      this.props.onReset();
    }
  };

  render() {
    if (this.state.hasError) {
      return <ErrorFallback error={this.state.error} onReset={this.handleReset} />;
    }
    return this.props.children;
  }
}
