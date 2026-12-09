import { Suspense } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAppContext } from '../../context/AppContext';
import { CounterLockModal } from '../common/CounterLockModal';
import { ErrorBoundary } from '../common/ErrorBoundary';
import { LoadingSpinner } from '../common/LoadingSpinner';
import { Header } from './Header';
import { Sidebar } from './Sidebar';

export function AppLayout() {
  const { isAuthenticated } = useAppContext();
  const location = useLocation();

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return (
    <div className="app-shell">
      <Sidebar />
      <div className="app-main-column">
        <Header />
        <main className="page-container">
          <ErrorBoundary>
            <Suspense fallback={<LoadingSpinner label="Loading module..." />}>
              <Outlet />
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>
      <CounterLockModal />
    </div>
  );
}
