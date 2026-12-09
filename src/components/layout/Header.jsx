import {
  AlertTriangle,
  Bell,
  Calendar,
  CloudUpload,
  Download,
  Menu,
  Search,
  User,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAppContext } from '../../context/AppContext';
import { getLowStockProductsSync } from '../../services/stockService';
import { readLocalProductsSync } from '../../services/productService';
import { formatShortDate } from '../../utils/formatDate';
import { Button } from '../common/Button';
import { StatusBadge } from '../common/StatusBadge';
import { Breadcrumb } from './Breadcrumb';

const ROUTE_META = {
  '/dashboard': { title: 'Dashboard', breadcrumb: [{ label: 'Dashboard' }] },
  '/billing': { title: 'Billing / New Sale', breadcrumb: [{ label: 'Billing / New Sale' }] },
  '/products': { title: 'Products & Inventory', breadcrumb: [{ label: 'Products & Inventory' }] },
  '/customers': { title: 'Customers', breadcrumb: [{ label: 'Customers' }] },
  '/suppliers': { title: 'Suppliers', breadcrumb: [{ label: 'Suppliers' }] },
  '/payments': { title: 'Payments', breadcrumb: [{ label: 'Payments' }] },
  '/reports': { title: 'Reports', breadcrumb: [{ label: 'Reports' }] },
  '/settings': { title: 'Settings', breadcrumb: [{ label: 'Settings' }] },
};

export function Header() {
  const {
    isOnline,
    setMobileNavOpen,
    activeOperator,
    sessionMessage,
    syncSummary,
    triggerManualSync,
    canInstallPwa,
    isPwaInstalled,
    promptInstallPwa,
  } = useAppContext();
  const location = useLocation();
  const navigate = useNavigate();

  const [todayFormatted] = useState(() => formatShortDate(new Date()));
  const [globalQuery, setGlobalQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  useEffect(() => {
    if (!notifOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setNotifOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [notifOpen]);

  const currentRoute = ROUTE_META[location.pathname] || {
    title: 'Page Not Found',
    breadcrumb: [{ label: 'Not Found' }],
  };

  const allLowStockItems = useMemo(() => getLowStockProductsSync(), []);
  const lowStockItems = useMemo(() => allLowStockItems.slice(0, 6), [allLowStockItems]);

  const quickMatches = useMemo(() => {
    const q = globalQuery.trim().toLowerCase();
    if (!q) return [];
    return readLocalProductsSync()
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.partNumber.toLowerCase().includes(q) ||
          (p.hsn && p.hsn.includes(q))
      )
      .slice(0, 5);
  }, [globalQuery]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    const q = globalQuery.trim();
    setSearchFocused(false);
    navigate(q ? `/products?q=${encodeURIComponent(q)}` : '/products');
  };

  return (
    <header className="app-header">
      <div className="header-left">
        <button
          type="button"
          onClick={() => setMobileNavOpen(true)}
          className="mobile-menu-btn"
          aria-label="Open navigation menu"
        >
          <Menu size={20} />
        </button>

        <div className="header-title-stack">
          <div className="header-page-title">{currentRoute.title}</div>
          <Breadcrumb items={currentRoute.breadcrumb} />
        </div>
      </div>

      {/* Global Product Search */}
      <div className="header-search-wrap">
        <form onSubmit={handleSearchSubmit} className="header-search-form">
          <Search size={15} className="header-search-icon" aria-hidden="true" />
          <input
            type="text"
            value={globalQuery}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setTimeout(() => setSearchFocused(false), 160)}
            onChange={(e) => setGlobalQuery(e.target.value)}
            placeholder="Global product search (name, part no, HSN)..."
            className="header-search-input"
            aria-label="Global product search"
          />
          {globalQuery && (
            <button
              type="button"
              onClick={() => setGlobalQuery('')}
              className="header-search-clear"
              aria-label="Clear global search"
            >
              <X size={14} />
            </button>
          )}
        </form>

        {searchFocused && quickMatches.length > 0 && (
          <div className="header-search-dropdown">
            {quickMatches.map((item) => (
              <Link
                key={item.id}
                to={`/products?q=${encodeURIComponent(item.partNumber)}`}
                className="header-search-result"
              >
                <span className="fw-semibold">{item.name}</span>
                <span className="muted-text font-mono">Part: {item.partNumber}</span>
              </Link>
            ))}
          </div>
        )}
      </div>

      {/* Right Status Cluster */}
      <div className="header-right">
        <div className="header-date-pill" title="Current date">
          <Calendar size={14} aria-hidden="true" />
          <span>{todayFormatted}</span>
        </div>

        <StatusBadge tone={isOnline ? 'green' : 'amber'} dot>
          {isOnline ? <Wifi size={13} /> : <WifiOff size={13} />}
          <span className="header-status-label">{isOnline ? 'Online' : 'Offline'}</span>
        </StatusBadge>

        {syncSummary.pendingCount + syncSummary.failedCount > 0 && (
          <Button
            size="sm"
            variant="outlineNavy"
            icon={CloudUpload}
            onClick={triggerManualSync}
            disabled={!isOnline || syncSummary.isSyncing}
            title="Sync queued offline transactions to Google Sheets"
          >
            {syncSummary.isSyncing
              ? 'Syncing...'
              : `${syncSummary.pendingCount + syncSummary.failedCount} Queued`}
          </Button>
        )}

        {canInstallPwa && !isPwaInstalled && (
          <Button
            size="sm"
            variant="secondary"
            icon={Download}
            onClick={promptInstallPwa}
            title="Install Maghi Spares & Batteries as an offline desktop/mobile app"
          >
            Install App
          </Button>
        )}

        {/* Notifications */}
        <div className="header-notif-wrap">
          <button
            type="button"
            onClick={() => setNotifOpen((prev) => !prev)}
            className="header-notif-btn"
            aria-label="Notifications"
          >
            <Bell size={18} />
            {allLowStockItems.length > 0 && (
              <span className="header-notif-count">{allLowStockItems.length}</span>
            )}
          </button>

          {notifOpen && (
            <div className="header-notif-popover">
              <div className="header-notif-head">
                <span className="fw-bold text-navy">
                  Low Stock Alerts ({allLowStockItems.length})
                </span>
                <button
                  type="button"
                  onClick={() => setNotifOpen(false)}
                  className="btn-icon-only"
                  aria-label="Close notifications"
                >
                  <X size={14} />
                </button>
              </div>
              <div className="header-notif-list">
                {lowStockItems.map((item) => (
                  <Link
                    key={item.id}
                    to="/products?tab=low"
                    onClick={() => setNotifOpen(false)}
                    className="header-notif-item"
                  >
                    <AlertTriangle size={14} className="text-amber" aria-hidden="true" />
                    <div>
                      <div className="fw-semibold">{item.name}</div>
                      <div className="muted-text">
                        Part {item.partNumber} · {item.stock} left (Min {item.minStock})
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* User Profile */}
        <Link to="/settings" className="operator-pill" title="User profile & settings">
          <User size={14} aria-hidden="true" />
          <span>{activeOperator.name}</span>
        </Link>
      </div>

      {sessionMessage && (
        <div className="header-toast" role="status">
          {sessionMessage}
        </div>
      )}
    </header>
  );
}
