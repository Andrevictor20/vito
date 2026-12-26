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
    <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
      <View style={styles.header}>
        {onBack && (
          <TouchableOpacity onPress={onBack} style={styles.backBtn} accessibilityLabel="Voltar">
            <ProtoUiIcon name="chevron-left" size={22} color="#18181B" />
          </TouchableOpacity>
        )}
      </View>

      {loading || !data ? (
        <View style={styles.center}>
          <ActivityIndicator color="#18181B" />
        </View>
      ) : (
        <>
          <View style={styles.titleBlock}>
            <Text style={styles.title}>{data.routine.title}</Text>
            <View style={[styles.statusBadge, !data.routine.enabled && styles.statusPaused]}>
              <Text style={styles.statusText}>{data.routine.enabled ? 'Ativa' : 'Pausada'}</Text>
            </View>
          </View>

          <View style={styles.segmentWrap}>
            <TouchableOpacity
              style={[styles.segmentBtn, tab === 'overview' && styles.segmentActive]}
              onPress={() => setTab('overview')}
            >
              <Text style={[styles.segmentText, tab === 'overview' && styles.segmentTextActive]}>
                Visão geral
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.segmentBtn, tab === 'config' && styles.segmentActive]}
              onPress={() => setTab('config')}
            >
              <Text style={[styles.segmentText, tab === 'config' && styles.segmentTextActive]}>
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
            style={styles.bottomBar}
            onPress={() => setSheetOpen(true)}
            accessibilityRole="button"
          >
            <Text style={styles.bottomPlaceholder}>Pedir ajuste nesta rotina...</Text>
            <View style={styles.micBadge}>
              <ProtoUiIcon name="mic" size={16} color="#FFFFFF" />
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
  safe: { flex: 1, backgroundColor: '#F7F7F8' },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 4 },
  backBtn: { padding: 4, marginLeft: -4 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  titleBlock: { paddingHorizontal: 16, paddingTop: 8, gap: 6 },
  title: { fontSize: 22, fontWeight: '700', color: '#18181B' },
  statusBadge: {
    alignSelf: 'flex-start',
    backgroundColor: '#DCFCE7',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  statusPaused: { backgroundColor: '#FEF3C7' },
  statusText: { fontSize: 12, fontWeight: '600', color: '#166534' },
  segmentWrap: {
    flexDirection: 'row',
    marginHorizontal: 16,
    marginVertical: 14,
    backgroundColor: '#E4E4E7',
    borderRadius: 999,
    padding: 3,
  },
  segmentBtn: { flex: 1, paddingVertical: 8, borderRadius: 999, alignItems: 'center' },
  segmentActive: { backgroundColor: '#FFFFFF' },
  segmentText: { fontSize: 14, fontWeight: '500', color: '#52525B' },
  segmentTextActive: { color: '#18181B', fontWeight: '600' },
  scrollContent: { paddingHorizontal: 16, paddingBottom: 24 },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 16,
    marginBottom: 10,
    backgroundColor: '#FFFFFF',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#E4E4E7',
    paddingLeft: 16,
    paddingRight: 6,
    paddingVertical: 6,
  },
  bottomPlaceholder: { fontSize: 14, color: '#71717A' },
  micBadge: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: '#18181B',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
