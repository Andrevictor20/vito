import React, { useRef, useState } from 'react';
import {
  FlatList,
  NativeScrollEvent,
  NativeSyntheticEvent,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { ProtoUiIcon, type ProtoUiIconName } from '../../../../icons/ProtoUiIcons';
import { PressableScale } from '../../../../theme/vitoMotion';
import { useTheme } from '../../../../context/ThemeContext';
import { tokens } from '../../../../theme/tokens';
import { getFinTokens } from './byokUi';

const CARDS: { icon: ProtoUiIconName; title: string; text: string; bullets: string[] }[] = [
  {
    icon: 'lock-outline',
    title: 'Privacidade total',
    text: 'Seus dados bancários vão direto do seu celular para o seu espaço pessoal, sem passar por servidores terceiros.',
    bullets: ['Acesso somente leitura (nunca movimenta dinheiro)', 'Suas chaves ficam guardadas no aparelho'],
  },
  {
    icon: 'vpn-key',
    title: 'Chave gratuita na Pluggy',
    text: 'Vamos te guiar passo a passo no painel da Pluggy para copiar seu código de acesso em menos de 1 minuto.',
    bullets: ['Passo a passo numerado na próxima tela', 'Botão Colar automático ao voltar'],
  },
  {
    icon: 'account-balance',
    title: 'Conexão pelo seu banco',
    text: 'Você escolhe seus bancos e autoriza diretamente pelo aplicativo oficial de cada banco com sua biometria.',
    bullets: ['Compatível com os principais bancos do Brasil', 'Você pode desconectar quando quiser'],
  },
];

interface Props {
  onDone: () => void;
}

/** Mini-tutorial `#s-fon` (`tutV` em Vito-telas-atualizadas.html): ícone 64×64 `--fin`, pílula ativa 22px. */
export const ByokTutorialCards: React.FC<Props> = ({ onDone }) => {
  const { colors, isDark } = useTheme();
  const { fin, finBg } = getFinTokens(colors, isDark);
  const { width } = useWindowDimensions();
  const cardW = Math.max(width - 44, 260);
  const [index, setIndex] = useState(0);
  const listRef = useRef<FlatList>(null);
  const last = index === CARDS.length - 1;

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const nextIdx = Math.round(e.nativeEvent.contentOffset.x / cardW);
    if (nextIdx >= 0 && nextIdx < CARDS.length) setIndex(nextIdx);
  };

  const next = () => {
    if (last) return onDone();
    const target = index + 1;
    setIndex(target);
    listRef.current?.scrollToIndex({ index: target, animated: true });
  };

  return (
    <View style={styles.root}>
      <FlatList
        ref={listRef}
        data={CARDS}
        keyExtractor={(c) => c.title}
        horizontal
        pagingEnabled
        snapToInterval={cardW}
        decelerationRate="fast"
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={onScroll}
        getItemLayout={(_, i) => ({ length: cardW, offset: cardW * i, index: i })}
        renderItem={({ item, index: itemIdx }) => (
          <View style={[styles.slide, { width: cardW }]}>
            <View style={[styles.card, { backgroundColor: colors.surf, borderColor: colors.hairline }]}>
              <View style={[styles.chipBig, { backgroundColor: finBg }]}>
                <ProtoUiIcon name={item.icon} size={30} color={fin} />
              </View>
              <Text style={[styles.eyebrow, { color: colors.muted }]}>PASSO {itemIdx + 1} DE 3</Text>
              <Text style={[styles.title, { color: colors.ink }]}>{item.title}</Text>
              <Text style={[styles.text, { color: colors.muted }]}>{item.text}</Text>
              <View style={styles.bullets}>
                {item.bullets.map((b: string) => (
                  <View key={b} style={styles.bulletRow}>
                    <ProtoUiIcon name="check-circle" size={16} color={colors.acc} />
                    <Text style={[styles.bulletText, { color: colors.ink }]}>{b}</Text>
                  </View>
                ))}
              </View>
            </View>
          </View>
        )}
      />

      <View style={styles.dots}>
        {CARDS.map((c, i) => {
          const active = i === index;
          return (
            <View
              key={c.title}
              style={[styles.dot, { width: active ? 22 : 7, backgroundColor: active ? colors.ink : colors.hairline }]}
            />
          );
        })}
      </View>

      <View style={styles.footer}>
        <PressableScale
          style={[styles.btn, { backgroundColor: colors.ink }]}
          onPress={next}
          accessibilityRole="button"
          accessibilityLabel={last ? 'Começar configuração' : 'Próximo card'}
        >
          <Text style={[styles.btnText, { color: colors.bg }]}>{last ? 'Começar' : 'Próximo'}</Text>
        </PressableScale>
        {!last && (
          <TouchableOpacity onPress={onDone} style={styles.skip} hitSlop={tokens.hitSlop.sm} accessibilityRole="button">
            <Text style={[styles.skipText, { color: colors.muted }]}>Pular</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'space-between', paddingTop: 12 },
  slide: { paddingRight: 8, justifyContent: 'center' },
  card: {
    padding: 24,
    minHeight: 340,
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 26,
  },
  chipBig: { width: 64, height: 64, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  eyebrow: { fontSize: 11.5, fontWeight: '600', letterSpacing: 0.7, marginTop: 22 },
  title: {
    fontSize: 27,
    lineHeight: 32,
    fontFamily: tokens.typography.family.montserratBold,
    letterSpacing: -0.6,
    marginTop: 8,
  },
  text: { fontSize: 15, lineHeight: 22, marginTop: 8 },
  bullets: { marginTop: 18, gap: 10 },
  bulletRow: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  bulletText: { flex: 1, fontSize: 13.5, lineHeight: 19, fontWeight: '500' },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: 20 },
  dot: { height: 7, borderRadius: 4 },
  footer: { marginTop: 18 },
  btn: { height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center' },
  btnText: { fontSize: 15, fontWeight: '600' },
  skip: { alignItems: 'center', justifyContent: 'center', height: 40, marginTop: 6 },
  skipText: { fontSize: 14, fontWeight: '600' },
});
