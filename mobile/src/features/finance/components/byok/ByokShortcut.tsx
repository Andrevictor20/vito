import React from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';
import { PressableScale } from '../../../../theme/vitoMotion';
import { useTheme } from '../../../../context/ThemeContext';
import { tokens } from '../../../../theme/tokens';
import type { useByokSetup } from '../../hooks/useByokSetup';
import { maskClientIdShort } from '../../utils/pluggyKeys';
import { ErrorText, getFinTokens } from './byokUi';

type Setup = ReturnType<typeof useByokSetup>;

/** Atalho pós-configuração (`shortV` em Vito-telas-atualizadas.html). */
export const ByokShortcut: React.FC<{ setup: Setup }> = ({ setup: s }) => {
  const { colors, isDark } = useTheme();
  const { fin, finBg } = getFinTokens(colors, isDark);

  return (
    <View>
      <Text style={[styles.heading, { color: colors.ink }]}>Conectar bancos</Text>
      <Text style={[styles.sub, { color: colors.muted }]}>Suas chaves Pluggy já estão guardadas neste celular.</Text>

      <View style={styles.cards}>
        <PressableScale
          onPress={() => void s.openConnectWidget()}
          disabled={s.busy}
          accessibilityRole="button"
          accessibilityLabel="Conectar bancos no Vito"
        >
          <View style={[styles.card, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
            <View style={[styles.chip, { backgroundColor: finBg }]}>
              <ProtoUiIcon name="account-balance" size={20} color={fin} />
            </View>
            <View style={styles.cardBody}>
              <Text style={[styles.cardTitle, { color: colors.ink }]}>Conectar ou trocar banco</Text>
              <Text style={[styles.cardMeta, { color: colors.muted }]}>Escolha um novo banco com segurança</Text>
            </View>
          </View>
        </PressableScale>

        <PressableScale
          onPress={s.syncNow}
          disabled={s.busy}
          accessibilityRole="button"
          accessibilityLabel="Sincronizar no Vito"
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
              <Text style={[styles.cardMeta, { color: colors.muted }]}>Importar saldos e extrato em um toque</Text>
            </View>
          </View>
        </PressableScale>
      </View>

      <View style={styles.kmeta}>
        <ProtoUiIcon name="lock-outline" size={15} color={colors.muted} />
        <Text style={[styles.kmetaText, { color: colors.muted }]}>
          Client ID {maskClientIdShort(s.clientId)} · validadas
        </Text>
      </View>

      <ErrorText message={s.error} />

      <View style={styles.links}>
        <TouchableOpacity onPress={s.changeKeys} style={styles.link} accessibilityRole="button">
          <Text style={[styles.linkText, { color: colors.muted }]}>Trocar chaves</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={s.showTutorial} style={styles.link} accessibilityRole="button">
          <Text style={[styles.linkText, { color: colors.muted }]}>Ver tutorial</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  heading: {
    fontSize: 28,
    lineHeight: 33,
    fontFamily: tokens.typography.family.montserratBold,
    letterSpacing: -0.6,
    marginTop: 18,
  },
  sub: { fontSize: 15, lineHeight: 22, marginTop: 8 },
  cards: { marginTop: 22, gap: 10 },
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 20,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
  },
  chip: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  cardBody: { flex: 1, minWidth: 0 },
  cardTitle: { fontSize: 15.5, fontWeight: '600' },
  cardMeta: { fontSize: 12.5, marginTop: 2 },
  kmeta: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 18 },
  kmetaText: { fontSize: 13 },
  links: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 16 },
  link: { height: 40, justifyContent: 'center' },
  linkText: { fontSize: 14, fontWeight: '600' },
});
