import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import { useTheme } from '../../../../context/ThemeContext';
import { api } from '../../../../services/api';
import {
  clearPassportOAuthTokens,
  consumePassportJustConnectedFlag,
  getPassportOAuthTokens,
  getValidPassportAccessToken,
  loginWithPluggyPassportOAuth,
} from '../../services/passportMcpOAuth';
import { probePassportMcp } from '../../services/passportMcpClient';
import { ActionButton, ErrorText, StatusBanner } from './byokUi';

interface PassportMcpConnectCardProps {
  visible: boolean;
  onSynced?: () => void;
}

/** Emblema vetorial estilizado do Pluggy Passport. */
const PluggyLogoMark: React.FC<{ size?: number }> = ({ size = 36 }) => (
  <Svg width={size} height={size} viewBox="0 0 32 32" fill="none">
    <Rect width={32} height={32} rx={9} fill="#EF4156" />
    <Path
      d="M11 9.5h6.2c3.2 0 5.3 1.9 5.3 4.9 0 3-2.1 4.9-5.3 4.9H14v4.2h-3V9.5zm3 7.2h3c1.6 0 2.5-.8 2.5-2.3 0-1.5-.9-2.3-2.5-2.3h-3v4.6z"
      fill="#FFFFFF"
    />
    <Circle cx={22.2} cy={22.2} r={2.2} fill="#FFFFFF" />
  </Svg>
);

/**
 * Conexão direta com o Pluggy Passport em 1 clique (experiência padrão para usuário final).
 * Ao entrar, importa automaticamente bancos, contas, cartões, extrato e investimentos.
 */
export const PassportMcpConnectCard: React.FC<PassportMcpConnectCardProps> = ({
  visible,
  onSynced,
}) => {
  const { colors } = useTheme();
  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');

  const syncFromPassport = useCallback(
    async (accessToken: string) => {
      const report = await probePassportMcp(accessToken);
      if (report.syncPayloads.length === 0) {
        setStatusMessage(
          'Conta conectada! Conecte ao menos um banco no Pluggy Passport e toque em Atualizar.',
        );
        return;
      }
      for (const payload of report.syncPayloads) {
        await api.finance.sync(payload);
      }
      await api.finance.syncCalendarNow().catch(() => {});
      const banks = report.syncPayloads.length;
      const accounts = report.accounts.length;
      const txs = report.transactions.length;
      setStatusMessage(
        `${banks} ${banks === 1 ? 'banco' : 'bancos'}, ${accounts} ${accounts === 1 ? 'conta' : 'contas'} e ${txs} lançamentos atualizados.`,
      );
      onSynced?.();
    },
    [onSynced],
  );

  useEffect(() => {
    if (!visible) return;
    let alive = true;
    const justConnected = consumePassportJustConnectedFlag();
    void getPassportOAuthTokens().then((tokens) => {
      if (!alive) return;
      const hasToken = Boolean(tokens?.accessToken);
      setConnected(hasToken);
      if (hasToken && justConnected && tokens?.accessToken) {
        setBusy(true);
        setError('');
        void syncFromPassport(tokens.accessToken)
          .catch((err) => {
            if (alive) {
              setError(err instanceof Error ? err.message : 'Não foi possível importar seus bancos agora.');
            }
          })
          .finally(() => {
            if (alive) setBusy(false);
          });
      }
    });
    return () => {
      alive = false;
    };
  }, [syncFromPassport, visible]);

  const handleConnect = useCallback(async () => {
    setBusy(true);
    setError('');
    setStatusMessage('');
    try {
      const tokens = await loginWithPluggyPassportOAuth();
      setConnected(true);
      await syncFromPassport(tokens.accessToken);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível conectar ao Pluggy Passport.');
    } finally {
      setBusy(false);
    }
  }, [syncFromPassport]);

  const handleRefreshNow = useCallback(async () => {
    setBusy(true);
    setError('');
    setStatusMessage('');
    try {
      const token = await getValidPassportAccessToken();
      if (!token) {
        setConnected(false);
        setError('Sua sessão expirou. Entre novamente no Pluggy Passport.');
        return;
      }
      await syncFromPassport(token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível atualizar seus bancos agora.');
    } finally {
      setBusy(false);
    }
  }, [syncFromPassport]);

  const handleDisconnect = useCallback(async () => {
    setBusy(true);
    setError('');
    setStatusMessage('');
    try {
      await clearPassportOAuthTokens(true);
      setConnected(false);
    } finally {
      setBusy(false);
    }
  }, []);

  return (
    <View style={[styles.card, { backgroundColor: colors.surfaceContainerLow, borderColor: colors.line }]}>
      <View style={styles.brandRow}>
        <PluggyLogoMark size={36} />
        <View style={styles.brandTextWrap}>
          <Text style={[styles.title, { color: colors.ink }]}>Pluggy Passport</Text>
          <Text style={[styles.subtitle, { color: colors.muted }]}>
            Conexão direta · Open Finance
          </Text>
        </View>
      </View>

      <Text style={[styles.desc, { color: colors.muted }]}>
        Entre na sua conta Pluggy Passport para trazer seus bancos, cartões e extrato automaticamente, em modo somente leitura.
      </Text>

      {!connected ? (
        <ActionButton
          primary
          icon="open-in-new"
          label={busy ? 'Conectando...' : 'Entrar com Pluggy Passport'}
          busy={busy}
          onPress={() => void handleConnect()}
          style={{ marginTop: 6 }}
        />
      ) : (
        <View style={{ gap: 10, marginTop: 4 }}>
          <StatusBanner
            kind={busy ? 'loading' : 'ok'}
            title={busy ? 'Sincronizando seus bancos...' : 'Pluggy Passport conectado'}
            subtitle={statusMessage || 'Seus bancos são atualizados automaticamente.'}
          />
          <ActionButton
            primary
            icon="sync"
            label="Atualizar bancos agora"
            busy={busy}
            onPress={() => void handleRefreshNow()}
          />
          <Pressable
            onPress={() => void handleDisconnect()}
            disabled={busy}
            accessibilityRole="button"
            style={({ pressed }) => [styles.disconnectBtn, { opacity: pressed ? 0.65 : 1 }]}
          >
            <ProtoUiIcon name="delete-outline" size={16} color={colors.red} />
            <Text style={[styles.disconnectText, { color: colors.red }]}>Desconectar conta</Text>
          </Pressable>
        </View>
      )}

      {error ? <ErrorText message={error} /> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    marginTop: 8,
    padding: 18,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  brandTextWrap: { flex: 1, minWidth: 0 },
  title: { fontFamily: 'Inter_600SemiBold', fontSize: 17, fontWeight: '600' },
  subtitle: { fontFamily: 'Inter_400Regular', fontSize: 12.5, marginTop: 1 },
  desc: { fontFamily: 'Inter_400Regular', fontSize: 13.5, lineHeight: 19.5 },
  disconnectBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
  },
  disconnectText: { fontFamily: 'Inter_500Medium', fontSize: 13.5 },
});
