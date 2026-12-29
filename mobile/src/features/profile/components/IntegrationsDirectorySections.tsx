import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { hapticFeedback } from '../../../theme/motion';
import { v6Radii } from '../../../theme/tokens';
import { withHexAlpha } from '../../finance/utils/financeHelpers';
import { IntegrationAppIcon } from './IntegrationAppIcon';

export interface DirectoryItem {
  id: string;
  name: string;
  desc: string;
  category: string;
  color: string;
  connected: boolean;
  logo?: string;
}

const POPULAR_IDS = [
  'gcal',
  'composio_googlecalendar',
  'composio_gmail',
  'wa',
  'composio_fathom',
  'composio_notion',
  'composio_slack',
  'composio_googledrive',
  'composio_github',
];

const CATEGORY_ORDER = [
  'Essenciais',
  'Reuniões & Agenda',
  'Projetos & Tarefas',
  'Arquivos & Nuvem',
  'Comunicação & Social',
  'Design, Vendas & Dev',
];

interface IntegrationsDirectorySectionsProps<T extends DirectoryItem> {
  items: T[];
  query: string;
  onSelectApp: (item: T) => void;
}

export function IntegrationsDirectorySections<T extends DirectoryItem>({
  items,
  query,
  onSelectApp,
}: IntegrationsDirectorySectionsProps<T>) {
  const { colors } = useTheme();
  const [expandedCats, setExpandedCats] = useState<Record<string, boolean>>({});

  const q = query.trim().toLowerCase();
  const filtered = useMemo(
    () =>
      !q
        ? items
        : items.filter((it) => `${it.name} ${it.desc} ${it.category}`.toLowerCase().includes(q)),
    [items, q]
  );

  const connectedItems = useMemo(() => items.filter((it) => it.connected), [items]);

  const popularItems = useMemo(() => {
    const byId = new Map(items.map((it) => [it.id, it]));
    return POPULAR_IDS.map((id) => byId.get(id)).filter((x): x is T => Boolean(x));
  }, [items]);

  const groupedCategories = useMemo(() => {
    const buckets = new Map<string, T[]>();
    for (const it of items) {
      const cat = CATEGORY_ORDER.includes(it.category) ? it.category : 'Essenciais';
      const arr = buckets.get(cat) || [];
      arr.push(it);
      buckets.set(cat, arr);
    }
    return CATEGORY_ORDER.filter((c) => (buckets.get(c)?.length || 0) > 0).map((cat) => ({
      name: cat,
      list: buckets.get(cat) || [],
    }));
  }, [items]);

  const toggleCategory = (cat: string) => {
    hapticFeedback.selection();
    setExpandedCats((prev) => ({ ...prev, [cat]: !prev[cat] }));
  };

  if (q.length > 0) {
    if (filtered.length === 0) {
      return <Text style={[st.empty, { color: colors.muted }]}>Nenhuma integração encontrada.</Text>;
    }
    return (
      <View style={st.section}>
        <View style={st.secHeader}>
          <Text style={[st.secTitle, { color: colors.ink }]}>Resultados</Text>
          <Text style={[st.secCount, { color: colors.muted }]}>{filtered.length}</Text>
        </View>
        <View style={st.card}>
          {filtered.map((it, idx) => (
            <TouchableOpacity
              key={it.id}
              style={[
                st.row,
                idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.hairline },
              ]}
              onPress={() => onSelectApp(it)}
              accessibilityRole="button"
              accessibilityLabel={`${it.name}: ${it.connected ? 'Conectado' : 'Conectar'}`}
            >
              <View style={[st.appIcon, { backgroundColor: withHexAlpha(colors.ink, 0.05) }]}>
                <IntegrationAppIcon id={it.id} name={it.name} logo={it.logo} color={it.color} size={22} />
              </View>
              <View style={st.rowText}>
                <Text style={[st.rowTitle, { color: colors.ink }]}>{it.name}</Text>
                <Text style={[st.rowSub, { color: colors.muted }]} numberOfLines={1}>
                  {it.category}
                </Text>
              </View>
              <View
                style={[
                  st.statusPill,
                  { backgroundColor: it.connected ? colors.greenBg : colors.surfaceContainerHigh },
                ]}
              >
                <Text style={[st.statusPillText, { color: it.connected ? colors.acc : colors.ink }]}>
                  {it.connected ? '✓' : 'Conectar'}
                </Text>
              </View>
            </TouchableOpacity>
          ))}
        </View>
      </View>
    );
  }

  return (
    <>
      {connectedItems.length > 0 && (
        <View style={st.section}>
          <View style={st.secHeader}>
            <Text style={[st.secTitle, { color: colors.ink }]}>Conectadas</Text>
            <Text style={[st.secCount, { color: colors.muted }]}>{connectedItems.length}</Text>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.hRow}>
            {connectedItems.map((it) => (
              <TouchableOpacity
                key={it.id}
                onPress={() => onSelectApp(it)}
                accessibilityRole="button"
                accessibilityLabel={`${it.name} conectado`}
              >
                <View style={[st.connChip, { backgroundColor: 'transparent', borderColor: colors.hairline }]}>
                  <IntegrationAppIcon id={it.id} name={it.name} logo={it.logo} color={it.color} size={18} />
                  <Text style={[st.connChipText, { color: colors.ink }]} numberOfLines={1}>
                    {it.name}
                  </Text>
                  <View style={[st.dot, { backgroundColor: colors.acc }]} />
                </View>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      )}

      {popularItems.length > 0 && (
        <View style={st.section}>
          <View style={st.secHeader}>
            <Text style={[st.secTitle, { color: colors.muted }]}>Populares</Text>
            <Text style={[st.secCount, { color: colors.muted }]}>1 clique</Text>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.hRow}>
            {popularItems.map((it) => (
              <TouchableOpacity
                key={it.id}
                onPress={() => onSelectApp(it)}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel={`${it.name}: ${it.connected ? 'Conectado' : 'Conectar'}`}
              >
                <View style={[st.popCard, { backgroundColor: 'transparent', borderColor: colors.hairline }]}>
                  <View style={[st.appIcon, { backgroundColor: withHexAlpha(colors.ink, 0.05) }]}>
                    <IntegrationAppIcon id={it.id} name={it.name} logo={it.logo} color={it.color} size={22} />
                  </View>
                  <Text style={[st.popTitle, { color: colors.ink }]} numberOfLines={1}>
                    {it.name}
                  </Text>
                  <Text style={[st.popDesc, { color: colors.muted }]} numberOfLines={2}>
                    {it.desc}
                  </Text>
                  <View
                    style={[
                      st.popBtn,
                      { backgroundColor: it.connected ? colors.greenBg : colors.surfaceContainerHigh },
                    ]}
                  >
                    <Text style={[st.statusPillText, { color: it.connected ? colors.acc : colors.ink }]}>
                      {it.connected ? '✓ Conectado' : 'Conectar'}
                    </Text>
                  </View>
                </View>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      )}

      <View style={st.section}>
        <View style={st.secHeader}>
          <Text style={[st.secTitle, { color: colors.muted }]}>Explorar por categoria</Text>
          <Text style={[st.secCount, { color: colors.muted }]}>{groupedCategories.length} grupos</Text>
        </View>
        <View style={st.catStack}>
          {groupedCategories.map(({ name, list }, idx) => {
            const isOpen = Boolean(expandedCats[name]);
            const seenKeys = new Set<string>();
            const preview = list.filter((item) => {
              const key = item.name.trim().slice(0, 2).toUpperCase();
              if (seenKeys.has(key)) return false;
              seenKeys.add(key);
              return true;
            }).slice(0, 4);
            return (
              <View
                key={name}
                style={[
                  st.catCard,
                  idx > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.hairline },
                ]}
              >
                <TouchableOpacity
                  style={st.catHeader}
                  onPress={() => toggleCategory(name)}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: isOpen }}
                >
                  <View style={st.rowText}>
                    <Text style={[st.rowTitle, { color: colors.ink }]}>{name}</Text>
                    <Text style={[st.rowSub, { color: colors.muted }]}>
                      {list.length} {list.length === 1 ? 'app' : 'apps'}
                    </Text>
                  </View>
                  <View style={st.previewRow}>
                    {preview.map((p) => (
                      <View
                        key={p.id}
                        style={[st.miniIcon, { backgroundColor: colors.surfaceContainerHigh }]}
                      >
                        <IntegrationAppIcon id={p.id} name={p.name} logo={p.logo} color={p.color} size={14} />
                      </View>
                    ))}
                  </View>
                  <ProtoUiIcon name={isOpen ? 'expand-more' : 'chevron-right'} size={18} color={colors.muted} />
                </TouchableOpacity>

                {isOpen && (
                  <View style={[st.gridWrap, { borderTopColor: colors.hairline }]}>
                    {list.map((it) => (
                      <TouchableOpacity
                        key={it.id}
                        style={[st.gridCell, { backgroundColor: 'transparent' }]}
                        onPress={() => onSelectApp(it)}
                        accessibilityRole="button"
                        accessibilityLabel={`${it.name}: ${it.connected ? 'Conectado' : 'Conectar'}`}
                      >
                        <View style={st.gridTop}>
                          <View style={[st.gridIcon, { backgroundColor: withHexAlpha(colors.bg, 0.9) }]}>
                            <IntegrationAppIcon id={it.id} name={it.name} logo={it.logo} color={it.color} size={20} />
                          </View>
                          {it.connected && <View style={[st.dot, { backgroundColor: colors.acc }]} />}
                        </View>
                        <Text style={[st.gridTitle, { color: colors.ink }]} numberOfLines={1}>
                          {it.name}
                        </Text>
                        <Text style={[st.gridAction, { color: it.connected ? colors.acc : colors.muted }]}>
                          {it.connected ? 'Conectado' : 'Conectar'}
                        </Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                )}
              </View>
            );
          })}
        </View>
      </View>
    </>
  );
}

const st = StyleSheet.create({
  section: { marginTop: 26 },
  secHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, paddingHorizontal: 2 },
  secTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 14, fontWeight: '600', letterSpacing: 0 },
  secCount: { fontFamily: 'Inter_500Medium', fontSize: 13.5, fontVariant: ['tabular-nums'] },
  hRow: { gap: 10, paddingRight: 8 },
  connChip: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 14, paddingLeft: 10, height: 46, borderRadius: v6Radii.pill, borderWidth: StyleSheet.hairlineWidth },
  connChipText: { fontFamily: 'Inter_600SemiBold', fontSize: 14, fontWeight: '600', maxWidth: 120 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  popCard: { width: 158, padding: 14, gap: 6, borderRadius: v6Radii.lg, borderWidth: StyleSheet.hairlineWidth },
  popTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 15.5, fontWeight: '600', marginTop: 4 },
  popDesc: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 17, minHeight: 34 },
  popBtn: { marginTop: 6, minHeight: 40, paddingVertical: 8, borderRadius: v6Radii.pill, alignItems: 'center', justifyContent: 'center' },
  catStack: { backgroundColor: 'transparent' },
  catCard: { overflow: 'hidden' },
  catHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 2, paddingVertical: 15, minHeight: 68 },
  previewRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  miniIcon: { width: 26, height: 26, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  gridWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, padding: 12, borderTopWidth: StyleSheet.hairlineWidth },
  gridCell: { width: '48.2%', borderRadius: v6Radii.md, padding: 12, gap: 6 },
  gridTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  gridIcon: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  gridTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 14.5, fontWeight: '600' },
  gridAction: { fontFamily: 'Inter_600SemiBold', fontSize: 12.5, fontWeight: '600' },
  card: { backgroundColor: 'transparent' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 13, paddingHorizontal: 2, paddingVertical: 14, minHeight: 64 },
  appIcon: { width: 42, height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  rowText: { flex: 1 },
  rowTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 16, fontWeight: '600' },
  rowSub: { fontFamily: 'Inter_400Regular', fontSize: 14, marginTop: 2 },
  statusPill: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: v6Radii.pill },
  statusPillText: { fontFamily: 'Inter_600SemiBold', fontSize: 13, fontWeight: '600' },
  empty: { fontFamily: 'Inter_400Regular', textAlign: 'center', marginTop: 28, fontSize: 14 },
});
