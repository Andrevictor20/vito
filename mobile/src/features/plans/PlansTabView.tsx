import React from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, Text, TextInput, View } from 'react-native';
import { ProtoUiIcon } from '../../icons/ProtoUiIcons';
import { Header, HeaderRoundButton } from '../../components/common/Header';
import { VitoGlassSurface } from '../../components/glass';
import { useTheme } from '../../context/ThemeContext';
import { v5Radii } from '../../theme/tokens';
import { hapticFeedback } from '../../theme/motion';
import { getCenteredContentStyle, useResponsiveLayout } from '../../utils/device/responsiveLayout';
import { chatPromptBus } from '../../services/dataSync';
import { voiceLensBus } from '../../services/voiceLensBus';
import { useHomeDataContext } from '../../navigation/HomeDataProvider';
import { AgendaWeekStrip } from '../calendar/components/AgendaWeekStrip';
import { FullMonthCalendarView } from '../calendar/components/FullMonthCalendarView';
import { QuickAddPlanSheet } from '../calendar/components/QuickAddPlanSheet';
import { PlanItemDetailSheet } from '../calendar/components/PlanItemDetailSheet';
import { usePlansTab } from './usePlansTab';
import { BacklogAccordion, StaleTaskCard, TodayItemCard, UpNextItemCard } from './PlansSectionCards';
import { plansStyles as styles } from './PlansTab.styles';

export const PlansTabView: React.FC = () => {
  const { colors } = useTheme();
  const layout = useResponsiveLayout();
  const home = useHomeDataContext();
  const p = usePlansTab();
  const selectedDayNum = p.selectedDateObj.getDate();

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
        title="Planos"
        subtitle={p.overview?.availability_hint || 'Organizando seu dia'}
        contextualActions={
          <>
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
            <HeaderRoundButton
              icon="add"
              onPress={() => {
                hapticFeedback.selection();
                p.setQuickAddVisible(true);
              }}
              accessibilityLabel="Adicionar tarefa ou compromisso"
              variant="default"
              size={22}
            />
            <HeaderRoundButton
              icon="auto-awesome"
              onPress={() => {
                hapticFeedback.selection();
                voiceLensBus.setContext({ scope: '@planos', isPrivacyHidden: false });
                chatPromptBus.notify('@planos Resuma meu dia e sugira foco');
              }}
              accessibilityLabel="Pedir ao Vito sobre planos"
              variant="primary"
              size={20}
            />
          </>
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
          <VitoGlassSurface variant="card" borderRadius={v5Radii.card} style={styles.loadingCard}>
            <ActivityIndicator size="small" color={colors.ink} />
          </VitoGlassSurface>
        ) : (
          <>
            {p.staleTop && (
              <StaleTaskCard
                task={p.staleTop}
                onAction={(task, action) => void p.handleTaskAction(task, action)}
              />
            )}

            <Text style={[styles.sectionTitle, { color: colors.ink }]}>Hoje, {selectedDayNum}</Text>
            {p.todayItems.length === 0 ? (
              <VitoGlassSurface variant="card" borderRadius={v5Radii.card} style={styles.emptyCard}>
                <Text style={[styles.mutedText, { color: colors.muted }]}>Sem compromissos pendentes para este dia.</Text>
              </VitoGlassSurface>
            ) : (
              p.todayItems.map((it) => (
                <TodayItemCard
                  key={it.id}
                  item={it}
                  onSelect={p.setSelectedItem}
                  onComplete={(item) => void p.handleTaskAction(item, 'complete')}
                />
              ))
            )}

            <Text style={[styles.sectionTitle, { color: colors.ink, marginTop: 6 }]}>Em seguida</Text>
            {p.upNextItems.length === 0 ? (
              <Text style={[styles.mutedText, { color: colors.muted, paddingHorizontal: 4 }]}>
                Nada agendado para os próximos dias.
              </Text>
            ) : (
              p.upNextItems.map((it) => (
                <UpNextItemCard key={it.id} item={it} onSelect={p.setSelectedItem} />
              ))
            )}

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

      <PlanItemDetailSheet
        item={p.selectedItem}
        onClose={() => p.setSelectedItem(null)}
        onSaveTitle={p.saveItemTitle}
        onToggleDone={p.toggleTodoDone}
        onRescheduleTomorrow={p.rescheduleTomorrow}
        onDelete={p.deleteItem}
      />

      <QuickAddPlanSheet
        visible={p.quickAddVisible}
        defaultDate={p.selectedDateObj}
        onClose={() => p.setQuickAddVisible(false)}
        onCreateTask={p.createTask}
        onCreateEvent={p.createEvent}
      />
    </View>
  );
};
