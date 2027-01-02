import React, { useCallback, useEffect, useState } from 'react';
import { Alert, DeviceEventEmitter, RefreshControl, SafeAreaView, ScrollView, Text, TouchableOpacity, View } from 'react-native';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../../context/AuthContext';
import { useMascotSkin } from '../../../context/MascotSkinContext';
import { useTheme } from '../../../context/ThemeContext';
import { MascotStudioModal } from '../../../components/mascot/MascotStudioModal';
import { PressableScale, StaggerItem } from '../../../theme/vitoMotion';
import { getSoftShadow } from '../../../theme/surfaces';
import { getCenteredContentStyle, useResponsiveLayout } from '../../../utils/device/responsiveLayout';
import { api } from '../../../services/api';
import {
  getCachedIntegrationsSnapshot,
  getCachedIntegrationsSnapshotSync,
  refreshIntegrationsSnapshot,
  subscribeIntegrationsSnapshot,
} from '../services/integrationsSummaryStore';
import {
  getCachedProfileSnapshot,
  getCachedProfileSnapshotSync,
  loadProfileBlocksProgressively,
} from '../services/profileSummaryLoader';
import {
  clearCustomAvatar,
  loadProfileAvatarOverride,
  resolveEffectiveAvatarUrl,
  saveCustomAvatar,
  useGoogleAvatar,
} from '../services/profileAvatarStorage';
import { navigateToScreen } from '../../../navigation/screensNav';
import { ProfileUserCard } from '../components/ProfileUserCard';
import { ProfileAccountSection } from '../components/sections/ProfileAccountSection';
import { PhoneEditModal } from '../components/PhoneEditModal';
import { ProfileEditSheet } from '../components/ProfileEditSheet';
import { ConnectedDevicesModal } from '../components/ConnectedDevicesModal';
import { ProfileLogoutSheet } from '../components/ProfileLogoutSheet';
import { profileStyles as styles } from './ProfileScreen.styles';
import appJson from '../../../../app.json';

interface ProfileScreenProps {
  refreshing?: boolean;
  onRefresh?: () => void;
  onDataChanged?: () => void;
  showBackHeader?: boolean;
}

export const ProfileScreen: React.FC<ProfileScreenProps> = ({
  refreshing = false,
  onRefresh,
  onDataChanged,
  showBackHeader = false,
}) => {
  const { user, logout, updateUserAvatar } = useAuth();
  const { skin, setSkin } = useMascotSkin();
  const { colors, isDark } = useTheme();
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const layout = useResponsiveLayout();

  const [phoneVisible, setPhoneVisible] = useState(false);
  const [profileEditVisible, setProfileEditVisible] = useState(false);
  const [devicesVisible, setDevicesVisible] = useState(false);
  const [mascotStudioVisible, setMascotStudioVisible] = useState(false);
  const [logoutSheetOpen, setLogoutSheetOpen] = useState(false);
  const initialInt = getCachedIntegrationsSnapshotSync();
  const initialProf = getCachedProfileSnapshotSync();
  const [userPhone, setUserPhone] = useState(user?.phone || initialProf?.userPhone || '');
  const [connectedAppsCount, setConnectedAppsCount] = useState<number>(initialInt?.totalConnected ?? 0);
  const [availableAppsCount, setAvailableAppsCount] = useState<number>(initialInt?.totalAvailable ?? 0);
  const [hasIntSummary, setHasIntSummary] = useState<boolean>(Boolean(initialInt));
  const [autonomyLabel, setAutonomyLabel] = useState(
    initialProf?.autonomyLabel || 'Modo Assistido · Equilibrado'
  );
  const [voiceLabel, setVoiceLabel] = useState(initialProf?.voiceLabel || 'Voz Feminina');
  const [memorySummary, setMemorySummary] = useState(initialProf?.memorySummary || '');
  const [sessionsCount, setSessionsCount] = useState<number | null>(
    initialProf?.sessionsCount ?? null
  );
  const [planLabel, setPlanLabel] = useState(
    initialProf?.planLabel || 'Plano gratuito · 7 dias grátis'
  );
  const [planCta, setPlanCta] = useState(initialProf?.planCta || 'Assinar');
  const [avatarOverride, setAvatarOverride] = useState<{ customUri: string | null; hideGoogle: boolean }>({
    customUri: null,
    hideGoogle: false,
  });

  useEffect(() => {
    let active = true;
    setAvatarOverride({ customUri: null, hideGoogle: false });
    void loadProfileAvatarOverride(user?.id).then((loaded) => {
      if (active) setAvatarOverride(loaded);
    });
    return () => {
      active = false;
    };
  }, [user?.id]);

  useEffect(() => {
    if (user?.phone) setUserPhone(user.phone);
  }, [user?.phone]);

  useEffect(() => {
    let active = true;
    void getCachedIntegrationsSnapshot().then((snap) => {
      if (!active || !snap) return;
      setConnectedAppsCount(snap.totalConnected);
      setAvailableAppsCount(snap.totalAvailable);
      setHasIntSummary(true);
    });
    void getCachedProfileSnapshot().then((prof) => {
      if (!active || !prof) return;
      if (prof.autonomyLabel) setAutonomyLabel(prof.autonomyLabel);
      if (prof.voiceLabel) setVoiceLabel(prof.voiceLabel);
      if (prof.memorySummary) setMemorySummary(prof.memorySummary);
      if (typeof prof.sessionsCount === 'number') setSessionsCount(prof.sessionsCount);
      if (prof.planLabel) setPlanLabel(prof.planLabel);
      if (prof.planCta) setPlanCta(prof.planCta);
      if (prof.userPhone) setUserPhone((prev: string) => prev || prof.userPhone || '');
    });
    const unsubscribe = subscribeIntegrationsSnapshot((snap) => {
      if (!active) return;
      setConnectedAppsCount(snap.totalConnected);
      setAvailableAppsCount(snap.totalAvailable);
      setHasIntSummary(true);
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const loadStatuses = useCallback(async () => {
    loadProfileBlocksProgressively({
      onAutonomy: setAutonomyLabel,
      onVoice: setVoiceLabel,
      onPhone: (phone) => setUserPhone((prev: string) => prev || phone),
      onSessions: setSessionsCount,
      onMemory: setMemorySummary,
      onPlan: (label, cta) => {
        setPlanLabel(label);
        setPlanCta(cta);
      },
    });
    void refreshIntegrationsSnapshot()
      .then((snap) => {
        setConnectedAppsCount(snap.totalConnected);
        setAvailableAppsCount(snap.totalAvailable);
        setHasIntSummary(true);
      })
      .catch(() => null);
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadStatuses();
    }, [loadStatuses])
  );

  const name = user?.name?.trim() || 'Usuário';
  const email = user?.email?.trim() || 'Sem e-mail cadastrado';
  const googleAvatarUrl =
    (user as { avatar_url?: string; picture?: string } | null)?.avatar_url ||
    (user as { avatar_url?: string; picture?: string } | null)?.picture ||
    null;
  const effectiveAvatarUrl = resolveEffectiveAvatarUrl(
    googleAvatarUrl,
    avatarOverride.customUri,
    avatarOverride.hideGoogle,
    api.getBaseUrl()
  );
  const appVersion = (appJson as { expo?: { version?: string } })?.expo?.version ?? '1.0.0';

  const body = (
    <ScrollView
      style={[styles.scroll, { backgroundColor: 'transparent' }]}
      contentContainerStyle={[
        styles.content,
        getCenteredContentStyle(layout),
        { paddingBottom: Math.max(insets.bottom, 16) + 120 },
      ]}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        onRefresh ? (
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.ink} />
        ) : undefined
      }
    >
      {!showBackHeader && (
        <View style={styles.pageHeader}>
          <Text style={[styles.pageTitle, { color: colors.ink }]}>Você</Text>
          <Text style={[styles.pageSub, { color: colors.muted }]}>
            Conta, conexões e o seu Vito
          </Text>
        </View>
      )}

      <StaggerItem index={0}>
        <ProfileUserCard
          name={name}
          email={email}
          phone={userPhone}
          avatarUrl={effectiveAvatarUrl}
          googleAvatarUrl={googleAvatarUrl}
          onSelectCustomAvatar={(uri) => {
            const uid = user?.id;
            setAvatarOverride({ customUri: uri, hideGoogle: false });
            void (async () => {
              try {
                const uploaded = await api.uploadAvatar(uri);
                await saveCustomAvatar(uid, uploaded.avatar_url);
                setAvatarOverride({ customUri: uploaded.avatar_url, hideGoogle: false });
                await updateUserAvatar(uploaded.avatar_url);
              } catch (err) {
                setAvatarOverride({ customUri: null, hideGoogle: false });
                await useGoogleAvatar(uid);
                Alert.alert(
                  'Foto de perfil',
                  err instanceof Error ? err.message : 'Não foi possível salvar a foto na sua conta.'
                );
              } finally {
                DeviceEventEmitter.emit('vito:avatar-updated');
              }
            })();
          }}
          onUseGoogleAvatar={() => {
            const uid = user?.id;
            setAvatarOverride({ customUri: null, hideGoogle: false });
            void (async () => {
              await api.deleteAvatar().catch(() => {});
              await useGoogleAvatar(uid);
              try {
                const me = await api.getMe();
                const nextUrl = (me?.user as { avatar_url?: string } | undefined)?.avatar_url ?? null;
                await updateUserAvatar(nextUrl);
              } catch {
                DeviceEventEmitter.emit('vito:avatar-updated');
              }
            })();
          }}
          onRemoveAvatar={() => {
            const uid = user?.id;
            setAvatarOverride({ customUri: null, hideGoogle: true });
            void (async () => {
              await api.deleteAvatar().catch(() => {});
              await clearCustomAvatar(uid);
              await updateUserAvatar(null);
            })();
          }}
          onEditPhone={() => setPhoneVisible(true)}
          onEditProfile={() => setProfileEditVisible(true)}
        />
      </StaggerItem>

      {/* Conta e autonomia */}
      <StaggerItem index={1}>
        <Text style={[styles.lbl, { color: colors.muted }]}>Conta e autonomia</Text>
        <View
          style={[
            styles.lst,
            getSoftShadow(isDark, 'card'),
            { backgroundColor: colors.surfaceContainerLow, borderColor: colors.hairline },
          ]}
        >
          <PressableScale style={styles.li} onPress={() => navigateToScreen('behavior')}>
            <View style={styles.liIconSlot}><ProtoUiIcon name="tune" size={22} color={colors.muted} /></View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.liTitle, { color: colors.ink }]}>Autonomia e comportamento</Text>
              <Text style={[styles.liMeta, { color: colors.muted }]}>{autonomyLabel}</Text>
            </View>
            <ProtoUiIcon name="chevron-right" size={18} color={colors.muted} />
          </PressableScale>

          <View style={[styles.divider, { backgroundColor: colors.hairline }]} />

          <PressableScale style={styles.li} onPress={() => setDevicesVisible(true)}>
            <View style={styles.liIconSlot}><ProtoUiIcon name="devices" size={22} color={colors.muted} /></View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.liTitle, { color: colors.ink }]}>Dispositivos</Text>
              <Text style={[styles.liMeta, { color: colors.muted }]}>
                {sessionsCount !== null
                  ? `${sessionsCount} aparelho(s) conectado(s)`
                  : '1 aparelho conectado'}
              </Text>
            </View>
            <ProtoUiIcon name="chevron-right" size={18} color={colors.muted} />
          </PressableScale>

          <View style={[styles.divider, { backgroundColor: colors.hairline }]} />

          <PressableScale style={styles.li} onPress={() => navigateToScreen('integrations')}>
            <View style={styles.liIconSlot}><ProtoUiIcon name="extension" size={22} color={colors.muted} /></View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.liTitle, { color: colors.ink }]}>Conexões</Text>
              <Text style={[styles.liMeta, { color: colors.muted }]}>
                Apps, provedores de IA e modelo num lugar só
              </Text>
            </View>
            <Text style={[styles.liMeta, { color: colors.muted }]}>
              {hasIntSummary ? `${connectedAppsCount} ativas` : '…'}
            </Text>
            <ProtoUiIcon name="chevron-right" size={18} color={colors.muted} />
          </PressableScale>
        </View>
      </StaggerItem>

      {/* Seu Vito */}
      <StaggerItem index={2}>
        <Text style={[styles.lbl, { color: colors.muted }]}>Seu Vito</Text>
        <View
          style={[
            styles.lst,
            getSoftShadow(isDark, 'card'),
            { backgroundColor: colors.surfaceContainerLow, borderColor: colors.hairline },
          ]}
        >
          <PressableScale style={styles.li} onPress={() => navigateToScreen('memory', { from: 'profile' })}>
            <View style={styles.liIconSlot}>
              <ProtoUiIcon name="psychology" size={22} color={colors.muted} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.liTitle, { color: colors.ink }]}>Memória do Vito</Text>
              <Text style={[styles.liMeta, { color: colors.muted }]}>
                {memorySummary ? `${memorySummary} · ver e editar` : 'Temas, episódios e fatos · ver e editar'}
              </Text>
            </View>
            <ProtoUiIcon name="chevron-right" size={18} color={colors.muted} />
          </PressableScale>

          <View style={[styles.divider, { backgroundColor: colors.hairline }]} />

          <PressableScale style={styles.li} onPress={() => navigateToScreen('voiceSettings')}>
            <View style={styles.liIconSlot}>
              <ProtoUiIcon name="record-voice-over" size={22} color={colors.muted} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.liTitle, { color: colors.ink }]}>Voz e ativação</Text>
              <Text style={[styles.liMeta, { color: colors.muted }]}>{voiceLabel}</Text>
            </View>
            <ProtoUiIcon name="chevron-right" size={18} color={colors.muted} />
          </PressableScale>

          <View style={[styles.divider, { backgroundColor: colors.hairline }]} />

          <PressableScale style={styles.li} onPress={() => setMascotStudioVisible(true)}>
            <View style={styles.liIconSlot}>
              <ProtoUiIcon name="palette" size={22} color={colors.muted} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.liTitle, { color: colors.ink }]}>Aparência</Text>
              <Text style={[styles.liMeta, { color: colors.muted }]}>
                Tema e personalização do mascote
              </Text>
            </View>
            <ProtoUiIcon name="chevron-right" size={18} color={colors.muted} />
          </PressableScale>
        </View>
      </StaggerItem>

      {/* Privacidade e ajuda -> #s-store & Rodapé */}
      <ProfileAccountSection
        appVersion={appVersion}
        onLogout={logout}
        onOpenLogoutSheet={() => setLogoutSheetOpen(true)}
      />

      <ProfileEditSheet
        visible={profileEditVisible}
        name={name}
        email={email}
        phone={userPhone}
        avatarUrl={effectiveAvatarUrl}
        onClose={() => setProfileEditVisible(false)}
        onEditPhone={() => setPhoneVisible(true)}
        onSelectAvatar={(uri) => {
          const uid = user?.id;
          setAvatarOverride({ customUri: uri, hideGoogle: false });
          void (async () => {
            try {
              const uploaded = await api.uploadAvatar(uri);
              await saveCustomAvatar(uid, uploaded.avatar_url);
              setAvatarOverride({ customUri: uploaded.avatar_url, hideGoogle: false });
              await updateUserAvatar(uploaded.avatar_url);
            } catch (err) {
              setAvatarOverride({ customUri: null, hideGoogle: false });
              await useGoogleAvatar(uid);
              Alert.alert(
                'Foto de perfil',
                err instanceof Error ? err.message : 'Não foi possível salvar a foto na sua conta.'
              );
            } finally {
              DeviceEventEmitter.emit('vito:avatar-updated');
            }
          })();
        }}
        onRemoveAvatar={() => {
          const uid = user?.id;
          setAvatarOverride({ customUri: null, hideGoogle: true });
          void (async () => {
            await api.deleteAvatar().catch(() => {});
            await clearCustomAvatar(uid);
            await updateUserAvatar(null);
          })();
        }}
      />
      <PhoneEditModal
        visible={phoneVisible}
        currentPhone={userPhone}
        userName={name}
        userEmail={email}
        onClose={() => setPhoneVisible(false)}
        onPhoneUpdated={(newPhone) => {
          setUserPhone(newPhone);
          onDataChanged?.();
        }}
      />
      <ConnectedDevicesModal
        visible={devicesVisible}
        onClose={() => setDevicesVisible(false)}
        onSessionsChanged={(count) => setSessionsCount(count)}
      />
      <MascotStudioModal
        visible={mascotStudioVisible}
        onClose={() => setMascotStudioVisible(false)}
        initialSkin={skin}
        onSaveSkin={setSkin}
      />
      <ProfileLogoutSheet
        visible={logoutSheetOpen}
        onClose={() => setLogoutSheetOpen(false)}
        onConfirmLogout={() => {
          setLogoutSheetOpen(false);
          logout();
        }}
      />
    </ScrollView>
  );

  if (!showBackHeader) return body;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={styles.sbar}>
        <TouchableOpacity
          style={[styles.rb, { backgroundColor: colors.surfaceContainer }]}
          onPress={() => navigation.goBack()}
          accessibilityLabel="Voltar"
        >
          <ProtoUiIcon name="arrow-back" size={20} color={colors.ink} />
        </TouchableOpacity>
        <View style={{ flex: 1 }}>
          <Text style={[styles.sbarTitle, { color: colors.ink }]}>Você</Text>
          <Text style={[styles.sbarSub, { color: colors.muted }]}>Conta, conexões e o seu Vito</Text>
        </View>
      </View>
      {body}
    </SafeAreaView>
  );
};
