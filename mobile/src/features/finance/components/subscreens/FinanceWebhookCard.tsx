import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import { api } from '../../../../services/api';
import { copyToClipboard } from '../../../../utils/device/clipboard';
import { getKeys, restoreBackupKeys, type PluggyKeys } from '../../services/byokStore';
import type { FinanceWebhookConfigResponse } from '../../services/financeApi';
import {
  authenticate,
  createPluggyWebhook,
  deletePluggyWebhook,
  PluggyError,
} from '../../services/pluggyService';
import { formatRelativeSync } from '../../utils/financeHelpers';
import { subScreenStyles as styles } from './financeSubScreenStyles';

async function resolveLocalByokKeys(): Promise<PluggyKeys | null> {
  const keys = await getKeys();
  if (keys) return keys;
  return restoreBackupKeys();
}

export const FinanceWebhookCard: React.FC = () => {
  const { colors } = useTheme();
  const [cfg, setCfg] = useState<FinanceWebhookConfigResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [manualUrlHint, setManualUrlHint] = useState(false);
  const [feedback, setFeedback] = useState('');

  useEffect(() => {
    let active = true;
    api.finance
      .getWebhookConfig()
      .then((res) => {
        if (!active) return;
        setCfg(res);
        setManualUrlHint(res.enabled && !res.pluggy_webhook_id);
      })
      .catch(() => {
        if (active) setFeedback('Não foi possível carregar o status do webhook.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const registerInPluggy = async (
    targetCfg: FinanceWebhookConfigResponse,
  ): Promise<{ webhookId: string; mode: 'auto' | 'manual' }> => {
    const keys = await resolveLocalByokKeys();
    if (!keys) return { webhookId: '', mode: 'manual' };
    try {
      const apiKey = await authenticate(keys.clientId, keys.clientSecret);
      const created = await createPluggyWebhook(apiKey, targetCfg.webhook_url, targetCfg.secret, 'all');
      return { webhookId: created?.id ?? '', mode: created?.id ? 'auto' : 'manual' };
    } catch (err) {
      if (err instanceof PluggyError && err.kind === 'webhooks_api_disabled') {
        return { webhookId: '', mode: 'manual' };
      }
      throw err;
    }
  };

  const handleToggle = async (nextEnabled: boolean) => {
    if (busy) return;
    setBusy(true);
    setFeedback('');
    try {
      const current = cfg ?? (await api.finance.getWebhookConfig());
      if (nextEnabled) {
        const reg = await registerInPluggy(current);
        const updated = await api.finance.updateWebhookConfig({
          enabled: true,
          pluggy_webhook_id: reg.webhookId,
        });
        setCfg(updated);
        if (reg.mode === 'auto') {
          setManualUrlHint(false);
          setFeedback('Webhook registrado automaticamente na Pluggy.');
        } else {
          setManualUrlHint(true);
          setFeedback('Copie a URL abaixo e cole em Applications → Webhooks no painel da Pluggy.');
        }
      } else {
        if (current.pluggy_webhook_id) {
          const keys = await resolveLocalByokKeys();
          if (keys) {
            const apiKey = await authenticate(keys.clientId, keys.clientSecret).catch(() => '');
            if (apiKey) {
              await deletePluggyWebhook(apiKey, current.pluggy_webhook_id).catch(() => {});
            }
          }
        }
        const updated = await api.finance.updateWebhookConfig({ enabled: false, pluggy_webhook_id: '' });
        setCfg(updated);
        setManualUrlHint(false);
        setFeedback('Webhook desativado.');
      }
    } catch {
      setFeedback('Falha ao atualizar webhook. Tente novamente em instantes.');
    } finally {
      setBusy(false);
    }
  };

  const handleCopyUrl = async () => {
    if (!cfg?.webhook_url) return;
    const ok = await copyToClipboard(cfg.webhook_url);
    setFeedback(ok ? 'URL do webhook copiada.' : 'Não foi possível copiar a URL.');
  };

  const handleRotate = async () => {
    if (busy || !cfg) return;
    setBusy(true);
    setFeedback('');
    try {
      const oldWebhookId = cfg.pluggy_webhook_id;
      if (oldWebhookId) {
        const keys = await resolveLocalByokKeys();
        if (keys) {
          const apiKey = await authenticate(keys.clientId, keys.clientSecret).catch(() => '');
          if (apiKey) {
            await deletePluggyWebhook(apiKey, oldWebhookId).catch(() => {});
          }
        }
      }
      let nextCfg = await api.finance.rotateWebhookSecret();
      if (nextCfg.enabled) {
        const reg = await registerInPluggy(nextCfg);
        nextCfg = await api.finance.updateWebhookConfig({
          enabled: true,
          pluggy_webhook_id: reg.webhookId,
        });
        setManualUrlHint(reg.mode === 'manual');
        setFeedback(
          reg.mode === 'auto'
            ? 'Segredo renovado e atualizado na Pluggy.'
            : 'Segredo renovado. Atualize a URL no painel da Pluggy.',
        );
      } else {
        setFeedback('Segredo renovado.');
      }
      setCfg(nextCfg);
    } catch {
      setFeedback('Erro ao renovar segredo do webhook.');
    } finally {
      setBusy(false);
    }
  };

  const enabled = Boolean(cfg?.enabled);

  return (
    <View style={[styles.card2, localStyles.wrapper, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
      <View style={localStyles.headerRow}>
        <View style={[styles.chip, { backgroundColor: enabled ? colors.greenBg : colors.surface }]}>
          <ProtoUiIcon name="bolt" size={18} color={enabled ? colors.acc : colors.muted} />
        </View>
        <View style={styles.rowBody}>
          <Text style={[styles.rowTitle, { color: colors.ink }]}>Sincronização em tempo real (Webhook)</Text>
          <Text style={[styles.rowMeta, { color: colors.muted }]}>
            Recebe avisos da Pluggy sem configurar .env no servidor
          </Text>
        </View>
        {loading || busy ? (
          <ActivityIndicator size="small" color={colors.ink} />
        ) : (
          <Switch value={enabled} onValueChange={(v) => void handleToggle(v)} />
        )}
      </View>

      {cfg && (
        <View style={[localStyles.statusRow, { borderTopColor: colors.line }]}>
          <Text style={[styles.rowMeta, { color: enabled ? colors.acc : colors.muted }]}>
            {enabled
              ? cfg.pluggy_webhook_id
                ? 'Ativo · Registro automático BYOK'
                : 'Ativo · Cadastro manual via URL'
              : 'Inativo · Edge-Sync sob demanda'}
          </Text>
          {!!cfg.last_triggered_at && (
            <Text style={[styles.rowMeta, { color: colors.muted }]}>
              Último aviso {formatRelativeSync(cfg.last_triggered_at)}
            </Text>
          )}
        </View>
      )}

      {enabled && cfg && (
        <View style={localStyles.actionsRow}>
          <TouchableOpacity
            style={[localStyles.smallBtn, { borderColor: colors.hairline }]}
            onPress={() => void handleCopyUrl()}
            activeOpacity={0.75}
          >
            <ProtoUiIcon name="content-copy" size={13} color={colors.ink} />
            <Text style={[localStyles.smallBtnText, { color: colors.ink }]}>
              {manualUrlHint ? 'Copiar URL do Webhook' : 'Copiar URL'}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[localStyles.smallBtn, { borderColor: colors.hairline }]}
            onPress={() => void handleRotate()}
            disabled={busy}
            activeOpacity={0.75}
          >
            <ProtoUiIcon name="refresh" size={13} color={colors.ink} />
            <Text style={[localStyles.smallBtnText, { color: colors.ink }]}>Renovar segredo</Text>
          </TouchableOpacity>
        </View>
      )}

      {!!feedback && (
        <Text style={[styles.rowMeta, { color: colors.muted, marginTop: 8 }]}>{feedback}</Text>
      )}
    </View>
  );
};

const localStyles = StyleSheet.create({
  wrapper: { marginTop: 12 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  statusRow: { marginTop: 10, paddingTop: 10, borderTopWidth: 1, gap: 2 },
  actionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  smallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  smallBtnText: { fontSize: 12, fontWeight: '600' },
});
