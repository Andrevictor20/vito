import React, { useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useTheme } from '../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { navigateToIntegrations } from '../../../navigation/navigationRef';
import { PressableScale } from '../../../theme/vitoMotion';
import { BotAppInfo, BotTemplate, SkillPackage } from '../types/routines';
import { RoutineCompileSheet } from './RoutineCompileSheet';
import { RoutineIconBadge } from './RoutineIconBadge';

export interface BotsCatalogTabProps {
  templates: BotTemplate[];
  skills: SkillPackage[];
  apps?: BotAppInfo[];
  onSelectTemplate: (template: BotTemplate) => void;
  onSelectSkill: (skill: SkillPackage) => void;
  onCreateRoutineFromScratch: () => void;
  onRoutineCompiled?: (routineId?: string) => void;
}

type CatalogFilterKey =
  | 'all'
  | 'habits'
  | 'interests'
  | 'finance'
  | 'communication'
  | 'projects';

const CATALOG_FILTERS: readonly { id: CatalogFilterKey; label: string }[] = [
  { id: 'all', label: 'Todos' },
  { id: 'habits', label: 'Hábitos' },
  { id: 'interests', label: 'Interesses' },
  { id: 'finance', label: 'Finanças' },
  { id: 'communication', label: 'Comunicação' },
  { id: 'projects', label: 'Rotina & Projetos' },
];

const FREE_CREATE_CHIPS: readonly string[] = [
  'Avisar se passagem cair abaixo de R$ 2.500',
  'Resumir faturas no e-mail todo dia às 8h',
  'Lembrar de beber água de 2h em 2h',
  'Checar hora de sair antes dos compromissos',
];

function matchesCatalogFilter(tpl: BotTemplate, filter: CatalogFilterKey): boolean {
  if (filter === 'all') return true;
  const hay = `${tpl.category} ${tpl.name} ${tpl.goal}`.toLowerCase();
  switch (filter) {
    case 'habits':
      return /h[áa]bit|di[áa]ri|lembrete|rotina|resumo|rep[óo]rter|sair/.test(hay);
    case 'interests':
      return /passag|voo|pre[çc]o|promo|oferta|jogo|not[íi]cia|edital|concurso/.test(hay);
    case 'finance':
      return /finan|gasto|cobran|boleto|fatura|conta|or[çc]amento/.test(hay);
    case 'communication':
      return /comunica|follow|mensag|e-mail|gmail|outlook|whatsapp|resposta/.test(hay);
    case 'projects':
      return /projeto|trello|prazo|rotina|sair|agenda|compromisso/.test(hay);
  }
}

function getTemplateRequiredApps(tpl: BotTemplate, apps: BotAppInfo[]): BotAppInfo[] {
  const actions = tpl.actions ?? [];
  return apps.filter((app) => {
    const appActions = Array.isArray(app.actions) ? app.actions : [];
    return appActions.some((a) => actions.includes(a.action_key));
  });
}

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
  apps = [],
  onSelectTemplate,
  onCreateRoutineFromScratch,
  onRoutineCompiled,
}) => {
  const { colors } = useTheme();
  const [activeFilter, setActiveFilter] = useState<CatalogFilterKey>('all');
  const [freePrompt, setFreePrompt] = useState('');
  const [compileOpen, setCompileOpen] = useState(false);
  const [compileInitialGoal, setCompileInitialGoal] = useState('');

  const filteredTemplates = templates.filter((tpl) => matchesCatalogFilter(tpl, activeFilter));

  const openCompile = (text: string) => {
    const clean = text.trim();
    if (!clean) {
      onCreateRoutineFromScratch();
      return;
    }
    setCompileInitialGoal(clean);
    setCompileOpen(true);
  };

  return (
    <>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <View
          style={[
            styles.createBox,
            { backgroundColor: colors.surfaceContainer, borderColor: colors.hairline },
          ]}
        >
          <View style={styles.createInputRow}>
            <ProtoUiIcon name="auto-awesome" size={18} color={colors.blue} />
            <TextInput
              value={freePrompt}
              onChangeText={setFreePrompt}
              onSubmitEditing={() => openCompile(freePrompt)}
              returnKeyType="send"
              placeholder="Criar rotina com o Vito..."
              placeholderTextColor={colors.muted}
              style={[styles.createInput, { color: colors.ink }]}
            />
            <TouchableOpacity
              style={[styles.sendBtn, { backgroundColor: colors.ink }]}
              onPress={() => openCompile(freePrompt)}
              accessibilityLabel="Criar rotina"
            >
              <ProtoUiIcon name="arrow-upward" size={16} color={colors.bg} />
            </TouchableOpacity>
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.ideaChipsRow}
          >
            {FREE_CREATE_CHIPS.map((chip) => (
              <TouchableOpacity
                key={chip}
                style={[styles.ideaChip, { backgroundColor: colors.bg, borderColor: colors.line }]}
                onPress={() => openCompile(chip)}
              >
                <Text style={[styles.ideaChipText, { color: colors.ink }]} numberOfLines={1}>
                  {chip}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>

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

        <View style={styles.flatList}>
          {filteredTemplates.map((tpl) => {
            const tone = resolveTone(tpl.color, colors);
            const reqApps = getTemplateRequiredApps(tpl, apps);
            return (
              <PressableScale
                key={tpl.key}
                style={[
                  styles.flatRow,
                  { backgroundColor: colors.surfaceContainerLow, borderColor: colors.line },
                ]}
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
                  {reqApps.length > 0 && (
                    <View style={styles.prereqRow}>
                      {reqApps.slice(0, 3).map((app) => {
                        const connected = Boolean(app.connected);
                        return (
                          <TouchableOpacity
                            key={app.app_key}
                            disabled={connected}
                            onPress={() => navigateToIntegrations()}
                            style={[
                              styles.prereqPill,
                              { backgroundColor: connected ? colors.greenBg : colors.orangeBg },
                            ]}
                          >
                            <Text
                              style={[
                                styles.prereqText,
                                { color: connected ? colors.acc : colors.orange },
                              ]}
                            >
                              {app.name} {connected ? '✓' : '⚠ Conectar'}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  )}
                </View>
                <Text style={[styles.addActionLabel, { color: colors.acc }]}>Adicionar</Text>
              </PressableScale>
            );
          })}
        </View>
      </ScrollView>

      <RoutineCompileSheet
        visible={compileOpen}
        initialGoal={compileInitialGoal}
        apps={apps}
        onClose={() => setCompileOpen(false)}
        onActivated={(routineId) => {
          setFreePrompt('');
          onRoutineCompiled?.(routineId);
        }}
        onFallbackToChat={onCreateRoutineFromScratch}
      />
    </>
  );
};

const styles = StyleSheet.create({
  scrollContent: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 180 },
  createBox: {
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
    gap: 10,
    marginBottom: 14,
  },
  createInputRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  createInput: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 13.5, paddingVertical: 4 },
  sendBtn: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  ideaChipsRow: { gap: 6 },
  ideaChip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, borderWidth: StyleSheet.hairlineWidth },
  ideaChipText: { fontFamily: 'Inter_500Medium', fontSize: 11.5, fontWeight: '500' },
  prereqRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  prereqPill: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  prereqText: { fontFamily: 'Inter_600SemiBold', fontSize: 10.5, fontWeight: '600' },
  filterChipsRow: { gap: 8, marginBottom: 14 },
  filterChip: { height: 34, paddingHorizontal: 14, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  filterChipText: { fontFamily: 'Inter_500Medium', fontSize: 12.5, fontWeight: '500' },
  flatList: { gap: 10 },
  flatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
  },
  rowInfo: { flex: 1, minWidth: 0, gap: 2 },
  tileCategory: { fontFamily: 'Inter_500Medium', fontSize: 11, fontWeight: '500', textTransform: 'uppercase', letterSpacing: 0.2 },
  tileName: { fontFamily: 'Inter_500Medium', fontSize: 15, fontWeight: '500' },
  tileGoal: { fontFamily: 'Inter_400Regular', fontSize: 12.5, lineHeight: 17 },
  addActionLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 13, fontWeight: '600' },
});

export const RoutinesCatalogTab = BotsCatalogTab;
