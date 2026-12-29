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

type TelegramStatusState = {
  connected: boolean;
  paired: boolean;
  bot_username?: string;
  bot_name?: string;
  webhook_url?: string;
  webhook_ok?: boolean;
  webhook_error?: string;
  deep_link?: string;
  account_id?: string;
};

export const GenericConnectSheet: React.FC<GenericConnectSheetProps> = ({
  visible,
  provider,
  onClose,
  onConnected,
}) => {
  const { colors } = useTheme();
  const [label, setLabel] = useState('Padrão');
  const [values, setValues] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<'connect' | 'test' | 'disconnect' | 'verify' | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [tgStatus, setTgStatus] = useState<TelegramStatusState | null>(null);

  const isTelegram = provider?.provider_key === 'telegram';

  useEffect(() => {
    if (!provider) return;
    setLabel(provider.account_label || 'Padrão');
    const init: Record<string, string> = {};
    for (const f of provider.fields || []) {
      init[f.key] = '';
    }
    setValues(init);
    setErrorMsg('');
    setSuccessMsg('');
    setTgStatus(null);

    if (visible && provider.provider_key === 'telegram' && provider.connected) {
      let active = true;
      api.getTelegramStatus()
        .then((res) => {
          if (active && res?.connected) {
            setTgStatus(res);
          }
        })
        .catch(() => {});
      return () => {
        active = false;
      };
    }
  }, [provider, visible]);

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
    setSuccessMsg('');
    try {
      hapticFeedback.selection();
      if (isTelegram) {
        const res = await api.connectTelegram((values.bot_token || '').trim());
        setTgStatus({
          connected: true,
          paired: res.paired,
          bot_username: res.bot_username,
          bot_name: res.bot_name,
          webhook_url: res.webhook_url,
          webhook_ok: true,
          deep_link: res.deep_link,
          account_id: res.account_id,
        });
        hapticFeedback.success();
        if (!res.paired && res.deep_link) {
          setSuccessMsg(`Bot @${res.bot_username} validado e webhook ativado. Agora abra o bot no Telegram para concluir o pareamento.`);
          onConnected?.('Bot configurado — aguardando /start no Telegram');
          return;
        }
        onConnected?.(`${provider.display_name} conectado`);
        onClose();
        return;
      }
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
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Não foi possível salvar a conexão';
      setErrorMsg(msg);
    } finally {
      setBusy(null);
    }
  };

  const handleTest = async () => {
    const accId = provider.account_id || tgStatus?.account_id;
    if (!accId) return;
    setErrorMsg('');
    setBusy('test');
    try {
      const res = await api.testIntegrationAccount(accId);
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
    const accId = provider.account_id || tgStatus?.account_id;
    if (!accId) return;
    setErrorMsg('');
    setBusy('disconnect');
    try {
      await api.disconnectIntegrationAccount(accId);
      onConnected?.(`${provider.display_name} desconectado`);
      onClose();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Falha ao desconectar');
    } finally {
      setBusy(null);
    }
  };

  const handleVerifyPairing = async () => {
    setErrorMsg('');
    setSuccessMsg('');
    setBusy('verify');
    try {
      const res = await api.getTelegramStatus();
      setTgStatus(res);
      if (res.paired) {
        hapticFeedback.success();
        setSuccessMsg(`Telegram @${res.bot_username || 'bot'} pareado e ativo!`);
        onConnected?.('Telegram conectado e pareado');
      } else {
        setErrorMsg(res.webhook_error || 'Pareamento ainda não concluído. Abra o bot e toque em Começar.');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Falha ao verificar status do Telegram';
      setErrorMsg(msg);
    } finally {
      setBusy(null);
    }
  };

  const handleOpenTelegramBot = async () => {
    if (!tgStatus?.deep_link) return;
    try {
      await Linking.openURL(tgStatus.deep_link);
    } catch {
      setErrorMsg('Não foi possível abrir o Telegram automaticamente.');
    }
  };

  const effectiveAccountId = provider.account_id || tgStatus?.account_id;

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

        {isTelegram && tgStatus?.connected && (
          <View style={[styles.guideBox, { backgroundColor: colors.surf, borderColor: colors.line }]}>
            <Text style={[styles.label, { color: colors.ink }]}>
              {tgStatus.bot_username ? `@${tgStatus.bot_username}` : 'Bot Telegram'} ·{' '}
              {tgStatus.paired ? 'Pareado' : 'Aguardando /start'}
            </Text>
            <Text style={[styles.guideText, { color: tgStatus.webhook_error ? colors.red : colors.muted }]}>
              {tgStatus.webhook_error
                ? `Webhook: ${tgStatus.webhook_error}`
                : tgStatus.webhook_ok
                  ? 'Webhook ativo e verificado'
                  : 'Verificando webhook...'}
            </Text>
            {!tgStatus.paired && !!tgStatus.deep_link && (
              <View style={styles.pairingActions}>
                <TouchableOpacity
                  style={[styles.priBtn, { backgroundColor: colors.ink }]}
                  onPress={handleOpenTelegramBot}
                  disabled={busy !== null}
                >
                  <Text style={[styles.priBtnText, { color: colors.bg }]}>Abrir bot no Telegram</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.secBtn, { borderColor: colors.line, backgroundColor: colors.bg }]}
                  onPress={handleVerifyPairing}
                  disabled={busy !== null}
                >
                  <Text style={[styles.secBtnText, { color: colors.ink }]}>
                    {busy === 'verify' ? 'Verificando...' : 'Verificar pareamento'}
                  </Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        )}

        {provider.auth_method !== 'oauth2' && provider.auth_method !== 'mcp_remote' && !isTelegram && (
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

        {!!successMsg && <Text style={[styles.guideText, { color: colors.ink }]}>{successMsg}</Text>}
        {!!errorMsg && <Text style={[styles.errorText, { color: colors.red }]}>{errorMsg}</Text>}

        <View style={styles.actions}>
          {effectiveAccountId && (provider.connected || tgStatus?.connected) && (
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
  desc: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 18 },
  guideBox: { padding: 12, borderRadius: 14, borderWidth: 1, gap: 4 },
  guideText: { fontFamily: 'Inter_400Regular', fontSize: 12, lineHeight: 17 },
  fieldWrap: { gap: 4 },
  label: { fontFamily: 'Inter_600SemiBold', fontSize: 12, fontWeight: '600' },
  input: { height: 44, borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, fontFamily: 'Inter_400Regular', fontSize: 14 },
  errorText: { fontFamily: 'Inter_500Medium', fontSize: 12, fontWeight: '500' },
  actions: { flexDirection: 'row', gap: 8, marginTop: 4 },
  pairingActions: { flexDirection: 'column', gap: 8, marginTop: 6 },
  secBtn: { height: 44, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  secBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 13, fontWeight: '600' },
  priBtn: { flex: 1, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  priBtnText: { fontFamily: 'Inter_600SemiBold', fontSize: 14, fontWeight: '600' },
});
