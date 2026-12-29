import React, { useEffect, useState } from 'react';
import {
  Alert,
  Linking,
  SafeAreaView,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as Updates from 'expo-updates';
import { useNavigation, useRoute } from '@react-navigation/native';
import { SubScreenHeader } from '../../../components/common/Header';
import { useTheme } from '../../../context/ThemeContext';
import { getCenteredContentStyle, useResponsiveLayout } from '../../../utils/device/responsiveLayout';
import { useAuth } from '../../../context/AuthContext';
import { api } from '../../../services/api';
import { copyToClipboard } from '../../../utils/device/clipboard';
import {
  openStoreAppRating,
  readOsPermissionsSnapshot,
  requestOsPermission,
} from '../utils/storePermissionsSync';
import {
  DEFAULT_NOTIFICATION_PREFS,
  NotificationCategoryPreferences,
} from '../../notifications/services/notificationsApi';
import {
  BillingCycle,
  DEFAULT_PRIVACY_SETTINGS,
  ExportFilterPayload,
  PrivacyPermissionsState,
  PrivacySettingsState,
  UserSubscriptionState,
} from '../services/storeComplianceApi';
import type { StorePage } from '../../../navigation/screensNav';
import { StorePrivView } from '../components/StoreProPrivViews';
import { StoreAboutView, StoreHelpView, StoreNotifView } from '../components/StoreInfoViews';
import { StoreActiveSheet, StoreSheets } from '../components/StoreSheets';
import appJson from '../../../../app.json';

const PAGE_HEADERS: Record<StorePage, [string, string]> = {
  pro: ['Planos do Vito', 'Escolha o plano ideal'],
  priv: ['Privacidade e dados', 'Você no controle'],
  notif: ['Notificações', 'O que o Vito pode te avisar'],
  help: ['Ajuda', 'Guias rápidos e suporte'],
  about: ['Sobre e termos', 'Versão, termos de uso e privacidade'],
};

export const StoreScreen: React.FC = () => {
  const { colors } = useTheme();
  const layout = useResponsiveLayout();
  const { logout } = useAuth();
  const navigation = useNavigation();
  const route = useRoute<{ key: string; name: string; params?: { page?: StorePage } }>();
  const page: StorePage = route.params?.page === 'pro' ? 'priv' : route.params?.page || 'priv';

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
  const [activeSheet, setActiveSheet] = useState<StoreActiveSheet>(null);
  const [exportDone, setExportDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [toast, setToast] = useState('');

  const handleCheckUpdate = async () => {
    setCheckingUpdate(true);
    try {
      if (!Updates.isEnabled) {
        Alert.alert('Atualizações OTA', 'Ativo apenas em builds standalone.');
        return;
      }
      const res = await Updates.checkForUpdateAsync();
      if (res.isAvailable) {
        await Updates.fetchUpdateAsync();
        await Updates.reloadAsync();
      } else {
        showToast('Você já está na versão mais recente.');
      }
    } catch {
      showToast('Não foi possível verificar atualizações agora.');
    } finally {
      setCheckingUpdate(false);
    }
  };

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((p) => (p === msg ? '' : p)), 2600);
  };

  useEffect(() => {
    if (page === 'priv' || page === 'notif') {
      api.store
        .getPrivacySettings()
        .then(async (s) => {
          const syncedPerms = await readOsPermissionsSnapshot(s.permissions);
          setPrivacy({ ...s, permissions: syncedPerms });
        })
        .catch(() => {
          void readOsPermissionsSnapshot(DEFAULT_PRIVACY_SETTINGS.permissions).then((perms) => {
            setPrivacy((prev) => ({ ...prev, permissions: perms }));
          });
        });
      if (page === 'notif') {
        api.inbox.getPreferences().then((p) => setNotifPrefs(p)).catch(() => {});
      }
    }
  }, [page]);

  const appVersion =
    (appJson as { expo?: { version?: string } })?.expo?.version ?? '1.0.0';
  const [title, subtitle] = PAGE_HEADERS[page];

  const handleStartTrial = async () => {
    setBusy(true);
    try {
      const sub = await api.store.subscribe(selectedPlan, billing);
      setSubscription(sub);
      showToast(`Teste grátis do Vito ${selectedPlan === 'pro' ? 'Pro' : 'Ultra'} ativado`);
    } catch {
      showToast('Não foi possível iniciar o teste agora. Tente novamente.');
    } finally {
      setBusy(false);
    }
  };

  const handleRestore = async () => {
    showToast('Buscando compras…');
    try {
      const res = await api.store.restorePurchases();
      if (res.restored && res.subscription) {
        setSubscription(res.subscription);
        showToast('Assinatura restaurada');
      } else {
        showToast('Nenhuma compra anterior encontrada');
      }
    } catch {
      showToast('Não foi possível verificar compras agora');
    }
  };

  const handleTogglePerm = async (k: keyof PrivacyPermissionsState) => {
    const prevPrivacy = privacy;
    const enabling = !privacy.permissions[k];
    let nextVal = enabling;
    if (enabling) {
      const granted = await requestOsPermission(k);
      if (granted === false) {
        nextVal = false;
        showToast('Ative esta permissão nos ajustes do aparelho.');
        void Linking.openSettings().catch(() => {});
      } else if (granted === true) {
        nextVal = true;
      }
    } else {
      showToast('Para revogar permissões do sistema, ajuste nas configurações do aparelho.');
      void Linking.openSettings().catch(() => {});
    }
    const next: PrivacySettingsState = {
      ...privacy,
      permissions: { ...privacy.permissions, [k]: nextVal },
    };
    setPrivacy(next);
    try {
      await api.store.updatePrivacySettings(next);
    } catch {
      setPrivacy(prevPrivacy);
      showToast('Falha ao salvar configuração de permissão');
    }
  };

  const handleExport = () => {
    setExportDone(false);
    setActiveSheet('export');
  };

  const handleExportPdf = async (filter: ExportFilterPayload) => {
    try {
      const link = await api.store.createExportPdfLink(filter);
      await Linking.openURL(link.downloadUrl);
      setExportDone(true);
      showToast('Download do PDF iniciado');
    } catch {
      showToast('Não foi possível gerar o PDF agora.');
    }
  };

  const handleExportJson = async (filter: ExportFilterPayload) => {
    try {
      const link = await api.store.createExportJsonLink(filter);
      await Linking.openURL(link.downloadUrl);
      setExportDone(true);
      showToast('Download do JSON iniciado');
    } catch {
      try {
        const bundle = await api.store.exportAccountData(filter);
        const jsonStr = JSON.stringify(bundle, null, 2);
        if (jsonStr.length > 250_000) {
          await copyToClipboard(jsonStr);
          setExportDone(true);
          showToast('JSON grande copiado para a área de transferência');
          return;
        }
        await Share.share({
          title: 'Meus dados Vito (LGPD)',
          message: jsonStr,
        });
        setExportDone(true);
        showToast('Cópia JSON dos seus dados pronta');
      } catch {
        showToast('Não foi possível exportar os dados agora.');
      }
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      <SubScreenHeader
        title={title}
        subtitle={subtitle}
        onPressBack={() => navigation.goBack()}
      />

      <ScrollView contentContainerStyle={[styles.content, getCenteredContentStyle(layout)]}>
        {page === 'priv' && (
          <StorePrivView
            privacy={privacy}
            onTogglePermission={handleTogglePerm}
            onToggleAi={async () => {
              const prev = privacy;
              const next = { ...privacy, ai_processing_enabled: !privacy.ai_processing_enabled };
              setPrivacy(next);
              try {
                await api.store.updatePrivacySettings(next);
              } catch {
                setPrivacy(prev);
                showToast('Falha ao atualizar preferência de IA');
              }
            }}
            onToggleDiag={async () => {
              const prev = privacy;
              const next = { ...privacy, analytics_enabled: !privacy.analytics_enabled };
              setPrivacy(next);
              try {
                await api.store.updatePrivacySettings(next);
              } catch {
                setPrivacy(prev);
                showToast('Falha ao atualizar diagnósticos');
              }
            }}
            onExport={handleExport}
            onDeleteAccount={() => setActiveSheet('delete')}
          />
        )}
        {page === 'notif' && (
          <StoreNotifView
            prefs={notifPrefs}
            systemNotifAllowed={privacy.permissions.notifications}
            onTogglePref={async (k) => {
              const prev = notifPrefs;
              const next = { ...notifPrefs, [k]: !notifPrefs[k] };
              setNotifPrefs(next);
              try {
                await api.inbox.updatePreferences({ [k]: next[k] });
              } catch {
                setNotifPrefs(prev);
                showToast('Falha ao salvar preferência de notificação');
              }
            }}
          />
        )}
        {page === 'help' && (
          <StoreHelpView
            onOpenContact={() => setActiveSheet('contact')}
            onOpenReport={() => setActiveSheet('report')}
            onOpenRate={() => setActiveSheet('rate')}
          />
        )}
        {page === 'about' && (
          <StoreAboutView
            appVersion={appVersion}
            onOpenDoc={(d) => setActiveSheet(d)}
            checkingUpdate={checkingUpdate}
            onCheckUpdate={() => void handleCheckUpdate()}
          />
        )}
      </ScrollView>

      <StoreSheets
        activeSheet={activeSheet}
        onClose={() => setActiveSheet(null)}
        exportDone={exportDone}
        onExportPdf={handleExportPdf}
        onExportJson={handleExportJson}
        onSendSupport={async (msg) => {
          try {
            await api.store.sendSupportContact(msg);
            setActiveSheet(null);
            showToast('Mensagem registrada com sucesso.');
          } catch {
            showToast('Falha ao enviar mensagem. Tente novamente.');
          }
        }}
        onReportAi={async (reason) => {
          try {
            await api.store.reportAiContent(reason);
            setActiveSheet(null);
            showToast('Denúncia enviada. Obrigado!');
          } catch {
            showToast('Falha ao enviar denúncia.');
          }
        }}
        onRateApp={async (s) => {
          setActiveSheet(null);
          if (s >= 4) {
            try {
              await openStoreAppRating();
              showToast('Abrindo avaliação na loja…');
            } catch {
              showToast('Não foi possível abrir a loja neste aparelho.');
            }
          } else {
            try {
              await api.store.sendSupportContact(`Avaliação do app: ${s}/5 estrelas`, 'Avaliação do Vito');
              showToast('Feedback enviado. Obrigado!');
            } catch {
              showToast('Não foi possível enviar o feedback agora.');
            }
          }
        }}
        onConfirmDelete={async (confirmation) => {
          try {
            await api.store.deleteAccount(confirmation);
            setActiveSheet(null);
            showToast('Conta agendada para exclusão em 30 dias');
            setTimeout(() => logout(), 700);
          } catch {
            showToast('Não foi possível agendar a exclusão. Verifique e tente novamente.');
          }
        }}
      />

      {!!toast && (
        <View style={[styles.toast, { backgroundColor: colors.ink }]}>
          <Text style={[styles.toastText, { color: colors.bg }]}>{toast}</Text>
        </View>
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1, position: 'relative' },
  content: { padding: 20, paddingBottom: 60 },
  toast: { position: 'absolute', bottom: 24, alignSelf: 'center', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 999 },
  toastText: { fontFamily: 'Inter_600SemiBold', fontSize: 13, fontWeight: '600' },
});
