import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  AppState,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Keyboard,
  Linking,
  ScrollView,
} from 'react-native';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { useTheme } from '../../../context/ThemeContext';
import { tokens } from '../../../theme/tokens';
import { VitoSheet } from '../../../components/ui/VitoSheet';
import { api, WhatsAppIntegrationStatus } from '../../../services/api';
import { formatPhoneNumber, isValidPhoneNumber } from '../../../utils/formatting/phoneFormat';
import { copyToClipboard } from '../../../utils/device/clipboard';
import { styles } from './WhatsAppConnectModal.styles';

interface WhatsAppConnectModalProps {
  visible: boolean;
  onClose: () => void;
  defaultPhone?: string;
  onStatusChanged?: () => void;
}

export const WhatsAppConnectModal: React.FC<WhatsAppConnectModalProps> = ({
  visible,
  onClose,
  defaultPhone = '',
  onStatusChanged,
}) => {
  const { colors } = useTheme();

  const [loading, setLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [phone, setPhone] = useState(defaultPhone ? formatPhoneNumber(defaultPhone) : '');
  const [pairingCode, setPairingCode] = useState<string | null>(null);
  const [status, setStatus] = useState<'disconnected' | 'connecting' | 'connected'>('disconnected');
  const [connectedPhone, setConnectedPhone] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const onStatusChangedRef = useRef(onStatusChanged);
  onStatusChangedRef.current = onStatusChanged;

  const fetchStatus = useCallback(async (opts?: { silent?: boolean }) => {
    const silent = Boolean(opts?.silent);
    if (!silent) {
      setLoading(true);
      setErrorMessage(null);
    }
    try {
      const res: WhatsAppIntegrationStatus = await api.getWhatsAppStatus();
      if (res?.status) {
        setStatus((prev) => {
          if (res.status === 'connected' && prev !== 'connected') {
            onStatusChangedRef.current?.();
          }
          return res.status;
        });
      }
      if (res?.phone) {
        setConnectedPhone(res.phone);
        setPhone((prev) => prev || formatPhoneNumber(res.phone!));
      }
      if (res?.status === 'connected') {
        setPairingCode(null);
      } else if (res?.pairing_code && res.status === 'connecting') {
        setPairingCode(res.pairing_code);
      }
    } catch {
      // Ignora erro inicial se não houver conexão salva
    } finally {
      if (!silent) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (visible) {
      if (defaultPhone) {
        setPhone((prev) => prev || formatPhoneNumber(defaultPhone));
      }
      void fetchStatus();
    } else {
      setPairingCode(null);
      setCopied(false);
      setErrorMessage(null);
    }
  }, [visible, defaultPhone, fetchStatus]);

  useEffect(() => {
    if (!visible || status !== 'connecting') return;
    const intervalId = setInterval(() => {
      void fetchStatus({ silent: true });
    }, 1500);
    const appSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void fetchStatus({ silent: true });
      }
    });
    return () => {
      clearInterval(intervalId);
      appSub.remove();
    };
  }, [visible, status, fetchStatus]);

  const handlePhoneChange = (text: string) => {
    setPhone(formatPhoneNumber(text));
    setErrorMessage(null);
  };

  const handleRequestPairingCode = async () => {
    if (!isValidPhoneNumber(phone)) {
      setErrorMessage('Por favor, informe um número de celular válido com DDD.');
      return;
    }

    Keyboard.dismiss();
    setActionLoading(true);
    setErrorMessage(null);
    try {
      const res = await api.requestWhatsAppPairingCode(phone);
      if (res?.pairing_code) {
        setPairingCode(res.pairing_code);
        setStatus('connecting');
        api.linkWhatsAppPhone(phone).catch(() => {});
        onStatusChanged?.();
      } else {
        setErrorMessage('Não foi possível obter o código de pareamento. Tente novamente em instantes.');
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Falha ao solicitar código de pareamento.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleCopyCode = async () => {
    if (!pairingCode) return;
    const ok = await copyToClipboard(pairingCode);
    if (ok) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  const handleOpenWhatsApp = async () => {
    const waUrl = 'whatsapp://';
    try {
      const supported = await Linking.canOpenURL(waUrl);
      if (supported) {
        await Linking.openURL(waUrl);
      } else {
        await Linking.openURL('https://web.whatsapp.com');
      }
    } catch {
      Alert.alert('WhatsApp', 'Não foi possível abrir o WhatsApp automaticamente no dispositivo.');
    }
  };

  const handleDisconnect = () => {
    Alert.alert(
      'Desconectar WhatsApp',
      'Deseja desconectar a integração do Vito com seu WhatsApp?',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Desconectar',
          style: 'destructive',
          onPress: async () => {
            setActionLoading(true);
            try {
              await api.disconnectWhatsApp();
              setStatus('disconnected');
              setPairingCode(null);
              setConnectedPhone('');
              onStatusChanged?.();
            } catch (err: any) {
              Alert.alert('Erro ao Desconectar', err?.message || 'Falha ao desconectar WhatsApp.');
            } finally {
              setActionLoading(false);
            }
          },
        },
      ]
    );
  };

  const isConnected = status === 'connected';

  return (
    <VitoSheet
      visible={visible}
      onClose={onClose}
      title="Conectar WhatsApp"
      subtitle="Conecte seu WhatsApp ao Vito"
    >
      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.container}
      >
        {loading ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={[styles.loadingText, { color: colors.onSurfaceVariant }]}>
              Carregando estado da integração...
            </Text>
          </View>
        ) : isConnected ? (
          <View style={styles.section}>
            {/* Card Conectado */}
            <View
              style={[
                styles.connectedCard,
                {
                  backgroundColor: colors.surfaceContainer,
                  borderColor: colors.outlineVariant,
                },
              ]}
            >
              <View style={styles.statusRow}>
                <View style={[styles.statusBadge, { backgroundColor: colors.successContainer }]}>
                  <ProtoUiIcon name="check-circle" size={16} color={colors.acc} />
                  <Text style={[styles.statusBadgeText, { color: colors.onSuccessContainer }]}>CONECTADO</Text>
                </View>
                <Text style={[styles.phoneLabel, { color: colors.onSurface }]}>
                  {formatPhoneNumber(connectedPhone || phone)}
                </Text>
              </View>

              <Text style={[styles.cardDescription, { color: colors.onSurfaceVariant }]}>
                Seu Vito agora está vinculado ao WhatsApp! Você pode enviar mensagens diretamente para ele ou chamá-lo em grupos.
              </Text>

              <View style={styles.featuresList}>
                <View style={styles.featureItem}>
                  <ProtoUiIcon name="chat" size={18} color={colors.primary} />
                  <Text style={[styles.featureText, { color: colors.onSurface }]}>
                    Converse diretamente para criar tarefas e gerenciar sua agenda.
                  </Text>
                </View>
                <View style={styles.featureItem}>
                  <ProtoUiIcon name="alternate-email" size={18} color={colors.primary} />
                  <Text style={[styles.featureText, { color: colors.onSurface }]}>
                    Use <Text style={{ fontWeight: '700' }}>@vito</Text> em grupos para obter respostas instantâneas.
                  </Text>
                </View>
                <View style={styles.featureItem}>
                  <ProtoUiIcon name="security" size={18} color={colors.primary} />
                  <Text style={[styles.featureText, { color: colors.onSurface }]}>
                    Privacidade total: mensagens sem @vito em grupos são 100% ignoradas.
                  </Text>
                </View>
              </View>

              <TouchableOpacity
                style={[styles.disconnectBtn, { borderColor: colors.error }]}
                onPress={handleDisconnect}
                disabled={actionLoading}
                accessibilityRole="button"
                accessibilityLabel="Desconectar WhatsApp"
              >
                {actionLoading ? (
                  <ActivityIndicator size="small" color={colors.error} />
                ) : (
                  <>
                    <ProtoUiIcon name="link-off" size={18} color={colors.error} />
                    <Text style={[styles.disconnectBtnText, { color: colors.error }]}>
                      Desconectar WhatsApp
                    </Text>
                  </>
                )}
              </TouchableOpacity>
            </View>
          </View>
        ) : (
          <View style={styles.section}>
            {/* Card Pareamento com Código */}
            <View
              style={[
                styles.pairingCard,
                {
                  backgroundColor: colors.surfaceContainer,
                  borderColor: colors.outlineVariant,
                },
              ]}
            >
              <Text style={[styles.inputLabel, { color: colors.onSurface }]}>
                Número de Celular com DDD
              </Text>
              <Text style={[styles.inputHint, { color: colors.onSurfaceVariant }]}>
                Exemplo: (11) 99999-8888
              </Text>

              <View
                style={[
                  styles.inputBox,
                  {
                    backgroundColor: colors.surfaceContainerHigh,
                    borderColor: errorMessage ? colors.error : colors.outlineVariant,
                  },
                ]}
              >
                <ProtoUiIcon name="phone" size={20} color={colors.onSurfaceVariant} />
                <TextInput
                  style={[styles.textInput, { color: colors.onSurface }]}
                  placeholder="(11) 99999-8888"
                  placeholderTextColor={colors.textMuted}
                  keyboardType="phone-pad"
                  value={phone}
                  onChangeText={handlePhoneChange}
                  editable={!actionLoading}
                />
              </View>

              {errorMessage && (
                <Text style={[styles.errorMsg, { color: colors.error }]}>{errorMessage}</Text>
              )}

              <TouchableOpacity
                style={[
                  styles.primaryBtn,
                  { backgroundColor: colors.primary },
                  actionLoading && { opacity: 0.7 },
                ]}
                onPress={handleRequestPairingCode}
                disabled={actionLoading}
                accessibilityRole="button"
                accessibilityLabel="Gerar código de pareamento"
              >
                {actionLoading ? (
                  <ActivityIndicator size="small" color={colors.onPrimary} />
                ) : (
                  <>
                    <ProtoUiIcon name="vpn-key" size={18} color={colors.onPrimary} />
                    <Text style={[styles.primaryBtnText, { color: colors.onPrimary }]}>
                      Gerar Código de Pareamento
                    </Text>
                  </>
                )}
              </TouchableOpacity>
            </View>

            {pairingCode && (
              <View
                style={[
                  styles.codeDisplayCard,
                  {
                    backgroundColor: colors.surfaceContainerLow,
                    borderColor: colors.primary,
                  },
                ]}
              >
                <Text style={[styles.codeCardTitle, { color: colors.primary }]}>
                  Código de Pareamento de 8 Dígitos
                </Text>

                <View style={[styles.codeHighlightBox, { backgroundColor: colors.surfaceContainerHighest }]}>
                  <Text style={[styles.codeText, { color: colors.onSurface }]}>
                    {pairingCode}
                  </Text>
                </View>

                <TouchableOpacity
                  style={[
                    styles.copyBtn,
                    { backgroundColor: copied ? colors.successContainer : colors.surfaceContainerHigh },
                  ]}
                  onPress={handleCopyCode}
                  accessibilityRole="button"
                  accessibilityLabel="Copiar código"
                >
                  <ProtoUiIcon
                    name={copied ? 'check' : 'content-copy'}
                    size={18}
                    color={copied ? colors.acc : colors.primary}
                  />
                  <Text
                    style={[
                      styles.copyBtnText,
                      { color: copied ? colors.onSuccessContainer : colors.primary },
                    ]}
                  >
                    {copied ? 'Código Copiado!' : 'Copiar Código'}
                  </Text>
                </TouchableOpacity>

                <View style={styles.instructionsBox}>
                  <Text style={[styles.instructionsTitle, { color: colors.onSurface }]}>
                    Como conectar no seu WhatsApp:
                  </Text>
                  <Text style={[styles.instructionStep, { color: colors.onSurfaceVariant }]}>
                    1. Abra o WhatsApp no seu smartphone.
                  </Text>
                  <Text style={[styles.instructionStep, { color: colors.onSurfaceVariant }]}>
                    2. Toque em <Text style={{ fontWeight: '700' }}>Configurações / Aparelhos Conectados</Text>.
                  </Text>
                  <Text style={[styles.instructionStep, { color: colors.onSurfaceVariant }]}>
                    3. Toque em <Text style={{ fontWeight: '700' }}>Conectar um aparelho</Text> e depois em{' '}
                    <Text style={{ fontWeight: '700' }}>Conectar com número de telefone</Text>.
                  </Text>
                  <Text style={[styles.instructionStep, { color: colors.onSurfaceVariant }]}>
                    4. Cole o código <Text style={{ fontWeight: '700' }}>{pairingCode}</Text> e confirme.
                  </Text>
                </View>

                <View style={styles.actionRow}>
                  <TouchableOpacity
                    style={[styles.secondaryActionBtn, { borderColor: colors.outlineVariant }]}
                    onPress={handleOpenWhatsApp}
                    accessibilityRole="button"
                    accessibilityLabel="Abrir WhatsApp"
                  >
                    <ProtoUiIcon name="open-in-new" size={18} color={colors.primary} />
                    <Text style={[styles.secondaryActionText, { color: colors.primary }]}>
                      Abrir WhatsApp
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.secondaryActionBtn, { borderColor: colors.outlineVariant }]}
                    onPress={() => void fetchStatus()}
                    accessibilityRole="button"
                    accessibilityLabel="Verificar conexão"
                  >
                    <ProtoUiIcon name="refresh" size={18} color={colors.onSurface} />
                    <Text style={[styles.secondaryActionText, { color: colors.onSurface }]}>
                      Verificar Conexão
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </View>
        )}
      </ScrollView>
    </VitoSheet>
  );
};

