import React, { useState } from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import { VitoSheet } from '../../../components/ui/VitoSheet';
import { useTheme } from '../../../context/ThemeContext';
import { api } from '../../../services/api';
import type { ComposioAccountSummary } from '../screens/defaultVaultProviders';
import { integrationsStyles as styles } from '../screens/IntegrationsScreen.styles';

export interface IntegrationDetailItem {
  id: string;
  name: string;
  desc: string;
  category: string;
  connected: boolean;
  actions: string[];
  detailSub?: string;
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
          <Text style={[styles.sheetDesc, { color: colors.muted }]}>
            {activeApp.connected ? activeApp.detailSub || 'Conectado' : activeApp.desc}
          </Text>
          <Text style={[styles.sheetLabel, { color: colors.muted }]}>O que o Vito pode fazer</Text>
          <View style={styles.tagsWrap}>
            {activeApp.actions.map((a) => (
              <View key={a} style={[styles.tag, { backgroundColor: colors.surf }]}>
                <Text style={[styles.tagText, { color: colors.ink }]}>{a}</Text>
              </View>
            ))}
          </View>

          {isComposio && activeApp.composioSlug ? (
            <View style={{ marginTop: 16, gap: 10 }}>
              {accounts.length > 0 && (
                <>
                  <Text style={[styles.sheetLabel, { color: colors.muted, marginTop: 0, marginBottom: 4 }]}>
                    Contas conectadas ({accounts.length})
                  </Text>
                  {accounts.map((acc, idx) => {
                    const label = acc.alias || `Conta ${idx + 1}`;
                    return (
                      <View
                        key={acc.id}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          paddingHorizontal: 12,
                          paddingVertical: 10,
                          borderRadius: 12,
                          backgroundColor: colors.surf,
                        }}
                      >
                        <Text style={{ color: colors.ink, fontSize: 13.5, fontWeight: '600' }} numberOfLines={1}>
                          {label}
                        </Text>
                        <TouchableOpacity onPress={() => onDisconnectComposioAccount?.(acc.id, `${activeApp.name} (${label})`)}>
                          <Text style={{ color: colors.red, fontSize: 12.5, fontWeight: '600' }}>Remover</Text>
                        </TouchableOpacity>
                      </View>
                    );
                  })}
                </>
              )}
              <TextInput
                style={[styles.suggestInput, { backgroundColor: colors.surf, borderColor: colors.line, color: colors.ink }]}
                value={alias}
                onChangeText={setAlias}
                placeholder="Apelido da conta (opcional: Pessoal, Trabalho)"
                placeholderTextColor={colors.muted}
              />
              <TouchableOpacity
                style={[styles.priBtn, { backgroundColor: colors.ink }]}
                onPress={() => {
                  const chosen = alias.trim();
                  setAlias('');
                  onConnectComposio?.(activeApp.composioSlug!, chosen || undefined);
                }}
              >
                <Text style={[styles.priBtnText, { color: colors.bg }]}>
                  {accounts.length > 0 ? '+ Adicionar outra conta' : `Conectar ${activeApp.name}`}
                </Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.sheetBtns}>
              {activeApp.connected && (
                <TouchableOpacity
                  style={[styles.priBtn, { backgroundColor: colors.ink }]}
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
                  <Text style={[styles.priBtnText, { color: colors.bg }]}>Sincronizar</Text>
                </TouchableOpacity>
              )}
              <TouchableOpacity
                style={[
                  activeApp.connected ? styles.dngBtn : styles.priBtn,
                  activeApp.connected ? { borderColor: colors.red } : { backgroundColor: colors.ink },
                ]}
                onPress={() => onConnectAction(activeApp)}
              >
                <Text style={[styles.priBtnText, { color: activeApp.connected ? colors.red : colors.bg }]}>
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
