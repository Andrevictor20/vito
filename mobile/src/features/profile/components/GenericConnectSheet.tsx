import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../../context/ThemeContext';
import { hapticFeedback } from '../../../theme/motion';
import { VitoSheet } from '../../../components/ui/VitoSheet';
import { api } from '../../../services/api';
import type { IntegrationProviderSpec } from '../../../types';

export interface GenericConnectSheetProps {
  visible: boolean;
  provider: IntegrationProviderSpec | null;
  onClose: () => void;
  onConnected?: (message: string) => void;
}

export const GenericConnectSheet: React.FC<GenericConnectSheetProps> = ({
  visible,
  provider,
  onClose,
  onConnected,
}) => {
  const { colors } = useTheme();
  const [label, setLabel] = useState('Padrão');
  const [values, setValues] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<'connect' | 'test' | 'disconnect' | 'webhook' | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    if (!provider) return;
    setLabel(provider.account_label || 'Padrão');
    const init: Record<string, string> = {};
    for (const f of provider.fields || []) {
      init[f.key] = '';
    }
    setValues(init);
    setErrorMsg('');
  }, [provider]);

  if (!provider) return null;

  const handleConnect = async () => {
    setErrorMsg('');
    if (provider.auth_method === 'oauth2') {
      setBusy('connect');
      try {
        const res = await api.startIntegrationOAuth(provider.provider_key, 'vito://oauth/callback');
        if (res?.url) {
          await Linking.openURL(res.url);
        }
        onClose();
      } catch (err: any) {
        setErrorMsg(err?.message || 'Falha ao iniciar OAuth');
      } finally {
        setBusy(null);
      }
      return;
    }

    for (const f of provider.fields || []) {
      if (f.required && !String(values[f.key] || '').trim()) {
        setErrorMsg(`Preencha o campo obrigatório: ${f.label}`);
        return;
      }
    }

    setBusy('connect');
    try {
      hapticFeedback.selection();
      if (provider.auth_method === 'mcp_remote') {
        const displayName = (values.display_name || provider.display_name).trim();
        const slug = displayName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'mcp-custom';
        await api.registerMCPServer({
          slug,
          display_name: displayName,
          url: (values.url || '').trim(),
          auth_header: (values.auth_header || '').trim() || undefined,
        });
      } else {
        await api.connectIntegrationAccount({
          provider_key: provider.provider_key,
          label: label.trim() || 'Padrão',
          secrets: values,
        });
      }
      hapticFeedback.success();
      onConnected?.(`${provider.display_name} conectado`);
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Não foi possível salvar a conexão');
    } finally {
      setBusy(null);
    }
  };

  const handleTest = async () => {
    if (!provider.account_id) return;
    setErrorMsg('');
    setBusy('test');
    try {
      const res = await api.testIntegrationAccount(provider.account_id);
      if (res?.status === 'active') {
        hapticFeedback.success();
        onConnected?.(`${provider.display_name}: conexão ativa`);
      } else {
        setErrorMsg(`Status: ${res?.status || 'erro'}`);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Falha ao testar conexão');
    } finally {
      setBusy(null);
    }
  };

  const handleDisconnect = async () => {
    if (!provider.account_id) return;
    setErrorMsg('');
    setBusy('disconnect');
    try {
      await api.disconnectIntegrationAccount(provider.account_id);
      onConnected?.(`${provider.display_name} desconectado`);
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Falha ao desconectar');
    } finally {
      setBusy(null);
    }
  };

  const handleRegisterWebhook = async () => {
    setErrorMsg('');
    setBusy('webhook');
    try {
      const base = api.getBaseUrl().replace(/\/+$/, '');
      await api.registerTelegramWebhook(`${base}/api/v1/integrations/telegram/webhook`);
      hapticFeedback.success();
      onConnected?.('Webhook do Telegram ativado');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Falha ao ativar webhook');
    } finally {
      setBusy(null);
    }
  };

  return (
    <VitoSheet visible={visible} onClose={onClose} title={provider.display_name} subtitle={provider.category}>
      <View style={styles.body}>
        <Text style={[styles.desc, { color: colors.muted }]}>{provider.description}</Text>

        {!!provider.instructions?.length && (
          <View style={[styles.guideBox, { backgroundColor: colors.surf, borderColor: colors.line }]}>
            {provider.instructions.map((step, idx) => (
              <Text key={idx} style={[styles.guideText, { color: colors.muted }]}>
                {idx + 1}. {step}
              </Text>
            ))}
          </View>
        )}

        {provider.auth_method !== 'oauth2' && provider.auth_method !== 'mcp_remote' && (
          <View style={styles.fieldWrap}>
            <Text style={[styles.label, { color: colors.ink }]}>Rótulo da conta</Text>
            <TextInput
              style={[styles.input, { backgroundColor: colors.surf, borderColor: colors.line, color: colors.ink }]}
              value={label}
              onChangeText={setLabel}
              placeholder="Padrão"
              placeholderTextColor={colors.muted}
            />
          </View>
        )}

        {(provider.fields || []).map((field) => (
          <View key={field.key} style={styles.fieldWrap}>
            <Text style={[styles.label, { color: colors.ink }]}>
              {field.label}
              {field.required ? ' *' : ''}
            </Text>
            <TextInput
              style={[styles.input, { backgroundColor: colors.surf, borderColor: colors.line, color: colors.ink }]}
              value={values[field.key] || ''}
              onChangeText={(txt) => setValues((prev) => ({ ...prev, [field.key]: txt }))}
              placeholder={field.placeholder || ''}
              placeholderTextColor={colors.muted}
              secureTextEntry={field.type === 'password'}
              autoCapitalize="none"
              autoCorrect={false}
            />
          </View>
        ))}

        {!!errorMsg && <Text style={[styles.errorText, { color: colors.red }]}>{errorMsg}</Text>}

        <View style={styles.actions}>
          {provider.connected && provider.account_id && (
            <>
              <TouchableOpacity
                style={[styles.secBtn, { borderColor: colors.line, backgroundColor: colors.surf }]}
                onPress={handleTest}
                disabled={busy !== null}
              >
                <Text style={[styles.secBtnText, { color: colors.ink }]}>
                  {busy === 'test' ? 'Testando...' : 'Testar'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.secBtn, { borderColor: colors.red }]}
                onPress={handleDisconnect}
                disabled={busy !== null}
              >
                <Text style={[styles.secBtnText, { color: colors.red }]}>Desconectar</Text>
              </TouchableOpacity>
              {provider.provider_key === 'telegram' && (
                <TouchableOpacity
                  style={[styles.secBtn, { borderColor: colors.line, backgroundColor: colors.surf }]}
                  onPress={handleRegisterWebhook}
                  disabled={busy !== null}
                >
                  <Text style={[styles.secBtnText, { color: colors.ink }]}>
                    {busy === 'webhook' ? 'Ativando...' : 'Webhook'}
                  </Text>
                </TouchableOpacity>
              )}
            </>
          )}
          <TouchableOpacity
            style={[styles.priBtn, { backgroundColor: colors.ink }]}
            onPress={handleConnect}
            disabled={busy !== null}
          >
            {busy === 'connect' ? (
              <ActivityIndicator size="small" color={colors.bg} />
            ) : (
              <Text style={[styles.priBtnText, { color: colors.bg }]}>
                {provider.auth_method === 'oauth2' ? 'Autorizar OAuth' : 'Conectar'}
              </Text>
            )}
          </TouchableOpacity>
        </View>
      </View>
    </VitoSheet>
  );
};

const styles = StyleSheet.create({
  body: { gap: 12, paddingBottom: 12 },
  desc: { fontSize: 13, lineHeight: 18 },
  guideBox: { padding: 12, borderRadius: 14, borderWidth: 1, gap: 4 },
  guideText: { fontSize: 12, lineHeight: 17 },
  fieldWrap: { gap: 4 },
  label: { fontSize: 12, fontWeight: '600' },
  input: { height: 44, borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, fontSize: 14 },
  errorText: { fontSize: 12, fontWeight: '500' },
  actions: { flexDirection: 'row', gap: 8, marginTop: 4 },
  secBtn: { height: 44, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  secBtnText: { fontSize: 13, fontWeight: '600' },
  priBtn: { flex: 1, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  priBtnText: { fontSize: 14, fontWeight: '600' },
});
