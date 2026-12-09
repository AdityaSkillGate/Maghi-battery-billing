import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import {
  getStoredBackendConfig,
  initializeCloudDatabase,
  pingBackend,
  saveStoredBackendConfig,
} from '../services/api';
import {
  clearCounterPin,
  isPinLockEnabled,
  setCounterPin,
  verifyCounterPin,
} from '../services/backupService';
import {
  getSyncSummary,
  processSyncQueue,
  registerReconnectSyncListener,
} from '../services/syncService';
import { BUSINESS_INFO } from '../utils/constants';

const AppContext = createContext(null);
const AUTH_SESSION_KEY = 'maghi_auth_session_v1';
const DEFAULT_COUNTER_PIN = '1234';
const DEFAULT_OPERATOR = {
  name: 'Shop Owner',
  role: 'Admin',
  initials: 'SO',
};

function getInitials(name) {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return 'SO';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function readStoredAuthSession() {
  if (typeof window === 'undefined') {
    return { isAuthenticated: true, operator: DEFAULT_OPERATOR };
  }
  try {
    const raw = window.localStorage.getItem(AUTH_SESSION_KEY);
    if (!raw) {
      return { isAuthenticated: true, operator: DEFAULT_OPERATOR };
    }
    const parsed = JSON.parse(raw);
    return {
      isAuthenticated: parsed?.isAuthenticated !== false,
      operator: parsed?.operator?.name ? parsed.operator : DEFAULT_OPERATOR,
    };
  } catch {
    return { isAuthenticated: true, operator: DEFAULT_OPERATOR };
  }
}

function writeStoredAuthSession(session) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(AUTH_SESSION_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage quota errors
  }
}

export function AppProvider({ children }) {
  const isOnline = useOnlineStatus();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [sessionMessage, setSessionMessage] = useState('');
  const [initialAuth] = useState(() => readStoredAuthSession());
  const [isAuthenticated, setIsAuthenticated] = useState(initialAuth.isAuthenticated);
  const [activeOperator, setActiveOperator] = useState(initialAuth.operator);
  const [shopSettings, setShopSettings] = useState({
    defaultGstRate: BUSINESS_INFO.defaultGstRate,
    defaultInvoiceFormat: 'A4',
    nextInvoiceNumber: 'MAG-00001',
    stateCode: BUSINESS_INFO.stateCode,
  });

  const [backendConfig, setBackendConfig] = useState(() => getStoredBackendConfig());
  const [backendStatus, setBackendStatus] = useState(() =>
    getStoredBackendConfig().url ? 'checking' : 'unconfigured'
  );
  const [backendDetails, setBackendDetails] = useState(null);
  const [backendError, setBackendError] = useState('');
  const [installPromptEvent, setInstallPromptEvent] = useState(null);
  const [isPwaInstalled, setIsPwaInstalled] = useState(() =>
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(display-mode: standalone)').matches
  );
  const [pinLockEnabled, setPinLockEnabled] = useState(() => isPinLockEnabled());
  const [isCounterLocked, setIsCounterLocked] = useState(false);
  const [syncSummary, setSyncSummary] = useState({
    pendingCount: 0,
    failedCount: 0,
    syncedCount: 0,
    totalCount: 0,
    isSyncing: false,
    lastSyncedAt: null,
    items: [],
  });

  const refreshSyncSummary = useCallback(() => {
    getSyncSummary()
      .then((summary) => {
        setSyncSummary(summary);
      })
      .catch(() => {
        // Ignore transient IndexedDB read errors
      });
  }, []);

  const triggerManualSync = useCallback(async () => {
    const result = await processSyncQueue({ force: true });
    refreshSyncSummary();
    return result;
  }, [refreshSyncSummary]);

  const promptInstallPwa = useCallback(async () => {
    if (!installPromptEvent) return false;
    installPromptEvent.prompt();
    const choice = await installPromptEvent.userChoice;
    if (choice?.outcome === 'accepted') {
      setInstallPromptEvent(null);
      setIsPwaInstalled(true);
      return true;
    }
    return false;
  }, [installPromptEvent]);

  const testBackendConnection = useCallback(async (overrideUrl, overrideToken) => {
    const targetUrl = (overrideUrl ?? getStoredBackendConfig().url ?? '').trim();
    if (!targetUrl) {
      setBackendStatus('unconfigured');
      setBackendDetails(null);
      setBackendError('');
      return { ok: false, status: 'unconfigured' };
    }

    setBackendStatus('checking');
    setBackendError('');
    const res = await pingBackend({ overrideUrl, overrideToken });

    if (res.ok) {
      setBackendStatus('connected');
      setBackendDetails(res.data);
      setBackendError('');
    } else {
      setBackendStatus('error');
      setBackendDetails(null);
      setBackendError(res.error || 'Could not reach Apps Script Web App.');
    }
    return res;
  }, []);

  const saveBackendConnection = useCallback(
    async (url, token) => {
      saveStoredBackendConfig(url, token);
      const next = getStoredBackendConfig();
      setBackendConfig(next);
      return testBackendConnection(next.url, next.token);
    },
    [testBackendConnection]
  );

  const initializeBackendSheets = useCallback(async () => {
    const res = await initializeCloudDatabase();
    if (res.ok) {
      await testBackendConnection();
    }
    return res;
  }, [testBackendConnection]);

  useEffect(() => {
    if (!backendConfig.url) return;
    let active = true;
    pingBackend().then((res) => {
      if (!active) return;
      if (res.ok) {
        setBackendStatus('connected');
        setBackendDetails(res.data);
        setBackendError('');
      } else {
        setBackendStatus('error');
        setBackendError(res.error || 'Could not reach Apps Script Web App.');
      }
    });
    return () => {
      active = false;
    };
  }, [backendConfig.url]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;

    refreshSyncSummary();
    const onSyncChanged = () => refreshSyncSummary();
    window.addEventListener('maghi:sync-changed', onSyncChanged);

    const unlistenReconnect = registerReconnectSyncListener(() => {
      processSyncQueue({ force: true }).finally(() => refreshSyncSummary());
    });

    const onBeforeInstall = (e) => {
      e.preventDefault();
      setInstallPromptEvent(e);
    };
    const onAppInstalled = () => {
      setInstallPromptEvent(null);
      setIsPwaInstalled(true);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);

    return () => {
      window.removeEventListener('maghi:sync-changed', onSyncChanged);
      unlistenReconnect();
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, [refreshSyncSummary]);

  const enablePinLock = useCallback(async (pin) => {
    await setCounterPin(pin);
    setPinLockEnabled(true);
    return true;
  }, []);

  const disablePinLock = useCallback(() => {
    clearCounterPin();
    setPinLockEnabled(false);
    setIsCounterLocked(false);
  }, []);

  const lockCounter = useCallback(() => {
    if (pinLockEnabled) {
      setIsCounterLocked(true);
    } else {
      setSessionMessage('Set a 4–6 digit Counter PIN in Settings first to enable lock screen.');
      setTimeout(() => setSessionMessage(''), 3500);
    }
  }, [pinLockEnabled]);

  const unlockCounter = useCallback(async (pin) => {
    const ok = await verifyCounterPin(pin);
    if (ok) {
      setIsCounterLocked(false);
    }
    return ok;
  }, []);

  const logout = useCallback(() => {
    setIsAuthenticated(false);
    setIsCounterLocked(false);
    setMobileNavOpen(false);
    writeStoredAuthSession({
      isAuthenticated: false,
      operator: activeOperator,
    });
  }, [activeOperator]);

  const loginWithPin = useCallback(
    async ({ operatorName, operatorRole, pin }) => {
      const cleanPin = String(pin || '').trim();
      if (!cleanPin) {
        return { ok: false, error: 'Enter your Counter PIN.' };
      }

      if (isPinLockEnabled()) {
        const verified = await verifyCounterPin(cleanPin);
        if (!verified) {
          return { ok: false, error: 'Incorrect Counter PIN. Try again.' };
        }
      } else if (cleanPin !== DEFAULT_COUNTER_PIN) {
        return {
          ok: false,
          error: `Incorrect PIN. Use default PIN ${DEFAULT_COUNTER_PIN} (or set a custom PIN in Settings).`,
        };
      }

      const nextOperator = {
        name: String(operatorName || DEFAULT_OPERATOR.name).trim() || DEFAULT_OPERATOR.name,
        role: operatorRole || DEFAULT_OPERATOR.role,
        initials: getInitials(operatorName || DEFAULT_OPERATOR.name),
      };

      setActiveOperator(nextOperator);
      setIsAuthenticated(true);
      setIsCounterLocked(false);
      writeStoredAuthSession({
        isAuthenticated: true,
        operator: nextOperator,
      });
      setSessionMessage(`Signed in as ${nextOperator.name} (${nextOperator.role}).`);
      setTimeout(() => setSessionMessage(''), 3000);
      return { ok: true };
    },
    []
  );

  const handleLogoutPreview = useCallback(() => {
    logout();
  }, [logout]);

  const value = useMemo(
    () => ({
      business: BUSINESS_INFO,
      isOnline,
      sidebarCollapsed,
      setSidebarCollapsed,
      mobileNavOpen,
      setMobileNavOpen,
      isAuthenticated,
      activeOperator,
      shopSettings,
      setShopSettings,
      sessionMessage,
      logout,
      loginWithPin,
      handleLogoutPreview,
      backendConfig,
      backendStatus,
      backendDetails,
      backendError,
      testBackendConnection,
      saveBackendConnection,
      initializeBackendSheets,
      syncSummary,
      refreshSyncSummary,
      triggerManualSync,
      canInstallPwa: Boolean(installPromptEvent),
      isPwaInstalled,
      promptInstallPwa,
      pinLockEnabled,
      isCounterLocked,
      enablePinLock,
      disablePinLock,
      lockCounter,
      unlockCounter,
    }),
    [
      isOnline,
      sidebarCollapsed,
      mobileNavOpen,
      isAuthenticated,
      activeOperator,
      shopSettings,
      sessionMessage,
      logout,
      loginWithPin,
      handleLogoutPreview,
      backendConfig,
      backendStatus,
      backendDetails,
      backendError,
      testBackendConnection,
      saveBackendConnection,
      initializeBackendSheets,
      syncSummary,
      refreshSyncSummary,
      triggerManualSync,
      installPromptEvent,
      isPwaInstalled,
      promptInstallPwa,
      pinLockEnabled,
      isCounterLocked,
      enablePinLock,
      disablePinLock,
      lockCounter,
      unlockCounter,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAppContext() {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useAppContext must be used inside AppProvider');
  }
  return ctx;
}
