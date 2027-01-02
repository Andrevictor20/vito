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
import { ProtoUiIcon } from '../../icons/ProtoUiIcons';
import { Header, HeaderRoundButton } from '../../components/common/Header';
import { SkeletonBlock } from '../../components/common/SkeletonBlock';
import { VitoFabMenu, VitoSelectionToolbar } from '../../components/ui';
import { useTheme } from '../../context/ThemeContext';
import { tabNavigationBus } from '../../services/dataSync';
import { hapticFeedback } from '../../theme/motion';
import { StaggerItem, SubTabTransition } from '../../theme/vitoMotion';
import { getCenteredContentStyle, useResponsiveLayout } from '../../utils/device/responsiveLayout';
import { useHomeDataContext } from '../../navigation/HomeDataProvider';
import { AgendaWeekStrip } from '../calendar/components/AgendaWeekStrip';
import { FullMonthCalendarView } from '../calendar/components/FullMonthCalendarView';
import { PlanItemDetailSheet } from '../calendar/components/PlanItemDetailSheet';
import { CollaborationsModal } from '../collaborations/components/CollaborationsModal';
import { PlanItemFormSheet } from './PlanItemFormSheet';
import { formatFullDateSubtitle, isFinancePlanItem } from './plansHelpers';
import { SharedPlansSection } from './SharedPlansSection';
import { usePlansTab } from './usePlansTab';
import {
  AllDoneSleepNote,
  BacklogAccordion,
  PlansEmptyDayCard,
  StaleTaskCard,
  TodayFilterBar,
  TodayGroupHeader,
  TodayItemCard,
  UpNextItemCard,
} from './PlansSectionCards';
import { plansStyles as styles } from './PlansTab.styles';

export const PlansTabView: React.FC = () => {
  const { colors } = useTheme();
  const layout = useResponsiveLayout();
  const home = useHomeDataContext();
  const p = usePlansTab();
  const selectedDayNum = p.selectedDateObj.getDate();
  const now = new Date();
  const isTodaySelected =
    p.selectedDateObj.getDate() === now.getDate() &&
    p.selectedDateObj.getMonth() === now.getMonth() &&
    p.selectedDateObj.getFullYear() === now.getFullYear();
  const dayTitle = isTodaySelected ? `Hoje, ${selectedDayNum}` : `Dia ${selectedDayNum}`;
  const fullDateSubtitle = formatFullDateSubtitle(p.selectedDateObj);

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
        subtitle={fullDateSubtitle}
        contextualActions={
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <HeaderRoundButton
              icon="groups"
              onPress={() => {
                hapticFeedback.selection();
                p.openCollaborations();
              }}
              accessibilityLabel="Colaborações"
              variant="default"
              size={20}
              testID="planos-collab"
            />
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
          </View>
        }
      />

      <ScrollView
        contentContainerStyle={[styles.scroll, getCenteredContentStyle(layout), { paddingBottom: 196 }]}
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
          weekStrip={p.overview?.week_strip}
        />

        {p.loading && !p.overview ? (
          <View style={{ gap: 12, marginTop: 14 }}>
            <SkeletonBlock height={72} borderRadius={18} />
            <SkeletonBlock height={72} borderRadius={18} />
            <SkeletonBlock height={56} borderRadius={18} />
          </View>
        ) : (
          <SubTabTransition tabKey={p.selectedDateObj.toDateString()}>
            {p.staleTop && (
              <StaggerItem index={0}>
                <StaleTaskCard
                  task={p.staleTop}
                  onAction={(task, action) => void p.handleTaskAction(task, action)}
                />
              </StaggerItem>
            )}

            <StaggerItem index={0}>
              <View style={styles.sectionHeaderRow}>
              <Text style={[styles.sectionTitle, { color: colors.ink, marginTop: 0, marginBottom: 0 }]}>
                {dayTitle}
              </Text>
              {p.todayItems.length > 0 && (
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
              )}
            </View>

            {p.todayItems.length > 0 && (
              <TodayFilterBar
                value={p.categoryFilter}
                onChange={p.setCategoryFilter}
                counts={p.categoryCounts}
              />
            )}
            </StaggerItem>

            {p.todayItems.length === 0 ? (
              <PlansEmptyDayCard onCreate={() => p.openCreateForm('task')} />
            ) : (
              <>
                {p.categoryFilter === 'finance' &&
                  p.todayItems
                    .filter((it) => isFinancePlanItem(it))
                    .map((it, idx, arr) => (
                      <StaggerItem key={it.id} index={Math.min(idx + 1, 5)}>
                        <TodayItemCard
                          item={it}
                          onSelect={p.setSelectedItem}
                          onComplete={(item) => void p.handleTaskAction(item, 'complete')}
                          onDefer={(item) => void p.rescheduleTomorrow(item)}
                          selectionMode={p.selectionMode}
                          selected={p.selectedIds.has(it.id)}
                          onToggleSelect={p.toggleSelectId}
                          showDivider={idx < arr.length - 1}
                        />
                      </StaggerItem>
                    ))}

                {(p.categoryFilter === 'all' || p.categoryFilter === 'event') &&
                  p.groupedToday.holidays.map((it, idx) => (
                    <TodayItemCard
                      key={it.id}
                      item={it}
                      onSelect={p.setSelectedItem}
                      onComplete={(item) => void p.handleTaskAction(item, 'complete')}
                      selectionMode={p.selectionMode}
                      selected={p.selectedIds.has(it.id)}
                      onToggleSelect={p.toggleSelectId}
                      showDivider={idx < p.groupedToday.holidays.length - 1 || p.groupedToday.events.length > 0}
                    />
                  ))}

                {p.categoryFilter === 'finance' &&
                  p.todayItems
                    .filter((it) => isFinancePlanItem(it))
                    .map((it, idx, arr) => (
                      <StaggerItem key={it.id} index={Math.min(idx + 1, 5)}>
                        <TodayItemCard
                          item={it}
                          onSelect={p.setSelectedItem}
                          onComplete={(item) => void p.handleTaskAction(item, 'complete')}
                          onDefer={(item) => void p.rescheduleTomorrow(item)}
                          selectionMode={p.selectionMode}
                          selected={p.selectedIds.has(it.id)}
                          onToggleSelect={p.toggleSelectId}
                          showDivider={idx < arr.length - 1}
                        />
                      </StaggerItem>
                    ))}

                {(p.categoryFilter === 'all' || p.categoryFilter === 'event') &&
                  p.groupedToday.events.length > 0 && (
                    <>
                      {p.categoryFilter === 'all' && (
                        <TodayGroupHeader
                          icon="calendar-today"
                          label="Eventos"
                          count={p.groupedToday.events.length}
                          color={colors.blue}
                        />
                      )}
                      {p.groupedToday.events.map((it, idx) => (
                        <TodayItemCard
                          key={it.id}
                          item={it}
                          onSelect={p.setSelectedItem}
                          onComplete={(item) => void p.handleTaskAction(item, 'complete')}
                          onDefer={(item) => void p.rescheduleTomorrow(item)}
                          selectionMode={p.selectionMode}
                          selected={p.selectedIds.has(it.id)}
                          onToggleSelect={p.toggleSelectId}
                          showDivider={idx < p.groupedToday.events.length - 1}
                        />
                      ))}
                    </>
                  )}

                {(p.categoryFilter === 'all' || p.categoryFilter === 'task') &&
                  p.groupedToday.tasks.length > 0 && (
                    <>
                      {p.categoryFilter === 'all' && (
                        <TodayGroupHeader
                          icon="checklist"
                          label="Tarefas"
                          count={p.groupedToday.tasks.length}
                          color={colors.acc}
                        />
                      )}
                      {p.groupedToday.tasks.map((it, idx) => (
                        <TodayItemCard
                          key={it.id}
                          item={it}
                          onSelect={p.setSelectedItem}
                          onComplete={(item) => void p.handleTaskAction(item, 'complete')}
                          onDefer={(item) => void p.rescheduleTomorrow(item)}
                          selectionMode={p.selectionMode}
                          selected={p.selectedIds.has(it.id)}
                          onToggleSelect={p.toggleSelectId}
                          showDivider={idx < p.groupedToday.tasks.length - 1}
                        />
                      ))}
                    </>
                  )}

                {(p.categoryFilter === 'all' || p.categoryFilter === 'reminder') &&
                  p.groupedToday.reminders.length > 0 && (
                    <>
                      {p.categoryFilter === 'all' && (
                        <TodayGroupHeader
                          icon="notifications-active"
                          label="Lembretes"
                          count={p.groupedToday.reminders.length}
                          color={colors.teal}
                        />
                      )}
                      {p.groupedToday.reminders.map((it, idx) => (
                        <TodayItemCard
                          key={it.id}
                          item={it}
                          onSelect={p.setSelectedItem}
                          onComplete={(item) => void p.handleTaskAction(item, 'complete')}
                          onDefer={(item) => void p.rescheduleTomorrow(item)}
                          selectionMode={p.selectionMode}
                          selected={p.selectedIds.has(it.id)}
                          onToggleSelect={p.toggleSelectId}
                          showDivider={idx < p.groupedToday.reminders.length - 1}
                        />
                      ))}
                    </>
                  )}

                {p.allActionableDone && <AllDoneSleepNote />}
              </>
            )}

            <StaggerItem index={2}>
              <Text style={[styles.sectionTitle, { color: colors.ink, marginTop: 26 }]}>Em seguida</Text>
              {p.upNextItems.length === 0 ? (
                <Text style={[styles.mutedText, { color: colors.muted, paddingVertical: 8 }]}>
                  Nada agendado para os próximos dias.
                </Text>
              ) : (
                p.upNextItems.map((it, idx) => (
                  <UpNextItemCard
                    key={it.id}
                    item={it}
                    onSelect={p.setSelectedItem}
                    showDivider={idx < p.upNextItems.length - 1}
                  />
                ))
              )}
            </StaggerItem>

            <StaggerItem index={3}>
              <SharedPlansSection
                spaces={p.spaces}
                negotiations={p.negotiations}
                onOpenCollaborations={p.openCollaborations}
              />
            </StaggerItem>

            <StaggerItem index={4}>
              <BacklogAccordion
                items={p.backlogItems}
                open={p.backlogOpen}
                onToggleOpen={() => p.setBacklogOpen((prev) => !prev)}
                onSelect={p.setSelectedItem}
                onToggleDone={(item) => void p.toggleTodoDone(item)}
              />
            </StaggerItem>
          </SubTabTransition>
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
          fabLabel="Novo item"
          openLabel="Fechar"
          style={styles.fabMenuWrap}
          actions={[
            {
              key: 'item',
              label: 'Novo item',
              subtitle: 'Tarefa com horário e lembrete',
              icon: 'check',
              tileColor: colors.teal,
              tileBg: colors.tealBg,
              onPress: () => p.openCreateForm('task'),
            },
            {
              key: 'reminder',
              label: 'Novo lembrete',
              subtitle: 'O Vito avisa na hora certa',
              icon: 'notifications-none',
              tileColor: colors.orange,
              tileBg: colors.orangeBg,
              onPress: () => p.openCreateForm('reminder'),
            },
            {
              key: 'routine',
              label: 'Nova rotina',
              subtitle: 'Repetição que o Vito acompanha',
              icon: 'repeat',
              tileColor: colors.blue,
              tileBg: colors.blueBg,
              onPress: () => tabNavigationBus.notify('triggers'),
            },
            {
              key: 'ask',
              label: 'Pedir ao Vito',
              subtitle: 'Descreva falando ou escrevendo',
              icon: 'auto-awesome',
              tileColor: colors.purple,
              tileBg: colors.purpleBg,
              onPress: () => tabNavigationBus.notify('chat'),
            },
          ]}
        />
      )}

      <CollaborationsModal
        visible={p.collabOpen}
        initialSpaceId={p.collabSpaceId}
        initialOpenCreate={p.collabOpenCreate}
        onClose={p.closeCollaborations}
        onChanged={() => void p.reloadSharedPlans()}
      />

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
