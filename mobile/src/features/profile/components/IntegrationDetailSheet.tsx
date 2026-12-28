import React, { useState } from 'react';
import { Alert, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { VitoSheet } from '../../../components/ui/VitoSheet';
import { ProtoUiIcon, type ProtoUiIconName } from '../../../icons/ProtoUiIcons';
import { useTheme } from '../../../context/ThemeContext';
import { api } from '../../../services/api';
import { withHexAlpha } from '../../finance/utils/financeHelpers';
import type { ComposioAccountSummary } from '../screens/defaultVaultProviders';
import { integrationsStyles as styles } from '../screens/IntegrationsScreen.styles';
import { IntegrationAppIcon } from './IntegrationAppIcon';
import { WhatsAppTriggerAliasEditor } from './WhatsAppTriggerAliasEditor';
import { integrationDetailStyles as ds } from './IntegrationDetailSheet.styles';

export interface IntegrationDetailItem {
  id: string;
  name: string;
  desc: string;
  category: string;
  connected: boolean;
  actions: string[];
  detailSub?: string;
  logo?: string;
  icon?: ProtoUiIconName;
  color?: string;
  composioSlug?: string;
  composioAccounts?: ComposioAccountSummary[];
}

interface IntegrationDetailSheetProps {
  activeApp: IntegrationDetailItem | null;
  onClose: () => void;
  onConnectAction: (app: IntegrationDetailItem) => void;
  onConnectComposio?: (slug: string, alias?: string) => void;
  onDisconnectComposioAccount?: (accountId: string, label: string) => void;
  onReload: () => Promise<void>;
  showToast: (msg: string) => void;
}

export const IntegrationDetailSheet: React.FC<IntegrationDetailSheetProps> = ({
  activeApp,
  onClose,
  onConnectAction,
  onConnectComposio,
  onDisconnectComposioAccount,
  onReload,
  showToast,
}) => {
  const { colors } = useTheme();
  const [alias, setAlias] = useState('');
  const isComposio = Boolean(activeApp?.composioSlug);
  const accounts = activeApp?.composioAccounts || [];

  return (
    <VitoSheet
      visible={!!activeApp}
      onClose={() => {
        setAlias('');
        onClose();
      }}
      title={activeApp?.name || ''}
      subtitle={activeApp?.category || 'Integração'}
    >
      {activeApp && (
        <View style={styles.sheetBody}>
          <View style={ds.heroRow}>
            <View
              style={[
                ds.heroIconBox,
                { backgroundColor: withHexAlpha(activeApp.color || colors.ink, 0.1) },
              ]}
            >
              <IntegrationAppIcon
                id={activeApp.id}
                name={activeApp.name}
                logo={activeApp.logo}
                color={activeApp.color || colors.blue}
                size={28}
              />
            </View>
            <View style={ds.heroMeta}>
              <View style={ds.heroTitleRow}>
                <Text style={[ds.heroName, { color: colors.ink }]} numberOfLines={1}>
                  {activeApp.name}
                </Text>
                <View
                  style={[
                    ds.statusBadge,
                    {
                      backgroundColor: activeApp.connected
                        ? colors.greenBg || 'rgba(11,122,83,0.14)'
                        : withHexAlpha(colors.ink, 0.08),
                    },
                  ]}
                >
                  <View
                    style={[
                      ds.statusDot,
                      {
                        backgroundColor: activeApp.connected
                          ? colors.accents.emerald
                          : colors.muted,
                      },
                    ]}
                  />
                  <Text
                    style={[
                      ds.statusBadgeText,
                      {
                        color: activeApp.connected
                          ? colors.accents.emerald
                          : colors.muted,
                      },
                    ]}
                  >
                    {activeApp.connected ? 'Conectado' : 'Disponível'}
                  </Text>
                </View>
              </View>
              <Text style={[ds.heroCat, { color: colors.muted }]} numberOfLines={1}>
                {activeApp.category}
              </Text>
            </View>
          </View>

          <Text style={[ds.descText, { color: colors.muted }]}>
            {activeApp.connected ? activeApp.detailSub || activeApp.desc : activeApp.desc}
          </Text>

          <Text style={[ds.sectionLabel, { color: colors.muted }]}>O que o Vito pode fazer</Text>
          <View style={ds.capsWrap}>
            {activeApp.actions.map((a) => (
              <View key={a} style={[ds.capChip, { backgroundColor: colors.surfaceContainerHigh }]}>
                <ProtoUiIcon name="check" size={13} color={colors.acc} />
                <Text style={[ds.capText, { color: colors.ink }]}>{a}</Text>
              </View>
            ))}
          </View>

          {activeApp.id === 'wa' && (
            <WhatsAppTriggerAliasEditor showToast={showToast} />
          )}

          {isComposio && activeApp.composioSlug ? (
            <View>
              {accounts.length > 0 && (
                <View style={ds.accountsList}>
                  <Text style={[ds.sectionLabel, { color: colors.muted }]}>
                    Contas conectadas ({accounts.length})
                  </Text>
                  {accounts.map((acc, idx) => {
                    const identity = (acc.email || acc.account_label || '').trim();
                    const aliasTrimmed = (acc.alias || '').trim();
                    const fallbackLabel =
                      accounts.length === 1
                        ? `${activeApp.name} conectada`
                        : `${activeApp.name} · Conta ${idx + 1}`;
                    const label = aliasTrimmed || identity || fallbackLabel;
                    const secondaryInfo =
                      aliasTrimmed && identity && identity.toLowerCase() !== aliasTrimmed.toLowerCase()
                        ? `${identity} · Ativa`
                        : 'Ativa · OAuth';
                    return (
                      <View
                        key={acc.id}
                        style={ds.accountCard}
                      >
                        <View style={ds.accountAvatar}>
                          <ProtoUiIcon name="person-outline" size={17} color={colors.ink} />
                        </View>
                        <View style={ds.accountInfo}>
                          <Text style={[ds.accountTitle, { color: colors.ink }]} numberOfLines={1}>
                            {label}
                          </Text>
                          <View style={ds.accountSubRow}>
                            <View
                              style={[
                                ds.statusDot,
                                { backgroundColor: colors.accents.emerald },
                              ]}
                            />
                            <Text style={[ds.accountSub, { color: colors.muted }]} numberOfLines={1}>
                              {secondaryInfo}
                            </Text>
                          </View>
                        </View>
                        <TouchableOpacity
                          style={[ds.removePill, { backgroundColor: colors.redBg }]}
                          accessibilityRole="button"
                          accessibilityLabel={`Remover conta ${label}`}
                          onPress={() => {
                            Alert.alert(
                              'Remover conta',
                              `Deseja desconectar "${label}" de ${activeApp.name}?`,
                              [
                                { text: 'Cancelar', style: 'cancel' },
                                {
                                  text: 'Remover',
                                  style: 'destructive',
                                  onPress: () =>
                                    onDisconnectComposioAccount?.(
                                      acc.id,
                                      `${activeApp.name} (${label})`
                                    ),
                                },
                              ]
                            );
                          }}
                        >
                          <Text style={[ds.removePillText, { color: colors.red }]}>Remover</Text>
                        </TouchableOpacity>
                      </View>
                    );
                  })}
                </View>
              )}

              <TextInput
                style={[
                  ds.aliasInput,
                  {
                    backgroundColor: colors.surf,
                    borderColor: colors.line,
                    color: colors.ink,
                  },
                ]}
                value={alias}
                onChangeText={setAlias}
                placeholder="Apelido opcional (ex.: Pessoal, Trabalho)"
                placeholderTextColor={colors.muted}
              />
              {activeApp.composioSlug === 'googlecalendar' && accounts.length > 0 && (
                <TouchableOpacity
                  style={[ds.ctaPrimary, { backgroundColor: colors.ink, marginBottom: 10 }]}
                  onPress={async () => {
                    try {
                      await api.syncCalendar('composio_googlecalendar');
                      await onReload();
                      onClose();
                      showToast('Google Agenda sincronizado agora');
                    } catch {
                      showToast('Falha ao sincronizar Google Agenda');
                    }
                  }}
                >
                  <ProtoUiIcon name="refresh" size={17} color={colors.bg} />
                  <Text style={[ds.ctaText, { color: colors.bg }]}>Sincronizar</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity
                style={[ds.ctaPrimary, { backgroundColor: colors.ink }]}
                onPress={() => {
                  const chosen = alias.trim();
                  setAlias('');
                  onConnectComposio?.(activeApp.composioSlug!, chosen || undefined);
                }}
              >
                <ProtoUiIcon name="add" size={18} color={colors.bg} />
                <Text style={[ds.ctaText, { color: colors.bg }]}>
                  {accounts.length > 0 ? 'Adicionar outra conta' : `Conectar ${activeApp.name}`}
                </Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={ds.ctaRow}>
              {activeApp.connected && (
                <TouchableOpacity
                  style={[ds.ctaPrimary, { backgroundColor: colors.ink }]}
                  onPress={async () => {
                    const target = activeApp;
                    try {
                      if (target.id === 'gcal') await api.syncCalendar('google');
                      else if (target.id === 'gmail') await api.gmail.scanEmails();
                      else if (target.id === 'wa') await api.getWhatsAppStatus();
                      await onReload();
                      onClose();
                      showToast(`${target.name} sincronizado agora`);
                    } catch {
                      onClose();
                      showToast(`Falha ao sincronizar ${target.name}`);
                    }
                  }}
                >
                  <ProtoUiIcon name="refresh" size={17} color={colors.bg} />
                  <Text style={[ds.ctaText, { color: colors.bg }]}>Sincronizar</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity
                style={[
                  activeApp.connected ? ds.ctaSecondary : ds.ctaPrimary,
                  activeApp.connected ? { borderColor: colors.red } : { backgroundColor: colors.ink },
                ]}
                onPress={() => onConnectAction(activeApp)}
              >
                <Text style={[ds.ctaText, { color: activeApp.connected ? colors.red : colors.bg }]}>
                  {activeApp.connected ? 'Desconectar' : `Conectar ${activeApp.name}`}
                </Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      )}
    </VitoSheet>
  );
};

interface IntegrationSuggestSheetProps {
  visible: boolean;
  suggestName: string;
  onChangeName: (v: string) => void;
  onClose: () => void;
  showToast: (msg: string) => void;
}

export const IntegrationSuggestSheet: React.FC<IntegrationSuggestSheetProps> = ({
  visible,
  suggestName,
  onChangeName,
  onClose,
  showToast,
}) => {
  const { colors } = useTheme();
  return (
    <VitoSheet
      visible={visible}
      onClose={onClose}
      title="Sugerir integração"
      subtitle="Qual app você gostaria de conectar ao Vito?"
    >
      <View style={styles.sheetBody}>
        <TextInput
          style={[styles.suggestInput, { backgroundColor: colors.surf, borderColor: colors.line, color: colors.ink }]}
          value={suggestName}
          onChangeText={onChangeName}
          placeholder="Ex.: Todoist, Asana, Linear..."
          placeholderTextColor={colors.muted}
        />
        <TouchableOpacity
          style={[styles.priBtn, { backgroundColor: colors.ink, marginTop: 14 }]}
          onPress={async () => {
            if (suggestName.trim()) {
              await api.suggestBotApp(suggestName.trim(), 'Sugestão via Integrações').catch(() => {});
            }
            onChangeName('');
            onClose();
            showToast('Sugestão enviada!');
          }}
        >
          <Text style={[styles.priBtnText, { color: colors.bg }]}>Enviar sugestão</Text>
        </TouchableOpacity>
      </View>
    </VitoSheet>
  );
};
