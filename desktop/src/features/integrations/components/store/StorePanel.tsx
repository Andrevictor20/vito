import React, { useEffect, useState } from 'react';
import { api } from '@/services/api';
import {
  DEFAULT_NOTIFICATION_PREFS,
  NotificationCategoryPreferences,
} from '@/services/api/notifications/inboxNotificationsApi';
import {
  BillingCycle,
  DEFAULT_PRIVACY_SETTINGS,
  ExportPeriod,
  PrivacySettingsState,
  UserSubscriptionState,
} from '@/services/api/system/storeComplianceApi';
import { NOTIFICATION_CATEGORY_ROWS } from './StoreCatalogData';
import { StoreAboutView, StoreHelpView } from './StoreHelpAboutViews';
import { StorePlansView, StorePrivacyView } from './StoreSections';

export type StorePage = 'pro' | 'priv' | 'notif' | 'help' | 'about';

interface StorePanelProps {
  initialPage?: StorePage;
  onLogout?: () => void;
}

export const StorePanel: React.FC<StorePanelProps> = ({ initialPage = 'pro', onLogout }) => {
  const [page, setPage] = useState<StorePage>(initialPage);
  const [subscription, setSubscription] = useState<UserSubscriptionState>({
    plan: 'free',
    billing_cycle: 'year',
    status: 'inactive',
  });
  const [selectedPlan, setSelectedPlan] = useState<'pro' | 'ultra'>('pro');
  const [billing, setBilling] = useState<BillingCycle>('year');
  const [privacy, setPrivacy] = useState<PrivacySettingsState>(DEFAULT_PRIVACY_SETTINGS);
  const [notifPrefs, setNotifPrefs] = useState<NotificationCategoryPreferences>(
    DEFAULT_NOTIFICATION_PREFS
  );
  const [deleteText, setDeleteText] = useState('');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [exportPeriod, setExportPeriod] = useState<ExportPeriod>('90d');
  const [exportFrom, setExportFrom] = useState('');
  const [exportTo, setExportTo] = useState('');
  const [exportBusy, setExportBusy] = useState(false);
  const [toast, setToast] = useState('');

  useEffect(() => {
    setPage(initialPage);
  }, [initialPage]);

  useEffect(() => {
    api.store.getSubscription().then(setSubscription).catch(() => {});
    api.store.getPrivacySettings().then(setPrivacy).catch(() => {});
    api.inbox.getPreferences().then(setNotifPrefs).catch(() => {});
  }, []);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((p) => (p === msg ? '' : p)), 2600);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        {(
          [
            ['pro', 'Planos Pro e Ultra'],
            ['priv', 'Privacidade e dados'],
            ['notif', 'Notificações'],
            ['help', 'Ajuda e suporte'],
            ['about', 'Sobre o Vito'],
          ] as Array<[StorePage, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setPage(id)}
            className={`h-9 px-4 rounded-full text-xs font-semibold border transition-colors ${
              page === id
                ? 'bg-[var(--ink)] text-[var(--bg)] border-[var(--ink)]'
                : 'bg-[var(--bg)] text-[var(--ink)] border-[var(--line)]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {page === 'pro' && (
        <StorePlansView
          subscription={subscription}
          selectedPlan={selectedPlan}
          billing={billing}
          onSelectPlan={setSelectedPlan}
          onBillingChange={setBilling}
          onSubscribed={setSubscription}
          onToast={showToast}
        />
      )}

      {page === 'priv' && (
        <StorePrivacyView
          privacy={privacy}
          onPrivacyChange={setPrivacy}
          exportPeriod={exportPeriod}
          exportFrom={exportFrom}
          exportTo={exportTo}
          exportBusy={exportBusy}
          onExportPeriodChange={setExportPeriod}
          onExportFromChange={setExportFrom}
          onExportToChange={setExportTo}
          onExportBusyChange={setExportBusy}
          deleteOpen={deleteOpen}
          deleteText={deleteText}
          onDeleteOpenToggle={() => setDeleteOpen((v) => !v)}
          onDeleteTextChange={setDeleteText}
          onDeleteConfirm={async () => {
            await api.store.deleteAccount(deleteText.trim().toUpperCase()).catch(() => {});
            showToast('Conta agendada para exclusão em 30 dias');
            setDeleteOpen(false);
            setTimeout(() => onLogout?.(), 800);
          }}
          onToast={showToast}
        />
      )}

      {page === 'notif' && (
        <div className="rounded-2xl bg-[var(--bg)] border border-[var(--line)] divide-y divide-[var(--line)]">
          {NOTIFICATION_CATEGORY_ROWS.map((r) => {
            const on = !!notifPrefs[r.key];
            return (
              <div key={r.key} className="p-4 flex items-center justify-between">
                <div>
                  <b className="text-sm block">{r.label}</b>
                  <span className="text-xs text-[var(--muted)]">{r.desc}</span>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const next = { ...notifPrefs, [r.key]: !on };
                    setNotifPrefs(next);
                    await api.inbox.updatePreferences({ [r.key]: !on }).catch(() => {});
                  }}
                  className={`w-11 h-6 rounded-full p-0.5 transition-colors ${
                    on ? 'bg-[var(--acc)]' : 'bg-[var(--line)]'
                  }`}
                >
                  <div
                    className={`w-5 h-5 rounded-full bg-white transition-transform ${
                      on ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {page === 'help' && <StoreHelpView onToast={showToast} />}

      {page === 'about' && <StoreAboutView />}

      {toast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 px-4 py-2 rounded-full bg-[var(--ink)] text-[var(--bg)] text-xs font-semibold shadow-lg z-50">
          {toast}
        </div>
      )}
    </div>
  );
};
