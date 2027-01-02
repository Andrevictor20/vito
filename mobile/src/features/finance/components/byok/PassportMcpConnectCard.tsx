import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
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
import {
  probePassportMcp,
  type PassportMcpProbeReport,
} from '../../services/passportMcpClient';
import { ActionButton, ErrorText, StatusBanner } from './byokUi';

interface PassportMcpConnectCardProps {
  visible: boolean;
  onSynced?: () => void;
}

/**
 * Opção alternativa direta na tela de cadastro Pluggy:
 * login OAuth 2.1 + PKCE no Pluggy Passport com captura via MCP (`mcp.passport.pluggy.ai/mcp`).
 * Tokens ficam exclusivamente no SecureStore do aparelho (Zero IP Leak).
 */
export const PassportMcpConnectCard: React.FC<PassportMcpConnectCardProps> = ({
  visible,
  onSynced,
}) => {
  const { colors } = useTheme();
  const [connected, setConnected] = useState(false);
  const [busy, setBusy] = useState(false);
  const [syncingVito, setSyncingVito] = useState(false);
  const [error, setError] = useState('');
  const [syncNote, setSyncNote] = useState('');
  const [copied, setCopied] = useState(false);
  const [report, setReport] = useState<PassportMcpProbeReport | null>(null);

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
        void probePassportMcp(tokens.accessToken)
          .then((res) => {
            if (alive) setReport(res);
          })
          .catch((err) => {
            if (alive) setError(err instanceof Error ? err.message : 'Erro ao consultar MCP.');
          })
          .finally(() => {
            if (alive) setBusy(false);
          });
      }
    });
    return () => {
      alive = false;
    };
  }, [visible]);

  const runProbe = useCallback(async (accessToken: string) => {
    const result = await probePassportMcp(accessToken);
    setReport(result);
    return result;
  }, []);

  const handleLoginAndProbe = useCallback(async () => {
    setBusy(true);
    setError('');
    setSyncNote('');
    try {
      const tokens = await loginWithPluggyPassportOAuth();
      setConnected(true);
      await runProbe(tokens.accessToken);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao conectar via Pluggy Passport OAuth.');
    } finally {
      setBusy(false);
    }
  }, [runProbe]);

  const handleProbeAgain = useCallback(async () => {
    setBusy(true);
    setError('');
    setSyncNote('');
    try {
      const token = await getValidPassportAccessToken();
      if (!token) {
        setConnected(false);
        setError('Sessão expirada. Faça login novamente no Pluggy Passport.');
        return;
      }
      await runProbe(token);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao consultar o servidor MCP do Pluggy Passport.');
    } finally {
      setBusy(false);
    }
  }, [runProbe]);

  const handleSyncToVito = useCallback(async () => {
    if (!report || report.syncPayloads.length === 0) return;
    setSyncingVito(true);
    setError('');
    setSyncNote('');
    try {
      for (const payload of report.syncPayloads) {
        await api.finance.sync(payload);
      }
      setSyncNote(
        `Sincronizado: ${report.syncPayloads.length} conexão(ões), ${report.accounts.length} conta(s) e ${report.transactions.length} transação(ões).`,
      );
      onSynced?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao enviar dados capturados para o Vito.');
    } finally {
      setSyncingVito(false);
    }
  }, [onSynced, report]);

  const handleDisconnect = useCallback(async () => {
    setBusy(true);
    setError('');
    setSyncNote('');
    try {
      await clearPassportOAuthTokens(true);
      setConnected(false);
      setReport(null);
    } finally {
      setBusy(false);
    }
  }, []);

  const handleCopyDiagnostics = useCallback(async () => {
    if (!report) return;
    const summary = {
      server: report.serverName,
      version: report.serverVersion,
      tools: report.tools.map((t) => ({
        name: t.name,
        description: t.description,
        params: Object.keys((t.inputSchema?.properties || {}) as Record<string, unknown>),
      })),
      counts: {
        connections: report.connections?.length ?? 0,
        accounts: report.accounts.length,
        creditCards: report.creditCards?.length ?? 0,
        transactions: report.transactions.length,
        investments: report.investments.length,
        syncPayloads: report.syncPayloads.length,
      },
      calls: report.toolCallLogs,
    };
    await Clipboard.setStringAsync(JSON.stringify(summary, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }, [report]);

  return (
    <View style={[styles.card, { backgroundColor: colors.surfaceContainerLow, borderColor: colors.line }]}>
      <View style={styles.headerRow}>
        <View style={styles.titleWrap}>
          <Text style={[styles.title, { color: colors.ink }]}>Conexão direta · Pluggy Passport</Text>
          <View style={[styles.badge, { backgroundColor: colors.greenBg, borderColor: colors.acc }]}>
            <Text style={[styles.badgeText, { color: colors.acc }]}>Beta · OAuth + MCP</Text>
          </View>
        </View>
      </View>

      <Text style={[styles.desc, { color: colors.muted }]}>
        Opção direta para teste: faça login na sua conta Pluggy Passport sem copiar Client ID, Secret ou Item ID. Os tokens OAuth ficam só neste aparelho.
      </Text>

      {!connected ? (
        <ActionButton
          primary
          icon="login"
          label="Entrar com Pluggy Passport (OAuth)"
          busy={busy}
          onPress={() => void handleLoginAndProbe()}
          style={{ marginTop: 6 }}
        />
      ) : (
        <View style={{ gap: 10, marginTop: 6 }}>
          <StatusBanner
            kind="ok"
            title="Pluggy Passport conectado via OAuth"
            subtitle="Sessão ativa localmente neste aparelho (sem envio de tokens ao servidor)."
          />
          <ActionButton
            primary
            icon="sync"
            label="Testar captura MCP agora"
            busy={busy}
            disabled={syncingVito}
            onPress={() => void handleProbeAgain()}
          />
          {report && report.syncPayloads.length > 0 ? (
            <ActionButton
              icon="cloud-upload"
              label={syncingVito ? 'Sincronizando no Vito...' : `Importar ${report.accounts.length} conta(s) para o Vito`}
              busy={syncingVito}
              disabled={busy}
              onPress={() => void handleSyncToVito()}
            />
          ) : null}
          <Pressable
            onPress={() => void handleDisconnect()}
            disabled={busy || syncingVito}
            accessibilityRole="button"
            style={({ pressed }) => [styles.disconnectBtn, { opacity: pressed ? 0.65 : 1 }]}
          >
            <ProtoUiIcon name="logout" size={15} color={colors.red} />
            <Text style={[styles.disconnectText, { color: colors.red }]}>Desconectar OAuth</Text>
          </Pressable>
        </View>
      )}

      {syncNote ? <StatusBanner kind="ok" title="Importação concluída" subtitle={syncNote} /> : null}
      {error ? <ErrorText message={error} /> : null}

      {report ? (
        <View style={[styles.diagBox, { borderColor: colors.hairline, backgroundColor: colors.surf }]}>
          <View style={styles.diagHeader}>
            <Text style={[styles.diagTitle, { color: colors.ink }]}>
              Diagnóstico MCP ({report.tools.length} tools)
            </Text>
            <Pressable onPress={() => void handleCopyDiagnostics()} hitSlop={8}>
              <Text style={[styles.copyLink, { color: colors.acc }]}>
                {copied ? 'Copiado!' : 'Copiar JSON'}
              </Text>
            </Pressable>
          </View>

          <Text style={[styles.diagLine, { color: colors.muted }]}>
            {`Bancos: ${report.connections?.length ?? 0} · Contas: ${report.accounts.length} · Cartões: ${report.creditCards?.length ?? 0} · Transações: ${report.transactions.length} · Invest.: ${report.investments.length}`}
          </Text>

          {report.tools.length > 0 ? (
            <Text style={[styles.diagTools, { color: colors.ink }]}>
              {`Tools: ${report.tools.map((t) => t.name).join(', ')}`}
            </Text>
          ) : null}

          {report.toolCallLogs.map((entry, idx) => (
            <Text
              key={`${entry.tool}-${idx}`}
              style={[styles.diagCall, { color: entry.ok ? colors.muted : colors.red }]}
              numberOfLines={2}
            >
              {entry.ok
                ? `✓ ${entry.tool}: ${entry.itemCount ?? 0} item(ns)`
                : `✗ ${entry.tool}: ${entry.error}`}
            </Text>
          ))}
        </View>
      ) : busy ? (
        <View style={styles.loadingRow}>
          <ActivityIndicator size="small" color={colors.muted} />
          <Text style={[styles.loadingText, { color: colors.muted }]}>
            Conectando ao Pluggy Passport MCP...
          </Text>
        </View>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    marginTop: 18,
    padding: 18,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 8,
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  titleWrap: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  title: { fontFamily: 'Inter_600SemiBold', fontSize: 15.5, fontWeight: '600' },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  badgeText: { fontFamily: 'Inter_600SemiBold', fontSize: 11, fontWeight: '600' },
  desc: { fontFamily: 'Inter_400Regular', fontSize: 13.5, lineHeight: 19 },
  disconnectBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
  },
  disconnectText: { fontFamily: 'Inter_500Medium', fontSize: 13 },
  diagBox: {
    marginTop: 6,
    padding: 12,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 5,
  },
  diagHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  diagTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 13 },
  copyLink: { fontFamily: 'Inter_600SemiBold', fontSize: 12.5 },
  diagLine: { fontFamily: 'Inter_500Medium', fontSize: 12.5 },
  diagTools: { fontFamily: 'Inter_400Regular', fontSize: 12, lineHeight: 17 },
  diagCall: { fontFamily: 'Inter_400Regular', fontSize: 11.5, lineHeight: 16 },
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  loadingText: { fontFamily: 'Inter_400Regular', fontSize: 12.5 },
});
