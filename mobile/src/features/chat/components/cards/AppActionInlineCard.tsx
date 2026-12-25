import React, { useEffect, useState } from 'react';
import { Share, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ChatCardPayload } from '../../../../types';
import { useTheme } from '../../../../context/ThemeContext';
import { useMascotSkin } from '../../../../context/MascotSkinContext';
import { parseMascotSkin } from '../../../../components/mascot/mascotPalettes';
import { api } from '../../../../services/api';
import {
  navigateToIntegrations,
  navigateToTab,
} from '../../../../navigation/navigationRef';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import { IntegrationAppIcon } from '../../../profile/components/IntegrationAppIcon';

const autoAppliedCardIds = new Set<string>();

function isFreshMessage(timestamp?: string): boolean {
  if (!timestamp) return false;
  const ms = new Date(timestamp).getTime();
  if (Number.isNaN(ms)) return false;
  return Date.now() - ms < 45_000;
}

interface AppActionInlineCardProps {
  card: ChatCardPayload & { data?: Record<string, unknown> };
  messageTimestamp?: string;
}

/**
 * Card interativo para configurações internas do Vito acionadas pelo chat:
 * mudar tema (auto-aplicado em mensagens recentes), abrir integração ou tela de configuração.
 */
export const AppActionInlineCard: React.FC<AppActionInlineCardProps> = ({ card, messageTimestamp }) => {
  const { colors, setThemeMode } = useTheme();
  const { setSkin } = useMascotSkin();
  const cardKey = card.id || `${String(card.data?.action ?? '')}:${String(card.data?.value ?? '')}`;
  const [applied, setApplied] = useState(() => Boolean(card.id && autoAppliedCardIds.has(card.id)));

  const data = (card.data ?? {}) as Record<string, unknown>;
  const action = String(data.action ?? '');
  const appId = typeof data.app_id === 'string' ? data.app_id : '';
  const hasAppLogo = action === 'open_integration' && Boolean(appId) && appId !== 'integrations';

  useEffect(() => {
    if (action !== 'set_theme') return;
    if (autoAppliedCardIds.has(cardKey)) return;
    if (!isFreshMessage(messageTimestamp)) return;
    const next = String(data.value ?? 'system') as 'light' | 'dark' | 'system';
    autoAppliedCardIds.add(cardKey);
    setThemeMode(next);
    setApplied(true);
  }, [action, cardKey, data.value, messageTimestamp, setThemeMode]);

  const handlePress = async () => {
    if (action === 'set_theme') {
      const next = String(data.value ?? 'system') as 'light' | 'dark' | 'system';
      setThemeMode(next);
      setApplied(true);
      return;
    }
    if (action === 'set_mascot_skin') {
      const skinJson = typeof data.skin_json === 'string' ? data.skin_json : '';
      if (skinJson) {
        await setSkin(parseMascotSkin(skinJson));
      }
      setApplied(true);
      return;
    }
    if (action === 'export_data') {
      try {
        const bundle = await api.store.exportAccountData();
        const jsonStr = JSON.stringify(bundle, null, 2);
        await Share.share({
          title: 'Meus dados Vito (LGPD)',
          message: jsonStr,
        });
        setApplied(true);
      } catch {
        navigateToTab('profile');
      }
      return;
    }
    if (action === 'open_integration') {
      navigateToIntegrations();
      return;
    }
    if (action === 'open_screen') {
      const screen = String(data.screen ?? '').toLowerCase();
      if (screen === 'integrations' || screen === 'integracoes') {
        navigateToIntegrations();
      } else if (screen === 'calendar' || screen === 'agenda') {
        navigateToTab('calendar');
      } else if (screen === 'tasks' || screen === 'tarefas') {
        navigateToTab('tasks');
      } else if (screen === 'finance' || screen === 'financas') {
        navigateToTab('finance');
      } else if (screen === 'bots' || screen === 'triggers' || screen === 'rotinas') {
        navigateToTab('triggers');
      } else if (screen === 'booking' || screen === 'reunioes' || screen === 'meetings') {
        navigateToTab('booking');
      } else if (screen === 'chat') {
        navigateToTab('chat');
      } else {
        navigateToTab('profile');
      }
    }
  };

  return (
    <View style={[styles.card, { borderColor: colors.line, backgroundColor: colors.surf }]}>
      <View style={[styles.iconBox, { backgroundColor: colors.bg }]}>
        {hasAppLogo ? (
          <IntegrationAppIcon id={appId} name={appId} size={22} />
        ) : (
          <ProtoUiIcon
            name={action === 'set_theme' ? 'dark-mode' : action === 'set_mascot_skin' ? 'palette' : 'settings'}
            size={20}
            color={colors.ink}
          />
        )}
      </View>
      <View style={styles.meta}>
        <Text style={[styles.title, { color: colors.ink }]} numberOfLines={1}>
          {card.title}
        </Text>
        {card.subtitle ? (
          <Text style={[styles.subtitle, { color: colors.muted }]} numberOfLines={2}>
            {card.subtitle}
          </Text>
        ) : null}
      </View>
      <TouchableOpacity
        onPress={() => void handlePress()}
        style={[
          styles.btn,
          { backgroundColor: applied ? colors.greenBg || '#10b98122' : colors.ink },
        ]}
      >
        <Text style={[styles.btnText, { color: applied ? colors.acc || '#10b981' : colors.bg }]}>
          {applied ? 'Aplicado' : card.action_label || 'Abrir'}
        </Text>
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 12,
    borderRadius: 18,
    borderWidth: 1,
    marginTop: 6,
  },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  meta: { flex: 1, gap: 2 },
  title: { fontSize: 13.5, fontWeight: '600' },
  subtitle: { fontSize: 11.5, lineHeight: 15 },
  btn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
  },
  btnText: { fontSize: 12, fontWeight: '600' },
});
