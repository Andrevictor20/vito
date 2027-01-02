import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import { PressableScale } from '../../../../theme/vitoMotion';
import { useTheme } from '../../../../context/ThemeContext';
import type { useByokSetup } from '../../hooks/useByokSetup';
import { maskClientIdShort } from '../../utils/pluggyKeys';
import { ErrorText, getFinTokens } from './byokUi';

type Setup = ReturnType<typeof useByokSetup>;

/** Atalho pós-configuração via Pluggy Passport. */
export const ByokShortcut: React.FC<{ setup: Setup }> = ({ setup: s }) => {
  const { colors, isDark } = useTheme();
  const { fin, finBg } = getFinTokens(colors, isDark);

  return (
    <View>
      <Text style={[styles.heading, { color: colors.ink }]}>Pluggy Passport</Text>
      <Text style={[styles.sub, { color: colors.muted }]}>
        Suas chaves do Pluggy Passport já estão guardadas neste aparelho.
      </Text>

      <View style={styles.cards}>
        <PressableScale
          onPress={s.openAddBanksStep}
          disabled={s.busy}
          accessibilityRole="button"
          accessibilityLabel="Adicionar banco via Item ID"
        >
          <View style={[styles.card, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
            <View style={[styles.chip, { backgroundColor: finBg }]}>
              <ProtoUiIcon name="account-balance" size={20} color={fin} />
            </View>
            <View style={styles.cardBody}>
              <Text style={[styles.cardTitle, { color: colors.ink }]}>Adicionar banco (Item ID)</Text>
              <Text style={[styles.cardMeta, { color: colors.muted }]}>
                Cole o Item ID de um novo banco do Pluggy Passport
              </Text>
            </View>
          </View>
        </PressableScale>

        <PressableScale
          onPress={() => void s.syncNow()}
          disabled={s.busy}
          accessibilityRole="button"
          accessibilityLabel="Atualizar bancos conectados"
        >
          <View style={[styles.card, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
            <View style={[styles.chip, { backgroundColor: finBg }]}>
              {s.busy ? (
                <ActivityIndicator size="small" color={fin} />
              ) : (
                <ProtoUiIcon name="sync" size={20} color={fin} />
              )}
            </View>
            <View style={styles.cardBody}>
              <Text style={[styles.cardTitle, { color: colors.ink }]}>Atualizar contas agora</Text>
              <Text style={[styles.cardMeta, { color: colors.muted }]}>
                Importar saldos, cartões e extrato em um toque
              </Text>
            </View>
          </View>
        </PressableScale>

        <PressableScale
          onPress={() => void s.openPassportExternal()}
          disabled={s.busy}
          accessibilityRole="button"
          accessibilityLabel="Abrir Pluggy Passport"
        >
          <View style={[styles.card, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
            <View style={[styles.chip, { backgroundColor: colors.surfaceContainer }]}>
              <ProtoUiIcon name="open-in-new" size={18} color={colors.ink} />
            </View>
            <View style={styles.cardBody}>
              <Text style={[styles.cardTitle, { color: colors.ink }]}>Abrir Pluggy Passport</Text>
              <Text style={[styles.cardMeta, { color: colors.muted }]}>
                Gerenciar bancos e copiar Item IDs em passport.pluggy.ai
              </Text>
            </View>
          </View>
        </PressableScale>
      </View>

      <View style={styles.kmeta}>
        <ProtoUiIcon name="lock-outline" size={15} color={colors.muted} />
        <Text style={[styles.kmetaText, { color: colors.muted }]}>
          Client ID {maskClientIdShort(s.clientId)} · Pluggy Passport
        </Text>
      </View>

      <ErrorText message={s.error} />
    </View>
  );
};

const styles = StyleSheet.create({
  heading: {
    fontSize: 28,
    lineHeight: 33,
    fontFamily: 'Inter_500Medium',
    letterSpacing: -0.6,
    marginTop: 10,
  },
  sub: { fontFamily: 'Inter_400Regular', fontSize: 15, lineHeight: 22, marginTop: 8 },
  cards: { marginTop: 22, gap: 10 },
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
  },
  chip: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  cardBody: { flex: 1, minWidth: 0 },
  cardTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 15.5, fontWeight: '600' },
  cardMeta: { fontFamily: 'Inter_400Regular', fontSize: 13, marginTop: 2 },
  kmeta: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 18 },
  kmetaText: { fontFamily: 'Inter_500Medium', fontSize: 13 },
});
