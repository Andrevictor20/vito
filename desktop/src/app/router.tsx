import React, { Suspense, lazy, useEffect } from 'react';
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useNavigate,
  useSearchParams,
} from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { useUIStore } from '@/store/uiStore';
import { DesktopLayout } from './shell/DesktopLayout';

const AuthView = lazy(() =>
  import('@/features/auth/components/AuthView').then((m) => ({ default: m.AuthView }))
);
const ChatView = lazy(() =>
  import('@/features/chat/components/ChatView').then((m) => ({ default: m.ChatView }))
);
const CalendarView = lazy(() =>
  import('@/features/plans/components/calendar/CalendarView').then((m) => ({ default: m.CalendarView }))
);
const TasksView = lazy(() =>
  import('@/features/plans/components/tasks/TasksView').then((m) => ({ default: m.TasksView }))
);
const MeetingsView = lazy(() =>
  import('@/features/plans/components/meetings/MeetingsView').then((m) => ({ default: m.MeetingsView }))
);
const ExecutiveSummariesView = lazy(() =>
  import('@/features/plans/components/summaries/ExecutiveSummariesView').then((m) => ({
    default: m.ExecutiveSummariesView,
  }))
);
const CollaborationsView = lazy(() =>
  import('@/features/collaborations/components/CollaborationsView').then((m) => ({
    default: m.CollaborationsView,
  }))
);
const IntegrationsPage = lazy(() =>
  import('@/features/integrations/components/IntegrationsPage').then((m) => ({
    default: m.IntegrationsPage,
  }))
);
const RoutinesView = lazy(() =>
  import('@/features/routines/components/RoutinesView').then((m) => ({ default: m.RoutinesView }))
);
const FinanceView = lazy(() =>
  import('@/features/finance/components/FinanceView').then((m) => ({ default: m.FinanceView }))
);
const SettingsView = lazy(() =>
  import('@/features/settings/components/SettingsView').then((m) => ({ default: m.SettingsView }))
);
const NotificationsInboxView = lazy(() =>
  import('@/features/notifications/components/NotificationsInboxView').then((m) => ({
    default: m.NotificationsInboxView,
  }))
);

const RouteFallback: React.FC = () => (
  <div className="flex-1 p-6 space-y-4">
    <div className="h-7 w-40 rounded-lg bg-[var(--bg-surface-alt)] animate-pulse" />
    <div className="h-44 w-full rounded-2xl bg-[var(--bg-surface-alt)] animate-pulse" />
  </div>
);

const ChatRoute: React.FC = () => {
  const navigate = useNavigate();
  const prompt = useUIStore((s) => s.pendingChatPrompt);
  const botId = useUIStore((s) => s.pendingChatBotId);
  const clearChatQueue = useUIStore((s) => s.clearChatQueue);

  useEffect(() => {
    if (prompt || botId) {
      const t = setTimeout(() => clearChatQueue(), 500);
      return () => clearTimeout(t);
    }
  }, [prompt, botId, clearChatQueue]);

  return (
    <ChatView
      initialPrompt={prompt ?? undefined}
      initialBotId={botId ?? undefined}
      onNavigateTab={(tab) => {
        const map: Record<string, string> = {
          calendar: '/planos',
          tasks: '/planos?tab=tarefas',
          meetings: '/planos?tab=booking',
          summaries: '/planos?tab=resumos',
          finance: '/financas',
          routines: '/rotinas',
          notifications: '/notificacoes',
          settings: '/voce',
        };
        navigate(map[tab] || '/conversa');
      }}
    />
  );
};

type PlanosTab = 'dia' | 'tarefas' | 'booking' | 'resumos';

const PlansShellPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const queueChatPrompt = useUIStore((s) => s.queueChatPrompt);

  const rawTab = searchParams.get('tab');
  const activeTab: PlanosTab =
    rawTab === 'tarefas' || rawTab === 'booking' || rawTab === 'resumos' ? rawTab : 'dia';

  const setTab = (next: PlanosTab) => {
    setSearchParams(next === 'dia' ? {} : { tab: next }, { replace: true });
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden bg-[var(--bg-surface)]">
      <div className="px-6 lg:px-8 pt-5 pb-3 border-b border-[var(--border-hairline)] shrink-0">
        <div className="max-w-[1120px] mx-auto flex flex-wrap items-center justify-between gap-4">
          <div className="vito-seg-tabs" role="tablist" aria-label="Planos">
            {(
              [
                { id: 'dia', label: 'Dia' },
                { id: 'tarefas', label: 'Tarefas' },
                { id: 'booking', label: 'Booking' },
                { id: 'resumos', label: 'Resumos' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                onClick={() => setTab(tab.id)}
                className={activeTab === tab.id ? 'on' : ''}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <span className="text-xs font-medium text-[var(--text-muted)]">
            Agenda, tarefas, agendamentos e resumos
          </span>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-hidden">
        {activeTab === 'dia' && (
          <CalendarView onNavigateToSummaries={() => setTab('resumos')} />
        )}
        {activeTab === 'tarefas' && <TasksView />}
        {activeTab === 'booking' && <MeetingsView />}
        {activeTab === 'resumos' && (
          <ExecutiveSummariesView
            onBack={() => setTab('dia')}
            onOpenChatWithPrompt={(p) => {
              queueChatPrompt(p);
              navigate('/conversa');
            }}
          />
        )}
      </div>
    </div>
  );
};

const RoutinesRoute: React.FC = () => {
  const navigate = useNavigate();
  const queueChatPrompt = useUIStore((s) => s.queueChatPrompt);

  return (
    <RoutinesView
      onOpenChatWithPrompt={(prompt, botId) => {
        queueChatPrompt(prompt, botId);
        navigate('/conversa');
      }}
    />
  );
};

export const AppRouter: React.FC = () => {
  const { user, loading } = useAuth();

  if (loading) {
    return <RouteFallback />;
  }

  return (
    <BrowserRouter basename="/app">
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route
            path="/login"
            element={user ? <Navigate to="/conversa" replace /> : <AuthView />}
          />
          <Route
            element={user ? <DesktopLayout /> : <Navigate to="/login" replace />}
          >
            <Route path="/conversa" element={<ChatRoute />} />
            <Route path="/planos" element={<PlansShellPage />} />
            <Route path="/colaboracoes" element={<CollaborationsView />} />
            <Route path="/rotinas" element={<RoutinesRoute />} />
            <Route path="/financas" element={<FinanceView />} />
            <Route path="/integracoes" element={<IntegrationsPage />} />
            <Route path="/voce" element={<SettingsView />} />
            <Route path="/notificacoes" element={<NotificationsInboxView />} />
            <Route path="/" element={<Navigate to="/conversa" replace />} />
            <Route path="*" element={<Navigate to="/conversa" replace />} />
          </Route>
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
};
