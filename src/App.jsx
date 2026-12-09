import { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { LoadingSpinner } from './components/common/LoadingSpinner';
import { AppLayout } from './components/layout/AppLayout';
import { AppProvider } from './context/AppContext';

const Login = lazy(() => import('./pages/Login/Login'));
const Dashboard = lazy(() => import('./pages/Dashboard/Dashboard'));
const Billing = lazy(() => import('./pages/Billing/Billing'));
const Products = lazy(() => import('./pages/Products/Products'));
const Suppliers = lazy(() => import('./pages/Suppliers/Suppliers'));
const Customers = lazy(() => import('./pages/Customers/Customers'));
const Payments = lazy(() => import('./pages/Payments/Payments'));
const Reports = lazy(() => import('./pages/Reports/Reports'));
const Settings = lazy(() => import('./pages/Settings/Settings'));
const NotFound = lazy(() => import('./pages/NotFound/NotFound'));

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <BrowserRouter>
          <Routes>
            <Route
              path="/login"
              element={
                <Suspense fallback={<LoadingSpinner label="Loading sign in..." />}>
                  <Login />
                </Suspense>
              }
            />
            <Route element={<AppLayout />}>
              <Route index element={<Navigate to="/dashboard" replace />} />
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/billing" element={<Billing />} />
              <Route path="/products" element={<Products />} />
              <Route path="/inventory" element={<Navigate to="/products" replace />} />
              <Route path="/purchases" element={<Navigate to="/dashboard" replace />} />
              <Route path="/suppliers" element={<Suppliers />} />
              <Route path="/customers" element={<Customers />} />
              <Route path="/payments" element={<Payments />} />
              <Route path="/expenses" element={<Navigate to="/dashboard" replace />} />
              <Route path="/reports" element={<Reports />} />
              <Route path="/settings" element={<Settings />} />
              <Route path="*" element={<NotFound />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </AppProvider>
    </ErrorBoundary>
  );
}
