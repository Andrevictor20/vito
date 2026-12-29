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
import { VitoOrgControl } from '../../../components/ui/VitoOrgControl';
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
              <View
                style={[
                  styles.statusDot,
                  { backgroundColor: data.routine.enabled ? colors.acc : colors.muted },
                ]}
              />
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

          <VitoOrgControl<'overview' | 'config'>
            variant="segmented"
            value={tab}
            onChange={setTab}
            options={[
              { key: 'overview', label: 'Visão geral' },
              { key: 'config', label: 'Configurar' },
            ]}
            style={styles.segmentWrap}
          />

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
            style={[styles.bottomBar, { backgroundColor: colors.surfaceContainer }]}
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
  title: { fontFamily: 'Inter_600SemiBold', fontSize: 22, fontWeight: '600' },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  statusText: { fontFamily: 'Inter_500Medium', fontSize: 12, fontWeight: '500' },
  segmentWrap: {
    marginHorizontal: 16,
    marginVertical: 14,
  },
  scrollContent: { paddingHorizontal: 16, paddingBottom: 24 },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 16,
    marginBottom: 10,
    borderRadius: 999,
    paddingLeft: 16,
    paddingRight: 6,
    paddingVertical: 6,
  },
  bottomPlaceholder: { fontFamily: 'Inter_400Regular', fontSize: 14 },
  micBadge: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
