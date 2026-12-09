import {
  AppWindow,
  Cloud,
  CloudUpload,
  Database,
  Download,
  HardDriveDownload,
  Percent,
  Printer,
  RefreshCw,
  RotateCcw,
  Save,
  Shield,
  Store,
  Trash2,
  Upload,
  UserCog,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '../../components/common/Button';
import { DataTable } from '../../components/common/DataTable';
import { Input } from '../../components/common/Input';
import { Select } from '../../components/common/Select';
import { StatCard } from '../../components/common/StatCard';
import { StatusBadge } from '../../components/common/StatusBadge';
import { PageContainer } from '../../components/layout/PageContainer';
import { useAppContext } from '../../context/AppContext';
import { downloadBackupJson, restoreBackupSnapshot } from '../../services/backupService';
import { getDatabaseStatus, LOCAL_DB_STORES } from '../../services/database';
import {
  clearCompletedSyncQueue,
  removeSyncQueueItem,
  retrySyncQueueItem,
} from '../../services/syncService';

export default function Settings() {
  const {
    business,
    shopSettings,
    setShopSettings,
    activeOperator,
    backendConfig,
    backendStatus,
    backendDetails,
    backendError,
    saveBackendConnection,
    initializeBackendSheets,
    isOnline,
    syncSummary,
    refreshSyncSummary,
    triggerManualSync,
    canInstallPwa,
    isPwaInstalled,
    promptInstallPwa,
    pinLockEnabled,
    enablePinLock,
    disablePinLock,
    lockCounter,
  } = useAppContext();

  const [savedToast, setSavedToast] = useState('');
  const [appsScriptUrl, setAppsScriptUrl] = useState(backendConfig.url || '');
  const [apiToken, setApiToken] = useState(backendConfig.token || '');
  const [backendMessage, setBackendMessage] = useState('');
  const [syncMessage, setSyncMessage] = useState('');
  const [securityMessage, setSecurityMessage] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [busyAction, setBusyAction] = useState(false);
  const [swRegistered, setSwRegistered] = useState(false);
  const restoreInputRef = useRef(null);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return undefined;
    let active = true;
    navigator.serviceWorker
      .getRegistration()
      .then((reg) => {
        if (!active) return;
        setSwRegistered(Boolean(reg));
      })
      .catch(() => {
        if (!active) return;
        setSwRegistered(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const dbStatus = getDatabaseStatus();

  const [printerSettings, setPrinterSettings] = useState({
    thermalWidth: '80mm',
    a4PaperSize: 'A4 Portrait',
    autoPrintOnSave: 'Ask Before Printing',
    copies: '1',
  });
  const [gstMode, setGstMode] = useState('Item-wise GST (Default 18%)');

  const handleSavePreview = (e) => {
    e.preventDefault();
    setSavedToast(
      'Preferences updated in browser session. Cloud Settings sync activates once connected.'
    );
    setTimeout(() => setSavedToast(''), 3000);
  };

  const handleConnectBackend = async () => {
    setBusyAction(true);
    setBackendMessage('');
    const res = await saveBackendConnection(appsScriptUrl, apiToken);
    setBusyAction(false);
    if (res.ok) {
      setBackendMessage(
        `Connected to "${res.data?.spreadsheetName}" (${res.data?.existingSheetsCount}/${res.data?.expectedSheetsCount} sheets present).`
      );
    } else if (res.status === 'unconfigured') {
      setBackendMessage('Backend URL cleared.');
    } else {
      setBackendMessage(res.error || 'Connection failed.');
    }
  };

  const handleInitSheets = async () => {
    setBusyAction(true);
    setBackendMessage('');
    const res = await initializeBackendSheets();
    setBusyAction(false);
    if (res.ok) {
      setBackendMessage(
        `Initialized ${res.data?.sheetsVerified || 17} Google Sheets tabs successfully.`
      );
    } else {
      setBackendMessage(res.error || 'Could not initialize sheets.');
    }
  };

  const handleSyncNow = async () => {
    setSyncMessage('');
    const res = await triggerManualSync();
    setSyncMessage(res.message || 'Sync queue check finished.');
  };

  const handleRetryQueueItem = async (queueId) => {
    const res = await retrySyncQueueItem(queueId);
    refreshSyncSummary();
    setSyncMessage(res.message || 'Retried queued transaction.');
  };

  const handleDeleteQueueItem = async (queueId) => {
    await removeSyncQueueItem(queueId);
    refreshSyncSummary();
    setSyncMessage('Removed item from local sync queue.');
  };

  const handleClearSynced = async () => {
    const cleared = await clearCompletedSyncQueue();
    refreshSyncSummary();
    setSyncMessage(
      cleared > 0
        ? `Cleared ${cleared} completed sync record(s).`
        : 'No completed sync records to clear.'
    );
  };

  const handleDownloadBackup = () => {
    const snap = downloadBackupJson();
    setSecurityMessage(
      `Downloaded backup JSON (${snap.counts.products || 0} products, ${snap.counts.sales || 0} invoices, ${snap.counts.purchases || 0} purchases).`
    );
  };

  const handleRestoreFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await restoreBackupSnapshot(parsed);
      setSecurityMessage(
        `Restored backup (${res.restoredCounts.products ?? 0} products, ${res.restoredCounts.sales ?? 0} sales). Reload or navigate tabs to refresh views.`
      );
    } catch (err) {
      setSecurityMessage(`Restore failed: ${err.message || 'Invalid backup file'}`);
    } finally {
      e.target.value = '';
    }
  };

  const handleEnablePin = async () => {
    try {
      await enablePinLock(pinInput);
      setPinInput('');
      setSecurityMessage('Shop Counter PIN enabled. Required on Lock Screen and Counter Login.');
    } catch (err) {
      setSecurityMessage(err.message || 'Invalid PIN format.');
    }
  };

  const handleDisablePin = () => {
    disablePinLock();
    setPinInput('');
    setSecurityMessage('Counter PIN lock disabled.');
  };

  const queueColumns = [
    {
      key: 'label',
      header: 'Transaction / Entity',
      render: (row) => (
        <div>
          <div className="fw-semibold text-navy">{row.label || row.entityType}</div>
          <div className="muted-text font-mono">{row.action}</div>
        </div>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => (
        <StatusBadge
          tone={
            row.status === 'synced'
              ? 'green'
              : row.status === 'failed'
                ? 'red'
                : 'amber'
          }
        >
          {String(row.status || 'pending').toUpperCase()}
        </StatusBadge>
      ),
    },
    {
      key: 'retryCount',
      header: 'Retries',
      align: 'right',
      render: (row) => `${row.retryCount || 0}/${row.maxRetries || 5}`,
    },
    {
      key: 'lastError',
      header: 'Details',
      render: (row) => <span className="muted-text">{row.lastError || 'Ready to sync'}</span>,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (row) => (
        <div className="page-header-actions">
          {row.status !== 'synced' && (
            <Button
              size="sm"
              variant="outlineNavy"
              icon={RotateCcw}
              disabled={!isOnline}
              onClick={() => handleRetryQueueItem(row.queueId)}
            >
              Retry
            </Button>
          )}
          <Button
            size="sm"
            variant="danger"
            icon={Trash2}
            onClick={() => handleDeleteQueueItem(row.queueId)}
          >
            Remove
          </Button>
        </div>
      ),
    },
  ];

  const statusTone =
    backendStatus === 'connected'
      ? 'green'
      : backendStatus === 'error'
        ? 'red'
        : 'amber';

  const statusLabel =
    backendStatus === 'connected'
      ? 'Connected'
      : backendStatus === 'checking'
        ? 'Checking...'
        : backendStatus === 'error'
          ? 'Connection Error'
          : 'Not Connected';

  return (
    <PageContainer
      title="Settings & Administration"
      description="Google Apps Script backend connection, shop profile, GST configuration, printer settings, and app info."
      badge={<StatusBadge tone="navy">System Config</StatusBadge>}
      notice="Phase 2 Backend Setup: Deploy backend/*.gs as a Google Apps Script Web App, paste your Web App URL below, and click Save & Test Connection."
    >
      {/* Google Apps Script Backend Connection Card */}
      <div className="card stack-md">
        <div className="card-header">
          <div>
            <h2 className="card-title">Google Apps Script &amp; Google Sheets Connection</h2>
            <p className="card-subtitle">
              Connect the frontend to your deployed Google Apps Script Web App (Phase 2)
            </p>
          </div>
          <div className="chart-header-controls">
            <StatusBadge tone={statusTone} dot>
              {statusLabel}
            </StatusBadge>
            <Cloud size={20} className="text-navy" aria-hidden="true" />
          </div>
        </div>

        <div className="grid-2">
          <Input
            id="gas-webapp-url"
            label="Google Apps Script Web App URL"
            value={appsScriptUrl}
            onChange={(e) => setAppsScriptUrl(e.target.value)}
            placeholder="https://script.google.com/macros/s/.../exec"
            className="font-mono"
          />
          <Input
            id="gas-api-token"
            label="API Token (Optional — matches Script Properties API_TOKEN)"
            type="password"
            value={apiToken}
            onChange={(e) => setApiToken(e.target.value)}
            placeholder="Leave blank if API_TOKEN is not set"
            className="font-mono"
          />
        </div>

        {(backendMessage || backendError) && (
          <div className="products-action-banner" role="status">
            {backendMessage || backendError}
          </div>
        )}

        <div className="settings-footer-bar">
          <span className="muted-text">
            {backendDetails
              ? `Spreadsheet: ${backendDetails.spreadsheetName} · Sheets: ${backendDetails.existingSheetsCount}/${backendDetails.expectedSheetsCount}`
              : 'Credentials are stored locally in your browser only—never committed to code.'}
          </span>
          <div className="page-header-actions">
            <Button
              variant="outlineNavy"
              icon={Database}
              disabled={busyAction || !appsScriptUrl.trim()}
              onClick={handleInitSheets}
            >
              Initialize 17 Sheets
            </Button>
            <Button
              variant="success"
              icon={RefreshCw}
              disabled={busyAction}
              onClick={handleConnectBackend}
            >
              Save &amp; Test Connection
            </Button>
          </div>
        </div>
      </div>

      {/* Offline PWA & IndexedDB Sync Queue Card */}
      <div className="card stack-md">
        <div className="card-header">
          <div>
            <h2 className="card-title">Offline PWA, IndexedDB &amp; Sync Queue</h2>
            <p className="card-subtitle">
              Dexie.js local storage ({dbStatus.storesCount} stores), Service Worker app-shell cache,
              and conflict-safe UUID batch sync
            </p>
          </div>
          <div className="chart-header-controls">
            <StatusBadge tone={swRegistered ? 'green' : 'amber'}>
              {swRegistered ? 'Service Worker Active' : 'SW Registering'}
            </StatusBadge>
            {canInstallPwa && !isPwaInstalled && (
              <Button size="sm" variant="success" icon={Download} onClick={promptInstallPwa}>
                Install App
              </Button>
            )}
            {isPwaInstalled && <StatusBadge tone="green">Installed PWA</StatusBadge>}
          </div>
        </div>

        <div className="grid-3">
          <StatCard
            label="Pending Sync Queue"
            value={`${syncSummary.pendingCount} Pending`}
            subtext={`${syncSummary.failedCount} failed · auto-retries online`}
            icon={CloudUpload}
            tone={syncSummary.pendingCount > 0 ? 'amber' : 'green'}
          />
          <StatCard
            label="Synced Offline Items"
            value={`${syncSummary.syncedCount} Synced`}
            subtext={
              syncSummary.lastSyncedAt
                ? `Last sync: ${new Date(syncSummary.lastSyncedAt).toLocaleString('en-IN')}`
                : 'No batch sync recorded yet'
            }
            icon={Database}
            tone="navy"
          />
          <StatCard
            label="Offline Storage Engine"
            value={dbStatus.engine}
            subtext={dbStatus.initialized ? '18 local tables initialized' : 'Standby'}
            icon={Shield}
            tone="green"
          />
        </div>

        {syncMessage && (
          <div className="products-action-banner" role="status">
            {syncMessage}
          </div>
        )}

        <DataTable
          columns={queueColumns}
          data={syncSummary.items || []}
          emptyMessage="Offline sync queue is empty. Any transactions made offline appear here automatically."
        />

        <div className="settings-footer-bar">
          <span className="muted-text">
            Bills &amp; payments saved offline get unique UUIDs so duplicate re-sends resolve cleanly.
          </span>
          <div className="page-header-actions">
            <Button variant="outlineNavy" size="sm" onClick={handleClearSynced}>
              Clear Synced History
            </Button>
            <Button
              variant="success"
              size="sm"
              icon={CloudUpload}
              disabled={!isOnline || syncSummary.isSyncing}
              onClick={handleSyncNow}
            >
              {syncSummary.isSyncing ? 'Syncing...' : 'Sync Queue Now'}
            </Button>
          </div>
        </div>
      </div>

      <form onSubmit={handleSavePreview} className="grid-2">
        {/* 1. Shop Information */}
        <div className="card stack-md">
          <div className="card-header">
            <div>
              <h2 className="card-title">Shop Information</h2>
              <p className="card-subtitle">
                Printed on all A4 Tax Invoices &amp; 80mm Thermal Receipts
              </p>
            </div>
            <Store size={20} className="text-navy" aria-hidden="true" />
          </div>

          <Input id="shop-name" label="Business Name" readOnly value={business.name} />

          <div className="form-field">
            <label htmlFor="shop-address" className="form-label">
              Address
            </label>
            <textarea
              id="shop-address"
              readOnly
              rows={3}
              value={business.fullAddress}
              className="form-textarea"
            />
          </div>

          <div className="grid-2">
            <Input
              id="shop-gstin"
              label="GSTIN"
              readOnly
              value={business.gstin}
              className="font-mono fw-bold"
            />
            <Input
              id="shop-phone"
              label="Phone"
              readOnly
              value={business.phone}
              className="font-mono"
            />
          </div>

          <div className="grid-3">
            <Input
              id="shop-state"
              label="State"
              readOnly
              value={`${business.state} (${business.stateCode})`}
            />
            <Input
              id="shop-currency"
              label="Currency"
              readOnly
              value={`${business.currencyCode} (${business.currencySymbol})`}
            />
            <Input id="shop-lang" label="Language" readOnly value={business.defaultLanguage} />
          </div>
        </div>

        {/* 2. GST Configuration & Invoice Preferences */}
        <div className="card stack-md">
          <div className="card-header">
            <div>
              <h2 className="card-title">GST Configuration &amp; Invoice Preferences</h2>
              <p className="card-subtitle">
                18% default GST with product-wise override &amp; invoice numbering
              </p>
            </div>
            <Percent size={20} className="text-navy" aria-hidden="true" />
          </div>

          <div className="grid-2">
            <Select
              id="default-gst"
              label="Default GST Rate (%)"
              value={shopSettings.defaultGstRate}
              onChange={(e) =>
                setShopSettings((s) => ({ ...s, defaultGstRate: Number(e.target.value) }))
              }
              options={business.supportedGstRates.map((rate) => ({
                value: rate,
                label: `${rate}% GST`,
              }))}
            />

            <Select
              id="gst-calc-mode"
              label="Tax Calculation Rule"
              value={gstMode}
              onChange={(e) => setGstMode(e.target.value)}
              options={[
                'Item-wise GST (Default 18%)',
                'CGST + SGST (Tamil Nadu 33)',
                'IGST (Interstate)',
              ]}
            />
          </div>

          <div className="grid-2">
            <Select
              id="default-format"
              label="Default Invoice Format"
              value={shopSettings.defaultInvoiceFormat}
              onChange={(e) =>
                setShopSettings((s) => ({ ...s, defaultInvoiceFormat: e.target.value }))
              }
              options={business.invoiceFormats}
            />

            <Input
              id="next-inv-no"
              label="Next Invoice Number"
              value={shopSettings.nextInvoiceNumber}
              onChange={(e) =>
                setShopSettings((s) => ({ ...s, nextInvoiceNumber: e.target.value }))
              }
              className="font-mono fw-bold"
            />
          </div>

          <div className="settings-footer-bar">
            {savedToast ? (
              <StatusBadge tone="green">{savedToast}</StatusBadge>
            ) : (
              <span className="muted-text">
                Product-wise GST rates always take priority during billing.
              </span>
            )}
            <Button type="submit" variant="primary" icon={Save}>
              Apply Preferences
            </Button>
          </div>
        </div>

        {/* 3. Printer Settings */}
        <div className="card stack-md">
          <div className="card-header">
            <div>
              <h2 className="card-title">Printer Settings</h2>
              <p className="card-subtitle">A4 laser/inkjet &amp; 80mm thermal receipt setup</p>
            </div>
            <Printer size={20} className="text-navy" aria-hidden="true" />
          </div>

          <div className="grid-2">
            <Select
              id="printer-thermal"
              label="Thermal Roll Width"
              value={printerSettings.thermalWidth}
              onChange={(e) =>
                setPrinterSettings((p) => ({ ...p, thermalWidth: e.target.value }))
              }
              options={['80mm', '58mm (Future)']}
            />

            <Select
              id="printer-a4"
              label="A4 Paper Orientation"
              value={printerSettings.a4PaperSize}
              onChange={(e) =>
                setPrinterSettings((p) => ({ ...p, a4PaperSize: e.target.value }))
              }
              options={['A4 Portrait', 'A5 Half Page']}
            />

            <Select
              id="printer-autoprint"
              label="Print Behavior"
              value={printerSettings.autoPrintOnSave}
              onChange={(e) =>
                setPrinterSettings((p) => ({ ...p, autoPrintOnSave: e.target.value }))
              }
              options={['Ask Before Printing', 'Auto-Open Print Dialog']}
            />

            <Select
              id="printer-copies"
              label="Default Copies"
              value={printerSettings.copies}
              onChange={(e) => setPrinterSettings((p) => ({ ...p, copies: e.target.value }))}
              options={['1', '2 (Original + Duplicate)']}
            />
          </div>
        </div>

        {/* 4. Counter Security & JSON Backup / Restore */}
        <div className="card stack-md">
          <div className="card-header">
            <div>
              <h2 className="card-title">Counter Security &amp; Backup / Restore</h2>
              <p className="card-subtitle">
                4–6 digit Counter PIN Lock &amp; encrypted-free full shop JSON backup
              </p>
            </div>
            <UserCog size={20} className="text-navy" aria-hidden="true" />
          </div>

          <div className="grid-2">
            <Input
              id="user-active"
              label="Active Operator"
              readOnly
              value={`${activeOperator.name} (${activeOperator.role})`}
            />
            <Input
              id="user-pin-status"
              label="Counter PIN Protection"
              readOnly
              value={pinLockEnabled ? 'Enabled (SHA-256 Protected)' : 'Disabled (Open Counter)'}
            />
            <Input
              id="user-pin-set"
              label="Set / Update 4–6 Digit Counter PIN"
              type="password"
              inputMode="numeric"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="e.g. 1234"
              className="font-mono"
            />
            <div className="form-field">
              <span className="form-label">Security Actions</span>
              <div className="page-header-actions">
                <Button size="sm" variant="primary" onClick={handleEnablePin}>
                  {pinLockEnabled ? 'Update PIN' : 'Enable PIN'}
                </Button>
                {pinLockEnabled && (
                  <>
                    <Button size="sm" variant="outlineNavy" onClick={lockCounter}>
                      Lock Now
                    </Button>
                    <Button size="sm" variant="danger" onClick={handleDisablePin}>
                      Disable
                    </Button>
                  </>
                )}
              </div>
            </div>
          </div>

          {securityMessage && (
            <div className="products-action-banner" role="status">
              {securityMessage}
            </div>
          )}

          <input
            ref={restoreInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleRestoreFileChange}
            hidden
          />

          <div className="settings-footer-bar">
            <span className="muted-text">
              <HardDriveDownload size={14} aria-hidden="true" /> Backup includes products, sales,
              purchases, customers, suppliers &amp; expenses (API secrets excluded).
            </span>
            <div className="page-header-actions">
              <Button
                variant="outlineNavy"
                size="sm"
                icon={Upload}
                onClick={() => restoreInputRef.current?.click()}
              >
                Restore JSON
              </Button>
              <Button
                variant="success"
                size="sm"
                icon={HardDriveDownload}
                onClick={handleDownloadBackup}
              >
                Download Backup
              </Button>
            </div>
          </div>
        </div>

        {/* 5. Application Information & Planned Schema */}
        <div className="card settings-span-full stack-md">
          <div className="card-header">
            <div>
              <h2 className="card-title">
                Application Information &amp; Storage Architecture
              </h2>
              <p className="card-subtitle">
                MAGHI SPARES AND BATTERIES v1.0.0 · 17 Google Sheets tabs + IndexedDB Sync_Queue
              </p>
            </div>
            <AppWindow size={20} className="text-green" aria-hidden="true" />
          </div>

          <div className="grid-3">
            <Input
              id="app-phase"
              label="Release Status"
              readOnly
              value="v1.0.0 — Production Ready (Phases 1–10)"
            />
            <Input
              id="app-backend"
              label="Cloud Backend"
              readOnly
              value="Google Apps Script + Google Sheets"
            />
            <Input
              id="app-offline"
              label="Offline Engine"
              readOnly
              value="Dexie.js (IndexedDB) + Service Worker"
            />
          </div>

          <div className="schema-pills">
            {LOCAL_DB_STORES.map((store) => (
              <span key={store} className="schema-pill">
                <Database size={11} aria-hidden="true" /> {store}
              </span>
            ))}
          </div>

          <div className="settings-footer-bar">
            <span className="muted-text">
              <Shield size={14} aria-hidden="true" /> LockService-protected cloud writes with
              UUID invoice deduplication.
            </span>
            <StatusBadge tone={statusTone}>{statusLabel}</StatusBadge>
          </div>
        </div>
      </form>
    </PageContainer>
  );
}
