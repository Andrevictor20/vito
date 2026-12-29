import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Animated, {
  Easing,
  Extrapolation,
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from '../../../context/ThemeContext';
import { MOTION_CURVES } from '../../../theme/motion';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { PressableScale, useReduceMotion } from '../../../theme/vitoMotion';
import { BotAppInfo, BotTemplate, SkillPackage } from '../types/bots';
import { getActionDisplayName } from '../utils/botsHelpers';
import { RoutineIconBadge } from './RoutineIconBadge';

export interface BotsCatalogTabProps {
  templates: BotTemplate[];
  skills: SkillPackage[];
  apps?: BotAppInfo[];
  onSelectTemplate: (template: BotTemplate) => void;
  onSelectSkill: (skill: SkillPackage) => void;
  onCreateRoutineFromScratch: () => void;
}

type CatalogSubTab = 'templates' | 'skills';
type CatalogFilterKey = 'all' | 'interests' | 'finance' | 'communication' | 'projects';

const CATALOG_FILTERS: readonly { id: CatalogFilterKey; label: string }[] = [
  { id: 'all', label: 'Todos' },
  { id: 'interests', label: 'Interesses' },
  { id: 'finance', label: 'Finanças' },
  { id: 'communication', label: 'Comunicação' },
  { id: 'projects', label: 'Rotina & Projetos' },
];

function matchesCatalogFilter(tpl: BotTemplate, filter: CatalogFilterKey): boolean {
  if (filter === 'all') return true;
  const hay = `${tpl.category} ${tpl.name} ${tpl.goal}`.toLowerCase();
  switch (filter) {
    case 'interests':
      return /passag|voo|pre[çc]o|promo|oferta|jogo|not[íi]cia|edital|concurso/.test(hay);
    case 'finance':
      return /finan|gasto|cobran|boleto|fatura|conta|or[çc]amento/.test(hay);
    case 'communication':
      return /comunica|follow|mensag|e-mail|gmail|whatsapp|resposta/.test(hay);
    case 'projects':
      return /projeto|trello|prazo|rotina|sair|agenda|compromisso/.test(hay);
  }
}

const SKILL_TONE_MAP: Record<string, string> = {
  cmp: 'orange',
  inv: 'blue',
  prep: 'purple',
  leave: 'teal',
  brief: 'acc',
  card: 'blue',
  draft: 'red',
  spend: 'fin',
};
const SKILL_TONE_CYCLE = ['blue', 'orange', 'purple', 'teal', 'acc', 'red', 'fin'];

function resolveTone(
  colorKey: string | undefined,
  colors: ReturnType<typeof useTheme>['colors'],
) {
  switch (colorKey) {
    case 'fin':
      return { fg: colors.fin, bg: colors.finBg };
    case 'red':
      return { fg: colors.red, bg: colors.redBg };
    case 'orange':
      return { fg: colors.orange, bg: colors.orangeBg };
    case 'teal':
      return { fg: colors.teal, bg: colors.tealBg };
    case 'purple':
      return { fg: colors.purple, bg: colors.purpleBg };
    case 'acc':
      return { fg: colors.acc, bg: colors.greenBg };
    case 'blue':
    default:
      return { fg: colors.blue, bg: colors.blueBg };
  }
}

export const BotsCatalogTab: React.FC<BotsCatalogTabProps> = ({
  templates,
  skills,
  apps = [],
  onSelectTemplate,
  onSelectSkill,
  onCreateRoutineFromScratch,
}) => {
  const { colors } = useTheme();
  const reduceMotion = useReduceMotion();
  const [subTab, setSubTab] = useState<CatalogSubTab>('templates');
  const [activeFilter, setActiveFilter] = useState<CatalogFilterKey>('all');
  const fadeAnim = useSharedValue(1);
  const firstRender = useRef(true);

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    if (reduceMotion) {
      cancelAnimation(fadeAnim);
      fadeAnim.value = 1;
      return;
    }
    const [x1, y1, x2, y2] = MOTION_CURVES.q;
    cancelAnimation(fadeAnim);
    fadeAnim.value = 0;
    fadeAnim.value = withTiming(1, {
      duration: 260,
      easing: Easing.bezier(x1, y1, x2, y2),
    });
    return () => cancelAnimation(fadeAnim);
  }, [subTab, reduceMotion, fadeAnim]);

  const contentAnimStyle = useAnimatedStyle(() => ({
    opacity: fadeAnim.value,
    transform: [
      { translateY: interpolate(fadeAnim.value, [0, 1], [8, 0], Extrapolation.CLAMP) },
    ],
  }));

  const filteredTemplates = templates.filter((tpl) => matchesCatalogFilter(tpl, activeFilter));

  return (
    <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
      <View style={styles.subTabsRow}>
        <TouchableOpacity
          style={[
            styles.subTabChip,
            { backgroundColor: subTab === 'templates' ? colors.ink : colors.surfaceContainer },
          ]}
          onPress={() => setSubTab('templates')}
        >
          <Text
            style={[
              styles.subTabText,
              { color: subTab === 'templates' ? colors.bg : colors.muted },
            ]}
          >
            Rotinas prontas
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[
            styles.subTabChip,
            { backgroundColor: subTab === 'skills' ? colors.ink : colors.surfaceContainer },
          ]}
          onPress={() => setSubTab('skills')}
        >
          <Text
            style={[
              styles.subTabText,
              { color: subTab === 'skills' ? colors.bg : colors.muted },
            ]}
          >
            Habilidades
          </Text>
        </TouchableOpacity>
      </View>

      <Animated.View style={contentAnimStyle}>
        {subTab === 'templates' ? (
          <>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filterChipsRow}
            >
              {CATALOG_FILTERS.map((f) => {
                const selected = activeFilter === f.id;
                return (
                  <TouchableOpacity
                    key={f.id}
                    style={[
                      styles.filterChip,
                      { backgroundColor: selected ? colors.ink : colors.surfaceContainer },
                    ]}
                    onPress={() => setActiveFilter(f.id)}
                  >
                    <Text
                      style={[
                        styles.filterChipText,
                        { color: selected ? colors.bg : colors.muted },
                      ]}
                    >
                      {f.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            <PressableScale
              style={[styles.heroCreateCard, { borderBottomColor: colors.hairline }]}
              onPress={onCreateRoutineFromScratch}
            >
              <RoutineIconBadge bare size={28} icon="auto-awesome" color="blue" />
              <View style={styles.heroCreateCol}>
                <Text style={[styles.heroCreateTitle, { color: colors.ink }]}>
                  Criar rotina do zero com o Vito
                </Text>
                <Text style={[styles.heroCreateSub, { color: colors.muted }]}>
                  Descreva o que deseja acompanhar e defina os canais
                </Text>
              </View>
              <ProtoUiIcon name="chevron-right" size={18} color={colors.muted} />
            </PressableScale>

            <View style={styles.flatList}>
              {filteredTemplates.map((tpl) => {
                const tone = resolveTone(tpl.color, colors);
                return (
                  <PressableScale
                    key={tpl.key}
                    style={[styles.flatRow, { borderBottomColor: colors.hairline }]}
                    onPress={() => onSelectTemplate(tpl)}
                  >
                    <RoutineIconBadge
                      bare
                      size={26}
                      icon={tpl.icon}
                      color={tpl.color}
                      category={tpl.category}
                    />
                    <View style={styles.rowInfo}>
                      <Text style={[styles.tileCategory, { color: tone.fg }]} numberOfLines={1}>
                        {tpl.category}
                      </Text>
                      <Text style={[styles.tileName, { color: colors.ink }]} numberOfLines={1}>
                        {tpl.name}
                      </Text>
                      <Text style={[styles.tileGoal, { color: colors.muted }]} numberOfLines={2}>
                        {tpl.goal}
                      </Text>
                    </View>
                    <Text style={[styles.addActionLabel, { color: colors.acc }]}>Adicionar</Text>
                  </PressableScale>
                );
              })}
            </View>
          </>
        ) : (
          <View style={styles.skillsList}>
            <Text style={[styles.skillsLead, { color: colors.muted }]}>
              Receitas reutilizáveis que qualquer rotina pode usar.
            </Text>
            {skills.map((skill, idx) => {
              const toneKey =
                SKILL_TONE_MAP[skill.key] ?? SKILL_TONE_CYCLE[idx % SKILL_TONE_CYCLE.length];
              const tone = resolveTone(toneKey, colors);
              return (
                <PressableScale
                  key={skill.key}
                  style={[styles.skillRow, { borderBottomColor: colors.hairline }]}
                  onPress={() => onSelectSkill(skill)}
                >
                  <ProtoUiIcon name={skill.icon || 'extension'} size={22} color={tone.fg} />
                  <View style={styles.skillInfo}>
                    <Text style={[styles.skillTitle, { color: colors.ink }]}>{skill.name}</Text>
                    <Text style={[styles.skillDesc, { color: colors.muted }]} numberOfLines={2}>
                      {skill.description}
                    </Text>
                    <Text style={[styles.skillActions, { color: tone.fg }]} numberOfLines={1}>
                      Usa: {(skill.actions ?? []).map((k) => getActionDisplayName(k, apps)).join(', ')}
                    </Text>
                  </View>
                  <ProtoUiIcon name="chevron-right" size={18} color={colors.muted} />
                </PressableScale>
              );
            })}
          </View>
        )}
      </Animated.View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  scrollContent: {
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 136,
  },
  subTabsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 14,
  },
  subTabChip: {
    height: 36,
    paddingHorizontal: 16,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subTabText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 13.5,
    fontWeight: '500',
  },
  filterChipsRow: {
    gap: 8,
    marginBottom: 14,
  },
  filterChip: {
    height: 34,
    paddingHorizontal: 14,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterChipText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 12.5,
    fontWeight: '500',
  },
  heroCreateCard: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 0,
    gap: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  heroCreateCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  heroCreateTitle: {
    fontFamily: 'Inter_500Medium',
    fontSize: 15,
    fontWeight: '500',
  },
  heroCreateSub: {
    fontFamily: 'Inter_400Regular',
    fontSize: 12.5,
    lineHeight: 17,
  },
  flatList: {
    gap: 0,
  },
  flatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
    paddingHorizontal: 0,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowInfo: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  tileCategory: {
    fontFamily: 'Inter_500Medium',
    fontSize: 11,
    fontWeight: '500',
    textTransform: 'uppercase',
    letterSpacing: 0.2,
  },
  tileName: {
    fontFamily: 'Inter_500Medium',
    fontSize: 15,
    fontWeight: '500',
  },
  tileGoal: {
    fontFamily: 'Inter_400Regular',
    fontSize: 12.5,
    lineHeight: 17,
  },
  addActionLabel: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 13,
    fontWeight: '600',
  },
  skillsList: {
    gap: 0,
  },
  skillsLead: {
    fontFamily: 'Inter_400Regular',
    fontSize: 13.5,
    marginBottom: 6,
  },
  skillRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingVertical: 13,
    paddingHorizontal: 0,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  skillInfo: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  skillTitle: {
    fontFamily: 'Inter_500Medium',
    fontSize: 15,
    fontWeight: '500',
  },
  skillDesc: {
    fontFamily: 'Inter_400Regular',
    fontSize: 12.5,
    lineHeight: 17,
  },
  skillActions: {
    fontFamily: 'Inter_500Medium',
    fontSize: 11.5,
    fontWeight: '500',
    marginTop: 2,
  },
});
