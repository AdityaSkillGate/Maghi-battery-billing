import {
  BarChart3,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  LayoutDashboard,
  LogOut,
  Package,
  ReceiptIndianRupee,
  Settings,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { useEffect } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { useAppContext } from '../../context/AppContext';

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/billing', label: 'Billing / New Sale', icon: ReceiptIndianRupee },
  { to: '/products', label: 'Products & Inventory', icon: Package },
  { to: '/customers', label: 'Customers', icon: Users },
  { to: '/suppliers', label: 'Suppliers', icon: Truck },
  { to: '/payments', label: 'Payments', icon: CreditCard },
  { to: '/reports', label: 'Reports', icon: BarChart3 },
  { to: '/settings', label: 'Settings', icon: Settings },
];

function SidebarContent({ collapsed, onNavigate }) {
  const { business, sidebarCollapsed, setSidebarCollapsed, activeOperator, logout } =
    useAppContext();
  const navigate = useNavigate();

  const handleLogoutClick = () => {
    logout();
    if (onNavigate) onNavigate();
    navigate('/login', { replace: true });
  };

  return (
    <div className="sidebar-inner">
      {/* Top: Logo Placeholder & Business Name */}
      <div className="sidebar-brand">
        <div className="sidebar-brand-group">
          <div className="sidebar-logo-mark" title={business.name}>
            M
          </div>
          {!collapsed && (
            <div className="sidebar-brand-text">
              <p className="sidebar-brand-title">MAGHI SPARES</p>
              <p className="sidebar-brand-sub">AND BATTERIES</p>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
          className="sidebar-collapse-btn"
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
        </button>
      </div>

      {/* Navigation Menu */}
      <nav className="sidebar-nav" aria-label="Main navigation">
        {!collapsed && <p className="sidebar-section-label">Navigation Menu</p>}
        <div className="sidebar-link-list">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={onNavigate}
                title={collapsed ? item.label : undefined}
                className={({ isActive }) =>
                  `sidebar-link ${isActive ? 'active' : ''} ${collapsed ? 'collapsed' : ''}`.trim()
                }
              >
                <Icon size={18} aria-hidden="true" />
                {!collapsed && <span>{item.label}</span>}
              </NavLink>
            );
          })}
        </div>
      </nav>

      {/* Bottom: Logged-in User Info & Logout Option */}
      <div className={`sidebar-footer ${collapsed ? 'collapsed' : ''}`.trim()}>
        {!collapsed ? (
          <div className="sidebar-user-block">
            <div className="sidebar-user-meta">
              <div className="sidebar-user-avatar">{activeOperator.initials}</div>
              <div className="sidebar-user-details">
                <div className="sidebar-user-name">{activeOperator.name}</div>
                <div className="sidebar-user-role">{activeOperator.role} · GSTIN {business.gstin}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleLogoutClick}
              className="sidebar-logout-btn"
              title="Sign out to Login page"
            >
              <LogOut size={15} aria-hidden="true" />
              <span>Logout</span>
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={handleLogoutClick}
            className="sidebar-logout-icon-btn"
            title={`Logout (${activeOperator.name})`}
            aria-label="Logout"
          >
            <LogOut size={18} aria-hidden="true" />
          </button>
        )}
      </div>
    </div>
  );
}

export function Sidebar() {
  const { sidebarCollapsed, mobileNavOpen, setMobileNavOpen } = useAppContext();

  useEffect(() => {
    if (!mobileNavOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setMobileNavOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileNavOpen, setMobileNavOpen]);

  return (
    <>
      <aside className={`sidebar-desktop ${sidebarCollapsed ? 'collapsed' : ''}`.trim()}>
        <div className="sidebar-sticky">
          <SidebarContent collapsed={sidebarCollapsed} />
        </div>
      </aside>

      {mobileNavOpen && (
        <div className="mobile-drawer-overlay">
          <div
            className="mobile-drawer-backdrop"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <div className="mobile-drawer-panel">
            <button
              type="button"
              onClick={() => setMobileNavOpen(false)}
              className="mobile-drawer-close"
              aria-label="Close navigation menu"
            >
              <X size={20} />
            </button>
            <SidebarContent collapsed={false} onNavigate={() => setMobileNavOpen(false)} />
          </div>
        </div>
      )}
    </>
  );
}
