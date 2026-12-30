import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const MOBILE_SRC = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(__dirname, '../../..');

function readMobile(rel: string): string {
  return fs.readFileSync(path.join(MOBILE_SRC, rel), 'utf8');
}

function readDesktop(rel: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, 'desktop/src', rel), 'utf8');
}

describe('Plano 13 — 4 Abas (Vito · Planos · Finanças · Rotinas), Redesign Rotinas & Mascote Global', () => {
  test('ROT-01: FloatingTabBar tem exatamente 4 abas na cápsula + Chat Vito e ícone proporcional ao protótipo', () => {
    const dock = readMobile('components/common/FloatingTabBar.tsx');
    assert.equal(dock.includes("id: 'chat', label: 'Vito'"), true);
    assert.equal(dock.includes("id: 'calendar', label: 'Planos'"), true);
    assert.equal(dock.includes("id: 'finance', label: 'Finanças'"), true);
    assert.equal(dock.includes("id: 'triggers', label: 'Rotinas'"), true);
    assert.equal(dock.includes("id: 'profile', label: 'Você'"), true);
    assert.equal(dock.includes("accessibilityLabel: 'Aba Rotinas'"), true);
    assert.equal(dock.includes("id: 'tasks'"), false, 'Dock não deve mais ter aba separada tasks');
    assert.equal(dock.includes("label: 'Bots'"), false, 'Dock não deve usar rótulo Bots');
    assert.equal(dock.includes('width={size} height={size}'), true);
    assert.equal(dock.includes('strokeWidth={2}'), true);
  });

  test('ROT-02: Planos unifica Dia · Tarefas · Booking, bloco Tarefas de hoje e compatibilidade tabNavigationBus("tasks")', () => {
    const mainTabs = readMobile('navigation/MainTabs.tsx');
    const header = readMobile('components/common/Header.tsx');
    const agendaTab = readMobile('navigation/AgendaTabScreen.tsx');
    const agendaView = readMobile('features/calendar/components/AgendaView.tsx');

    assert.equal(header.includes("calendar: { title: 'Planos'"), true);
    assert.equal(agendaTab.includes("Dia") && agendaTab.includes("Tarefas") && agendaTab.includes("Booking"), true);
    assert.equal(agendaView.includes('Tarefas de hoje'), true);
    assert.equal(agendaView.includes('Ver todas'), true);
    assert.equal(mainTabs.includes("tab === 'tasks'"), true, 'MainTabs deve interceptar legacy tasks e abrir Planos › Tarefas');
  });

  test('ROT-03: Tarefas e pendências oferecem ação "Resolver com Vito"', () => {
    const detailSheet = readMobile('features/tasks/components/TaskDetailSheet.tsx');
    assert.equal(detailSheet.includes('Resolver com Vito'), true);
    assert.equal(detailSheet.includes('chatPromptBus'), true);
  });

  test('ROT-04: Zero mini-mascotes em Rotinas e Notificações; RoutineIconBadge utilizado no lugar', () => {
    const badgePath = path.join(MOBILE_SRC, 'features/routines/components/RoutineIconBadge.tsx');
    assert.equal(fs.existsSync(badgePath), true, 'RoutineIconBadge.tsx deve existir');
    assert.equal(
      fs.existsSync(path.join(MOBILE_SRC, 'features/routines/components/BotMascotAvatar.tsx')),
      false,
      'BotMascotAvatar.tsx deve ser removido'
    );

    for (const rel of [
      'features/routines/components/AgentRoutineCard.tsx',
      'features/routines/components/RoutineDetailView.tsx',
      'features/routines/components/RoutinesCatalogTab.tsx',
      'features/routines/components/RoutinesMyTab.tsx',
      'features/routines/components/TemplateSheet.tsx',
      'features/notifications/components/NotificationItemCard.tsx',
    ]) {
      const src = readMobile(rel);
      assert.equal(src.includes('BotMascotAvatar'), false, `${rel} não deve usar BotMascotAvatar`);
      assert.equal(src.includes('MascotVectorRig'), false, `${rel} não deve usar MascotVectorRig`);
    }

    assert.equal(readMobile('features/routines/components/AgentRoutineCard.tsx').includes('RoutineIconBadge'), true);
    assert.equal(readMobile('features/routines/components/RoutineDetailView.tsx').includes('RoutineIconBadge'), true);
    assert.equal(readMobile('features/routines/components/RoutinesCatalogTab.tsx').includes('RoutineIconBadge'), true);

    // Opção A: detalhe unificado sem chat interno redundante + abertura contextual no chat principal
    assert.equal(readMobile('features/routines/components/RoutineDetailView.tsx').includes('BotChatTab'), false);
    assert.equal(readMobile('features/routines/components/BotDetailsTab.tsx').includes('Conversar sobre rotina'), true);
    assert.equal(readMobile('features/chat/services/chatApi.ts').includes('bot_id: opts.bot_id'), true);
    assert.equal(readDesktop('components/bots/BotDetailView.tsx').includes('BotDetailChatTab'), false);
    assert.equal(readDesktop('components/bots/BotDetailDetailsTab.tsx').includes('Conversar sobre rotina'), true);
  });

  test('ROT-05 & ROT-06: Mascot centralizado em components/mascot/, MascotSkinContext (@vito:mascot_skin_v1) e Chat + Perfil', () => {
    assert.equal(fs.existsSync(path.join(MOBILE_SRC, 'components/mascot/MascotVectorRig.tsx')), true);
    assert.equal(fs.existsSync(path.join(MOBILE_SRC, 'components/mascot/MascotStudioModal.tsx')), true);
    assert.equal(fs.existsSync(path.join(MOBILE_SRC, 'context/MascotSkinContext.tsx')), true);
    assert.equal(fs.existsSync(path.join(MOBILE_SRC, 'features/routines/mascot/MascotVectorRig.tsx')), false);

    const skinCtx = readMobile('context/MascotSkinContext.tsx');
    assert.equal(skinCtx.includes('@vito:mascot_skin_v1'), true);

    const welcome = readMobile('features/chat/components/ChatEmptyWelcome.tsx');
    assert.equal(welcome.includes('Personalizar meu Vito'), true);
    assert.equal(welcome.includes('useMascotSkin'), true);

    const chatScreen = readMobile('features/chat/screens/ChatScreen.tsx');
    assert.equal(chatScreen.includes('ChatMascotAndActionsOverlays'), true);

    const chatOverlays = readMobile('features/chat/components/ChatMascotAndActionsOverlays.tsx');
    assert.equal(chatOverlays.includes('MascotStudioModal'), true);

    const profile = readMobile('features/profile/screens/ProfileScreen.tsx');
    assert.equal(profile.includes('Aparência do Vito'), true);
    assert.equal(profile.includes('MascotStudioModal'), true);
  });

  test('ROT-07 & ROT-08: Ações do Vito (Rotinas + pílula/sheet Chat), filtros do Catálogo e copy sem Bots/Radares', () => {
    const myTab = readMobile('features/routines/components/RoutinesMyTab.tsx');
    assert.equal(myTab.includes('VitoActionsQueueCard'), false);
    assert.equal(myTab.includes('VitoSwipeRow'), true);

    const catalog = readMobile('features/routines/components/RoutinesCatalogTab.tsx');
    for (const chip of ['Todos', 'Interesses', 'Finanças', 'Comunicação', 'Rotina & Projetos']) {
      assert.equal(catalog.includes(chip), true, `Catálogo deve incluir filtro ${chip}`);
    }

    const chatWelcome = readMobile('features/chat/components/ChatEmptyWelcome.tsx');
    assert.equal(chatWelcome.includes('aguardando você'), true);

    const chatOverlays = readMobile('features/chat/components/ChatMascotAndActionsOverlays.tsx');
    assert.equal(chatOverlays.includes('VitoActionsSheet'), true);

    const vitoActionsSheet = readMobile('features/routines/components/VitoActionsSheet.tsx');
    assert.equal(vitoActionsSheet.includes('Ações do Vito'), true);

    const botsScreen = readMobile('features/routines/screens/RoutinesScreen.tsx');
    assert.equal(botsScreen.includes('Minhas rotinas'), true);
    assert.equal(botsScreen.includes('Meus bots'), false);

    const header = readMobile('components/common/Header.tsx');
    assert.equal(header.includes("triggers: { title: 'Rotinas'"), true);
    assert.equal(header.includes('O que o Vito acompanha e faz por você'), true);

    const helpers = readMobile('features/routines/utils/routineHelpers.ts');
    assert.equal(helpers.includes('O que o Vito acompanha e faz por você'), true);
  });

  test('ROT-09: Paridade Desktop — 4 áreas (Vito · Planos · Finanças · Rotinas), Planos›Tarefas e zero mini-mascotes', () => {
    const sidebar = readDesktop('components/layout/Sidebar.tsx');
    assert.equal(sidebar.includes("label: 'Planos'"), true);
    assert.equal(sidebar.includes("label: 'Rotinas'"), true);
    assert.equal(sidebar.includes("label: 'Bots'"), false);
    assert.equal(sidebar.includes("id: 'tasks'"), false);
    assert.equal(sidebar.includes('Sparkles'), true);
  });

  test('PLANOS-BG: Sub-views de Planos preservam transparência para não cortar o AmbientGlassWash do topo', () => {
    const agendaView = readMobile('features/calendar/components/AgendaView.tsx');
    assert.equal(
      agendaView.includes('backgroundColor: colors.surface'),
      false,
      'AgendaView não deve aplicar backgroundColor: colors.surface opaco no ScrollView'
    );
    assert.equal(
      agendaView.includes("backgroundColor: 'transparent'"),
      true,
      "AgendaView deve usar backgroundColor: 'transparent' no ScrollView"
    );

    const tasksScreen = readMobile('features/tasks/screens/TasksScreen.tsx');
    assert.equal(
      tasksScreen.includes('[styles.container, { backgroundColor: colors.bg }]'),
      false,
      'TasksScreen não deve cobrir o AmbientGlassWash com colors.bg no container raiz'
    );
    assert.equal(
      tasksScreen.includes("[styles.container, { backgroundColor: 'transparent' }]"),
      true,
      "TasksScreen deve usar backgroundColor: 'transparent' no container raiz"
    );

    const bookingScreen = readMobile('features/calendar/screens/BookingScreen.tsx');
    assert.equal(
      bookingScreen.includes("[styles.container, { backgroundColor: showBackHeader ? colors.bg : 'transparent' }]"),
      true,
      "BookingScreen deve usar backgroundColor: showBackHeader ? colors.bg : 'transparent' no container raiz"
    );
  });
});
