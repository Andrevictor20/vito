import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTheme } from '../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { ApiClient } from '../../../services/api/client';
import { RoutineAdjustSheet } from '../components/RoutineAdjustSheet';
import { RoutineConfigTab } from '../components/RoutineConfigTab';
import { RoutineOverviewTab } from '../components/RoutineOverviewTab';
import {
  RoutineOverviewResponse,
  Routines2Api,
} from '../services/routines2Api';

export interface RoutineDetail2ScreenProps {
  client: ApiClient;
  routineId: string;
  onBack?: () => void;
  onInvalidate?: (queries: string[]) => void;
}

export function RoutineDetail2Screen({
  client,
  routineId,
  onBack,
  onInvalidate,
}: RoutineDetail2ScreenProps) {
  const { colors } = useTheme();
  const api = useMemo(() => new Routines2Api(client), [client]);
  const [tab, setTab] = useState<'overview' | 'config'>('overview');
  const [data, setData] = useState<RoutineOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [sheetOpen, setSheetOpen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.fetchOverview(routineId);
      setData(res);
    } finally {
      setLoading(false);
    }
  }, [api, routineId]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleQuickCommand = async (cmd: string) => {
    const res = await api.sendAdjustment(routineId, cmd);
    setData((prev) => (prev ? { ...prev, routine: res.routine } : prev));
    if (onInvalidate) onInvalidate(res.invalidate_queries);
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.page }]} edges={['top', 'bottom']}>
      <View style={styles.header}>
        {onBack && (
          <TouchableOpacity onPress={onBack} style={styles.backBtn} accessibilityLabel="Voltar">
            <ProtoUiIcon name="chevron-left" size={22} color={colors.ink} />
          </TouchableOpacity>
        )}
      </View>

      {loading || !data ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.ink} />
        </View>
      ) : (
        <>
          <View style={styles.titleBlock}>
            <Text style={[styles.title, { color: colors.ink }]}>{data.routine.title}</Text>
            <View
              style={[
                styles.statusBadge,
                {
                  backgroundColor: data.routine.enabled
                    ? colors.successContainer
                    : colors.accents.amberContainer,
                },
              ]}
            >
              <Text
                style={[
                  styles.statusText,
                  {
                    color: data.routine.enabled
                      ? colors.onSuccessContainer
                      : colors.accents.amberText,
                  },
                ]}
              >
                {data.routine.enabled ? 'Ativa' : 'Pausada'}
              </Text>
            </View>
          </View>

          <View style={[styles.segmentWrap, { backgroundColor: colors.line }]}>
            <TouchableOpacity
              style={[styles.segmentBtn, tab === 'overview' && { backgroundColor: colors.bg }]}
              onPress={() => setTab('overview')}
            >
              <Text
                style={[
                  styles.segmentText,
                  { color: tab === 'overview' ? colors.ink : colors.muted },
                  tab === 'overview' && styles.segmentTextActive,
                ]}
              >
                Visão geral
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.segmentBtn, tab === 'config' && { backgroundColor: colors.bg }]}
              onPress={() => setTab('config')}
            >
              <Text
                style={[
                  styles.segmentText,
                  { color: tab === 'config' ? colors.ink : colors.muted },
                  tab === 'config' && styles.segmentTextActive,
                ]}
              >
                Configurar
              </Text>
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.scrollContent}>
            {tab === 'overview' ? (
              <RoutineOverviewTab
                runs={data.runs}
                budgetSummaryPt={data.budget_summary_pt}
                targetLabel={
                  typeof data.snapshot?.target_label === 'string'
                    ? data.snapshot.target_label
                    : undefined
                }
                targetValue={
                  typeof data.snapshot?.target_value === 'number'
                    ? data.snapshot.target_value
                    : undefined
                }
                series={
                  Array.isArray(data.snapshot?.series)
                    ? (data.snapshot.series as Array<{ label: string; value: number }>)
                    : undefined
                }
              />
            ) : (
              <RoutineConfigTab
                routine={data.routine}
                budgetSummaryPt={data.budget_summary_pt}
                onQuickCommand={(cmd) => void handleQuickCommand(cmd)}
              />
            )}
          </ScrollView>

          <TouchableOpacity
            style={[styles.bottomBar, { backgroundColor: colors.bg, borderColor: colors.line }]}
            onPress={() => setSheetOpen(true)}
            accessibilityRole="button"
          >
            <Text style={[styles.bottomPlaceholder, { color: colors.muted }]}>Pedir ajuste nesta rotina...</Text>
            <View style={[styles.micBadge, { backgroundColor: colors.ink }]}>
              <ProtoUiIcon name="mic" size={16} color={colors.bg} />
            </View>
          </TouchableOpacity>

          <RoutineAdjustSheet
            client={client}
            visible={sheetOpen}
            routineId={routineId}
            chips={data.composer_chips}
            onClose={() => setSheetOpen(false)}
            onApplied={(res) => {
              setData((prev) => (prev ? { ...prev, routine: res.routine } : prev));
              if (onInvalidate) onInvalidate(res.invalidate_queries);
              void load();
            }}
          />
        </>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 4 },
  backBtn: { padding: 4, marginLeft: -4 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  titleBlock: { paddingHorizontal: 16, paddingTop: 8, gap: 6 },
  title: { fontSize: 22, fontWeight: '700' },
  statusBadge: {
    alignSelf: 'flex-start',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  statusText: { fontSize: 12, fontWeight: '600' },
  segmentWrap: {
    flexDirection: 'row',
    marginHorizontal: 16,
    marginVertical: 14,
    borderRadius: 999,
    padding: 3,
  },
  segmentBtn: { flex: 1, paddingVertical: 8, borderRadius: 999, alignItems: 'center' },
  segmentText: { fontSize: 14, fontWeight: '500' },
  segmentTextActive: { fontWeight: '600' },
  scrollContent: { paddingHorizontal: 16, paddingBottom: 24 },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 16,
    marginBottom: 10,
    borderRadius: 999,
    borderWidth: 1,
    paddingLeft: 16,
    paddingRight: 6,
    paddingVertical: 6,
  },
  bottomPlaceholder: { fontSize: 14 },
  micBadge: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
