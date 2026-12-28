import React from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { ProtoUiIcon } from '../../icons/ProtoUiIcons';
import { Header, HeaderRoundButton } from '../../components/common/Header';
import { VitoFabMenu, VitoSelectionToolbar } from '../../components/ui';
import { useTheme } from '../../context/ThemeContext';
import { hapticFeedback } from '../../theme/motion';
import { getCenteredContentStyle, useResponsiveLayout } from '../../utils/device/responsiveLayout';
import { useHomeDataContext } from '../../navigation/HomeDataProvider';
import { AgendaWeekStrip } from '../calendar/components/AgendaWeekStrip';
import { FullMonthCalendarView } from '../calendar/components/FullMonthCalendarView';
import { PlanItemDetailSheet } from '../calendar/components/PlanItemDetailSheet';
import { PlanItemFormSheet } from './PlanItemFormSheet';
import { usePlansTab } from './usePlansTab';
import {
  BacklogAccordion,
  SharedPlansSection,
  StaleTaskCard,
  TodayItemCard,
  UpNextItemCard,
} from './PlansSectionCards';
import { plansStyles as styles } from './PlansTab.styles';

export const PlansTabView: React.FC = () => {
  const { colors } = useTheme();
  const layout = useResponsiveLayout();
  const navigation = useNavigation();
  const home = useHomeDataContext();
  const p = usePlansTab();
  const selectedDayNum = p.selectedDateObj.getDate();
  const shortDate = p.selectedDateObj
    .toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })
    .replace('.', '');
  const nav = navigation as unknown as { navigate: (name: string) => void };

  if (p.showFullCalendar) {
    return (
      <FullMonthCalendarView
        selectedDate={p.selectedDateObj}
        onSelectDate={(d) => {
          p.setSelectedDateObj(d);
          p.setShowFullCalendar(false);
        }}
        onBack={() => p.setShowFullCalendar(false)}
        events={home.events}
        dayEvents={home.dayEvents}
        eventDates={home.eventDates}
        totalTodos={home.todos.length}
        completedTodos={home.todos.filter((t) => t.status === 'completed').length}
        onCreateEvent={() => {
          p.setShowFullCalendar(false);
          p.setQuickAddVisible(true);
        }}
      />
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: 'transparent' }]}>
      <Header
        activeTab="calendar"
        align="left"
        title={`Planos · ${shortDate}`}
        subtitle={p.overview?.availability_hint || 'Organizando seu dia'}
        contextualActions={
          <HeaderRoundButton
            icon={p.searchOpen ? 'close' : 'search'}
            onPress={() => {
              hapticFeedback.selection();
              p.setSearchOpen((prev) => !prev);
              if (p.searchOpen) p.setSearchQuery('');
            }}
            accessibilityLabel="Buscar planos"
            variant="default"
            size={20}
          />
        }
      />

      <ScrollView
        contentContainerStyle={[styles.scroll, getCenteredContentStyle(layout), { paddingBottom: 132 }]}
        refreshControl={<RefreshControl refreshing={p.refreshing} onRefresh={p.onRefresh} tintColor={colors.ink} />}
        showsVerticalScrollIndicator={false}
      >
        {p.searchOpen && (
          <View style={[styles.searchBox, { backgroundColor: colors.surf, borderColor: colors.line }]}>
            <ProtoUiIcon name="search" size={18} color={colors.muted} />
            <TextInput
              style={[styles.searchInput, { color: colors.ink }]}
              placeholder="Buscar compromissos ou tarefas..."
              placeholderTextColor={colors.muted}
              value={p.searchQuery}
              onChangeText={p.setSearchQuery}
              autoFocus
            />
          </View>
        )}

        <AgendaWeekStrip
          selectedDate={p.selectedDateObj}
          onSelectDate={(d) => p.setSelectedDateObj(d)}
          onExpandCalendar={() => p.setShowFullCalendar(true)}
          eventDates={home.eventDates}
          events={home.events}
        />

        {p.loading && !p.overview ? (
          <View style={styles.loadingCard}>
            <ActivityIndicator size="small" color={colors.ink} />
          </View>
        ) : (
          <>
            {p.staleTop && (
              <StaleTaskCard
                task={p.staleTop}
                onAction={(task, action) => void p.handleTaskAction(task, action)}
              />
            )}

            <View style={styles.sectionHeaderRow}>
              <Text style={[styles.sectionTitle, { color: colors.ink, marginTop: 0, marginBottom: 0 }]}>
                Hoje, {selectedDayNum}
              </Text>
              <TouchableOpacity
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                onPress={() => {
                  hapticFeedback.selection();
                  if (p.selectionMode) p.clearSelection();
                  else p.setSelectionMode(true);
                }}
                accessibilityRole="button"
                accessibilityLabel={p.selectionMode ? 'Cancelar seleção' : 'Selecionar itens'}
              >
                <Text style={[styles.selectLink, { color: colors.acc }]}>
                  {p.selectionMode ? 'Cancelar' : 'Selecionar'}
                </Text>
              </TouchableOpacity>
            </View>
            {p.todayItems.length === 0 ? (
              <View style={[styles.emptyCard, { borderBottomColor: colors.line }]}>
                <Text style={[styles.mutedText, { color: colors.muted }]}>Sem compromissos pendentes para este dia.</Text>
              </View>
            ) : (
              p.todayItems.map((it) => (
                <TodayItemCard
                  key={it.id}
                  item={it}
                  onSelect={p.setSelectedItem}
                  onComplete={(item) => void p.handleTaskAction(item, 'complete')}
                  onDefer={(item) => void p.rescheduleTomorrow(item)}
                  selectionMode={p.selectionMode}
                  selected={p.selectedIds.has(it.id)}
                  onToggleSelect={p.toggleSelectId}
                />
              ))
            )}

            <Text style={[styles.sectionTitle, { color: colors.ink, marginTop: 28 }]}>Em seguida</Text>
            {p.upNextItems.length === 0 ? (
              <Text style={[styles.mutedText, { color: colors.muted, paddingVertical: 8 }]}>
                Nada agendado para os próximos dias.
              </Text>
            ) : (
              p.upNextItems.map((it) => (
                <UpNextItemCard key={it.id} item={it} onSelect={p.setSelectedItem} />
              ))
            )}

            <SharedPlansSection onOpenCollaborations={() => nav.navigate('Collaborations')} />

            <BacklogAccordion
              items={p.backlogItems}
              open={p.backlogOpen}
              onToggleOpen={() => p.setBacklogOpen((prev) => !prev)}
              onSelect={p.setSelectedItem}
              onToggleDone={(item) => void p.toggleTodoDone(item)}
            />
          </>
        )}
      </ScrollView>

      {p.selectionMode ? (
        <View style={styles.selectionToolbarWrap}>
          <VitoSelectionToolbar
            visible={p.selectionMode}
            selectedCount={p.selectedIds.size}
            onClear={p.clearSelection}
            actions={[
              {
                key: 'complete',
                label: 'Concluir',
                onPress: () => void p.bulkAction('complete', p.todayItems),
              },
              {
                key: 'defer',
                label: 'Adiar',
                onPress: () => void p.bulkAction('defer', p.todayItems),
              },
              {
                key: 'delete',
                label: 'Excluir',
                destructive: true,
                onPress: () => void p.bulkAction('delete', p.todayItems),
              },
            ]}
          />
        </View>
      ) : (
        <VitoFabMenu
          style={styles.fabMenuWrap}
          actions={[
            { key: 'item', label: 'Novo item', onPress: () => p.openCreateForm('task') },
            { key: 'reminder', label: 'Novo lembrete', onPress: () => p.openCreateForm('reminder') },
            { key: 'routine', label: 'Nova rotina', onPress: () => nav.navigate('Routines') },
            { key: 'ask', label: 'Pedir ao Vito', onPress: () => nav.navigate('Chat') },
          ]}
        />
      )}

      <PlanItemDetailSheet
        item={p.selectedItem}
        onClose={() => p.setSelectedItem(null)}
        onSaveTitle={p.saveItemTitle}
        onToggleDone={p.toggleTodoDone}
        onRescheduleTomorrow={p.rescheduleTomorrow}
        onDelete={p.deleteItem}
      />

      <PlanItemFormSheet
        visible={p.quickAddVisible}
        editingItem={p.editingItem}
        initialKind={p.formInitialKind}
        defaultDate={p.selectedDateObj}
        onClose={p.closeFormSheet}
        onSubmit={p.submitForm}
      />
    </View>
  );
};
