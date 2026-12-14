import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { VitoGlassSurface } from '../../../../components/glass';
import { VitoSwitch } from '../../../../components/ui/VitoSwitch';
import { useTheme } from '../../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import { api } from '../../../../services/api';
import { hapticFeedback } from '../../../../theme/motion';
import { v5Radii } from '../../../../theme/tokens';
import { PressableScale } from '../../../../theme/vitoMotion';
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
        if (active) setFeedback('Não foi possível verificar a atualização automática.');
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
          setFeedback('Atualização automática ativada com sucesso.');
        } else {
          setManualUrlHint(true);
          setFeedback('Copie o link abaixo e cole nas notificações do painel da sua conexão bancária.');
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
        setFeedback('Atualização automática desativada.');
      }
    } catch {
      setFeedback('Não foi possível alterar agora. Tente novamente em instantes.');
    } finally {
      setBusy(false);
    }
  };

  const handleCopyUrl = async () => {
    if (!cfg?.webhook_url) return;
    const ok = await copyToClipboard(cfg.webhook_url);
    setFeedback(
      ok
        ? 'Link copiado. Cole nas notificações do painel da sua conexão.'
        : 'Não foi possível copiar o link.',
    );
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
            ? 'Novo link de segurança gerado e atualizado automaticamente.'
            : 'Novo link gerado. Substitua o link anterior no painel da sua conexão.',
        );
      } else {
        setFeedback('Novo link gerado.');
      }
      setCfg(nextCfg);
    } catch {
      setFeedback('Não foi possível gerar um novo link agora.');
    } finally {
      setBusy(false);
    }
  };

  const enabled = Boolean(cfg?.enabled);

  return (
    <VitoGlassSurface variant="card" borderRadius={v5Radii.card} style={localStyles.wrapper}>
      <View style={localStyles.headerRow}>
        <View style={[styles.chip, { backgroundColor: enabled ? colors.greenBg : colors.surface }]}>
          <ProtoUiIcon name="bolt" size={18} color={enabled ? colors.acc : colors.muted} />
        </View>
        <View style={styles.rowBody}>
          <Text style={[styles.rowTitle, { color: colors.ink }]}>Atualização automática</Text>
          <Text style={[styles.rowMeta, { color: colors.muted }]}>
            Mantém saldo e gastos em dia assim que houver movimentação
          </Text>
        </View>
        {loading || busy ? (
          <ActivityIndicator size="small" color={colors.ink} />
        ) : (
          <VitoSwitch
            value={enabled}
            onValueChange={(v) => void handleToggle(v)}
            accessibilityLabel="Atualização automática"
          />
        )}
      </View>

      {cfg && (
        <View style={[localStyles.statusRow, { borderTopColor: colors.line }]}>
          <Text style={[styles.rowMeta, { color: enabled ? colors.acc : colors.muted }]}>
            {enabled
              ? cfg.pluggy_webhook_id
                ? 'Ativo · Sincronização automática'
                : 'Ativo · Falta colar o link no painel da conexão'
              : 'Desativado · Atualiza ao abrir ou tocar em atualizar'}
          </Text>
          {!!cfg.last_triggered_at && (
            <Text style={[styles.rowMeta, { color: colors.muted }]}>
              Última atualização automática {formatRelativeSync(cfg.last_triggered_at)}
            </Text>
          )}
        </View>
      )}

      {enabled && cfg && (
        <View style={localStyles.actionsRow}>
          <PressableScale
            onPress={() => {
              hapticFeedback.selection();
              void handleCopyUrl();
            }}
            accessibilityRole="button"
          >
            <VitoGlassSurface variant="chip" borderRadius={999} style={localStyles.smallBtn}>
              <ProtoUiIcon name="content-copy" size={13} color={colors.ink} />
              <Text style={[localStyles.smallBtnText, { color: colors.ink }]}>
                {manualUrlHint ? 'Copiar link de atualização' : 'Copiar link'}
              </Text>
            </VitoGlassSurface>
          </PressableScale>
          <PressableScale
            onPress={() => {
              hapticFeedback.selection();
              void handleRotate();
            }}
            disabled={busy}
            accessibilityRole="button"
          >
            <VitoGlassSurface variant="chip" borderRadius={999} style={localStyles.smallBtn}>
              <ProtoUiIcon name="refresh" size={13} color={colors.ink} />
              <Text style={[localStyles.smallBtnText, { color: colors.ink }]}>Gerar novo link</Text>
            </VitoGlassSurface>
          </PressableScale>
        </View>
      )}

      {!!feedback && (
        <Text style={[styles.rowMeta, { color: colors.muted, marginTop: 8 }]}>{feedback}</Text>
      )}
    </VitoGlassSurface>
  );
};

const localStyles = StyleSheet.create({
  wrapper: { marginTop: 12, padding: 16 },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  statusRow: { marginTop: 10, paddingTop: 10, borderTopWidth: 1, gap: 2 },
  actionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  smallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  smallBtnText: { fontFamily: 'Geist_500Medium', fontSize: 12.5 },
});
