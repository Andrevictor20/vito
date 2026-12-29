import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Clipboard,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { HeaderRoundButton, SubScreenHeader } from '../../../components/common/Header';
import { useTheme } from '../../../context/ThemeContext';
import { api } from '../../../services/api';
import { getCenteredContentStyle, useResponsiveLayout } from '../../../utils/device/responsiveLayout';
import { hapticFeedback } from '../../../theme/motion';
import { v6Radii } from '../../../theme/tokens';

interface McpConnectionItem {
  id: string;
  client_id: string;
  client_name: string;
  token_prefix: string;
  scopes: string[];
  last_used_at?: string;
  created_at: string;
  expires_at: string;
}

const SCOPE_LABELS: Record<string, string> = {
  chat: 'Conversar',
  'inspect:ai': 'Inspecionar IA',
  read: 'Ler dados',
  'write:reversible': 'Editar reversível',
  'confirm:explicit': 'Confirmar ações',
};

function formatDate(iso?: string): string {
  if (!iso) return 'nunca usado';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

/**
 * Tela "Conexões de Agentes (MCP)" (Plano 6.5):
 * Lista clientes OAuth 2.1 conectados ao servidor /mcp, permite revogar em 1 toque
 * e copia o snippet de conexão sem expor nenhum token em texto plano.
 */
export const McpAccessScreen: React.FC = () => {
  const { colors } = useTheme();
  const layout = useResponsiveLayout();
  const navigation = useNavigation();
  const [items, setItems] = useState<McpConnectionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [toast, setToast] = useState('');

  const mcpUrl = `${api.getBaseUrl().replace(/\/+$/, '')}/mcp`;
  const configSnippet = JSON.stringify({ mcpServers: { vito: { url: mcpUrl } } }, null, 2);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((prev) => (prev === msg ? '' : prev)), 2600);
  }, []);

  const loadConnections = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.request<{ connections: McpConnectionItem[] }>('/api/v1/mcp/connections');
      setItems(res?.connections || []);
    } catch {
      showToast('Não consegui carregar as conexões MCP.');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadConnections();
  }, [loadConnections]);

  const handleRevoke = async (item: McpConnectionItem) => {
    hapticFeedback.light();
    setRevokingId(item.id);
    try {
      await api.request(`/api/v1/mcp/connections/${item.id}`, { method: 'DELETE' });
      setItems((prev) => prev.filter((c) => c.id !== item.id));
      showToast(`${item.client_name} revogado.`);
    } catch {
      showToast('Falha ao revogar conexão.');
    } finally {
      setRevokingId(null);
    }
  };

  const handleCopySnippet = () => {
    hapticFeedback.light();
    Clipboard.setString(configSnippet);
    showToast('Configuração copiada!');
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: colors.bg }]}>
      <SubScreenHeader
        title="Conexões MCP"
        onPressBack={() => navigation.goBack()}
        rightAction={<HeaderRoundButton icon="refresh" onPress={loadConnections} accessibilityLabel="Atualizar conexões" size={20} />}
      />
      <ScrollView
        contentContainerStyle={[styles.scroll, getCenteredContentStyle(layout)]}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.card, { borderBottomColor: colors.hairline }]}>
          <Text style={[styles.sectionTitle, { color: colors.ink }]}>
            Conectar ao Antigravity, Cursor ou Claude
          </Text>
          <Text style={[styles.caption, { color: colors.muted }]}>
            Cole este trecho na configuração MCP do seu agente. A autenticação usa OAuth 2.1 + PKCE no navegador (zero token manual).
          </Text>
          <View style={[styles.codeBox, { backgroundColor: colors.surfaceContainerHigh }]}>
            <Text style={[styles.codeText, { color: colors.ink }]} selectable>
              {configSnippet}
            </Text>
          </View>
          <TouchableOpacity
            accessibilityRole="button"
            onPress={handleCopySnippet}
            style={[styles.primaryBtn, { backgroundColor: colors.ink }]}
          >
            <Text style={[styles.primaryBtnText, { color: colors.bg }]}>Copiar configuração</Text>
          </TouchableOpacity>
        </View>

        <Text style={[styles.listHeading, { color: colors.muted }]}>
          Agentes autorizados ({items.length})
        </Text>

        {loading ? (
          <ActivityIndicator style={{ marginTop: 24 }} color={colors.ink} />
        ) : items.length === 0 ? (
          <View style={styles.emptyBox}>
            <Text style={[styles.caption, { color: colors.muted }]}>
              Nenhum agente conectado ainda. Adicione a URL acima no seu cliente MCP e autorize pelo navegador.
            </Text>
          </View>
        ) : (
          <View style={styles.group}>
            {items.map((item, idx) => (
              <React.Fragment key={item.id}>
                {idx > 0 && <View style={[styles.divider, { backgroundColor: colors.hairline }]} />}
                <View style={styles.groupItem}>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.clientName, { color: colors.ink }]}>{item.client_name}</Text>
                    <TouchableOpacity
                      accessibilityRole="button"
                      disabled={revokingId === item.id}
                      onPress={() => handleRevoke(item)}
                      style={[styles.revokeBtn, { borderColor: colors.error }]}
                    >
                      <Text style={[styles.revokeText, { color: colors.error }]}>
                        {revokingId === item.id ? 'Revogando...' : 'Revogar acesso'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                  <Text style={[styles.metaText, { color: colors.muted }]}>
                    Conectado em {formatDate(item.created_at)} · Último uso: {formatDate(item.last_used_at)}
                  </Text>
                  <View style={styles.chipsWrap}>
                    {(item.scopes || []).map((sc) => (
                      <View key={sc} style={[styles.chip, { backgroundColor: colors.surfaceContainerHigh }]}>
                        <Text style={[styles.chipText, { color: colors.ink }]}>{SCOPE_LABELS[sc] || sc}</Text>
                      </View>
                    ))}
                  </View>
                </View>
              </React.Fragment>
            ))}
          </View>
        )}
      </ScrollView>

      {toast !== '' && (
        <View style={[styles.toast, { backgroundColor: colors.ink }]}>
          <Text style={[styles.toastText, { color: colors.bg }]}>{toast}</Text>
        </View>
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 40 },
  card: { paddingHorizontal: 0, paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth, gap: 12 },
  emptyBox: { paddingVertical: 8 },
  group: { backgroundColor: 'transparent' },
  groupItem: { paddingHorizontal: 0, paddingVertical: 14, gap: 8 },
  divider: { height: StyleSheet.hairlineWidth, marginLeft: 0 },
  sectionTitle: { fontFamily: 'Inter_500Medium', fontSize: 15, fontWeight: '500' },
  caption: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 19 },
  codeBox: { borderRadius: v6Radii.md, padding: 12 },
  codeText: { fontSize: 12, fontFamily: 'monospace' },
  primaryBtn: { borderRadius: v6Radii.pill, paddingVertical: 12, alignItems: 'center' },
  primaryBtnText: { fontFamily: 'Inter_500Medium', fontSize: 13.5, fontWeight: '500' },
  listHeading: { fontFamily: 'Inter_500Medium', fontSize: 12.5, fontWeight: '500', letterSpacing: 0.1, marginTop: 26, marginBottom: 8, marginLeft: 4 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  clientName: { fontFamily: 'Inter_500Medium', fontSize: 15, fontWeight: '500', flex: 1 },
  metaText: { fontFamily: 'Inter_400Regular', fontSize: 12.5 },
  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: v6Radii.pill },
  chipText: { fontFamily: 'Inter_500Medium', fontSize: 11.5, fontWeight: '500' },
  revokeBtn: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: v6Radii.pill, borderWidth: StyleSheet.hairlineWidth },
  revokeText: { fontFamily: 'Inter_500Medium', fontSize: 12, fontWeight: '500' },
  toast: { position: 'absolute', bottom: 24, left: 24, right: 24, borderRadius: 12, paddingVertical: 12, alignItems: 'center' },
  toastText: { fontFamily: 'Inter_600SemiBold', fontSize: 13, fontWeight: '600' },
});
