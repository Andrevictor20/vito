import React, { useState, useEffect, useCallback } from 'react';
import {
  StyleSheet,
  View,
  Text,
  ScrollView,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { VitoGlassSurface } from '../../../components/glass';
import { ProtoUiIcon, type ProtoUiIconName } from '../../../icons/ProtoUiIcons';
import { useTheme } from '../../../context/ThemeContext';
import { api } from '../../../services/api';
import { PressableScale } from '../../../theme/vitoMotion';
import { UserSession } from '../../../types';
import { VitoSheet } from '../../../components/ui/VitoSheet';
import { withHexAlpha } from '../../finance/utils/financeHelpers';

interface ConnectedDevicesModalProps {
  visible: boolean;
  onClose: () => void;
  onSessionsChanged?: (count: number) => void;
}

const getDeviceIcon = (os?: string, deviceName?: string): ProtoUiIconName => {
  const lowerOs = (os || '').toLowerCase();
  const lowerName = (deviceName || '').toLowerCase();
  if (lowerOs.includes('android') || lowerName.includes('android') || lowerOs.includes('ios') || lowerName.includes('iphone')) {
    return 'smartphone';
  }
  return 'devices';
};

const formatLastUsed = (iso?: string): string => {
  if (!iso) return 'Agora mesmo';
  try {
    const dt = new Date(iso);
    if (isNaN(dt.getTime())) return 'Recente';
    return dt.toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return 'Recente';
  }
};

export const ConnectedDevicesModal: React.FC<ConnectedDevicesModalProps> = ({
  visible,
  onClose,
  onSessionsChanged,
}) => {
  const { colors } = useTheme();
  const [sessions, setSessions] = useState<UserSession[]>([]);
  const [loading, setLoading] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [revokingAll, setRevokingAll] = useState(false);

  const loadSessions = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getSessions();
      const list = res?.sessions || [];
      setSessions(list);
      onSessionsChanged?.(list.length);
    } catch (err: any) {
      console.warn('[ConnectedDevicesModal] Falha ao listar sessões:', err);
    } finally {
      setLoading(false);
    }
  }, [onSessionsChanged]);

  useEffect(() => {
    if (visible) {
      loadSessions();
    }
  }, [visible, loadSessions]);

  const handleRevokeSession = (session: UserSession) => {
    Alert.alert(
      'Desconectar Dispositivo',
      `Deseja encerrar o acesso de "${session.device_name || 'Dispositivo'}"?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Desconectar',
          style: 'destructive',
          onPress: async () => {
            setRevokingId(session.id);
            try {
              await api.revokeSession(session.id);
              await loadSessions();
            } catch (err: any) {
              Alert.alert('Erro', err?.message || 'Não foi possível revogar a sessão.');
            } finally {
              setRevokingId(null);
            }
          },
        },
      ]
    );
  };

  const handleRevokeOthers = () => {
    Alert.alert(
      'Desconectar Outros Dispositivos',
      'Todos os outros aparelhos precisarão fazer login novamente. Este dispositivo continuará conectado.',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Desconectar Todos',
          style: 'destructive',
          onPress: async () => {
            setRevokingAll(true);
            try {
              await api.revokeOtherSessions();
              await loadSessions();
            } catch (err: any) {
              Alert.alert('Erro', err?.message || 'Não foi possível desconectar os outros aparelhos.');
            } finally {
              setRevokingAll(false);
            }
          },
        },
      ]
    );
  };

  const otherSessionsCount = sessions.filter((s) => !s.is_current).length;

  return (
    <VitoSheet
      visible={visible}
      onClose={onClose}
      title="Dispositivos Conectados"
      subtitle="Gerencie suas sessões ativas e proteja sua conta"
    >
      {loading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={[styles.loadingText, { color: colors.onSurfaceVariant }]}>
            Verificando sessões ativas...
          </Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          {sessions.length === 0 ? (
            <VitoGlassSurface variant="card" borderRadius={22} style={styles.emptyCard}>
              <View style={[styles.emptyIconBox, { backgroundColor: withHexAlpha(colors.ink, 0.06) }]}>
                <ProtoUiIcon name="devices" size={24} color={colors.muted} />
              </View>
              <Text style={[styles.emptyTitle, { color: colors.ink }]}>
                Nenhuma sessão ativa encontrada
              </Text>
              <Text style={[styles.emptyText, { color: colors.muted }]}>
                Quando você acessar o Vito em outros aparelhos, eles aparecerão listados aqui.
              </Text>
            </VitoGlassSurface>
          ) : (
            sessions.map((session) => (
              <VitoGlassSurface
                key={session.id}
                variant="card"
                borderRadius={20}
                style={[
                  styles.sessionCard,
                  session.is_current && { borderColor: colors.acc, borderWidth: 1.5 },
                ]}
              >
                <View style={styles.sessionLeft}>
                  <View
                    style={[
                      styles.iconBox,
                      {
                        backgroundColor: session.is_current
                          ? colors.greenBg
                          : withHexAlpha(colors.ink, 0.06),
                      },
                    ]}
                  >
                    <ProtoUiIcon
                      name={getDeviceIcon(session.device_name, session.device_name)}
                      size={20}
                      color={session.is_current ? colors.acc : colors.muted}
                    />
                  </View>
                  <View style={styles.sessionMeta}>
                    <View style={styles.titleRow}>
                      <Text style={[styles.deviceName, { color: colors.ink }]} numberOfLines={1}>
                        {session.device_name || 'Dispositivo Vito'}
                      </Text>
                      {session.is_current && (
                        <View style={[styles.currentBadge, { backgroundColor: colors.greenBg }]}>
                          <Text style={[styles.currentBadgeText, { color: colors.acc }]}>
                            Este aparelho
                          </Text>
                        </View>
                      )}
                    </View>
                    <Text style={[styles.subInfo, { color: colors.muted }]}>
                      {session.ip_address ? `IP ${session.ip_address}` : 'Sessão autenticada'}
                    </Text>
                    <Text style={[styles.lastUsedText, { color: colors.muted }]}>
                      Último acesso: {formatLastUsed(session.last_used_at)}
                    </Text>
                  </View>
                </View>

                {!session.is_current && (
                  <PressableScale
                    onPress={() => handleRevokeSession(session)}
                    disabled={revokingId === session.id}
                    accessibilityRole="button"
                    accessibilityLabel={`Desconectar ${session.device_name}`}
                  >
                    <VitoGlassSurface variant="chip" borderRadius={14} style={styles.revokeButton}>
                      {revokingId === session.id ? (
                        <ActivityIndicator size="small" color={colors.red} />
                      ) : (
                        <Text style={[styles.revokeButtonText, { color: colors.red }]}>
                          Desconectar
                        </Text>
                      )}
                    </VitoGlassSurface>
                  </PressableScale>
                )}
              </VitoGlassSurface>
            ))
          )}

          {otherSessionsCount > 0 && (
            <PressableScale
              style={[
                styles.revokeAllButton,
                { backgroundColor: colors.redBg, borderColor: withHexAlpha(colors.red, 0.35) },
              ]}
              onPress={handleRevokeOthers}
              disabled={revokingAll}
              accessibilityRole="button"
              accessibilityLabel="Desconectar de todos os outros dispositivos"
            >
              {revokingAll ? (
                <ActivityIndicator size="small" color={colors.red} />
              ) : (
                <>
                  <ProtoUiIcon name="phonelink-erase" size={18} color={colors.red} />
                  <Text style={[styles.revokeAllText, { color: colors.red }]}>
                    Desconectar outros dispositivos ({otherSessionsCount})
                  </Text>
                </>
              )}
            </PressableScale>
          )}
        </ScrollView>
      )}
    </VitoSheet>
  );
};

const styles = StyleSheet.create({
  loadingContainer: { padding: 40, alignItems: 'center', justifyContent: 'center', gap: 12 },
  loadingText: { fontFamily: 'Geist', fontSize: 13 },
  scrollContent: { paddingVertical: 4, gap: 10, paddingBottom: 12 },
  emptyCard: { padding: 22, alignItems: 'center', gap: 8 },
  emptyIconBox: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { fontFamily: 'Geist_600SemiBold', fontSize: 14.5, textAlign: 'center' },
  emptyText: { fontFamily: 'Geist', fontSize: 12.5, lineHeight: 18, textAlign: 'center' },
  sessionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    gap: 10,
  },
  sessionLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
  iconBox: { width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  sessionMeta: { flex: 1, gap: 2 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  deviceName: { fontFamily: 'Geist_600SemiBold', fontSize: 14 },
  currentBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10 },
  currentBadgeText: { fontFamily: 'Geist_600SemiBold', fontSize: 10.5 },
  subInfo: { fontFamily: 'Geist', fontSize: 12 },
  lastUsedText: { fontFamily: 'Geist', fontSize: 11.5 },
  revokeButton: {
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  revokeButtonText: { fontFamily: 'Geist_600SemiBold', fontSize: 12 },
  revokeAllButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    paddingHorizontal: 16,
    borderRadius: 999,
    borderWidth: 1,
    marginTop: 6,
  },
  revokeAllText: { fontFamily: 'Geist_600SemiBold', fontSize: 13 },
});
