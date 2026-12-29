import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  extractMeetingInfo,
  formatFullDateSubtitle,
  groupTodayItems,
} from '../features/plans/plansHelpers';
import type { PlansItem } from '../services/plansApi';

const MOBILE_SRC = path.resolve(__dirname, '..');

function read(rel: string): string {
  return fs.readFileSync(path.join(MOBILE_SRC, rel), 'utf8');
}

describe('Planos — Paridade visual, separação de grupos e Colaborações no topo', () => {
  it('extractMeetingInfo limpa URLs brutas de Meet/Zoom/Teams mantendo link clicável', () => {
    const meet = extractMeetingInfo('https://meet.google.com/kov-ebku-fdx');
    assert.equal(meet.displaySubtitle, 'Google Meet');
    assert.equal(meet.meetingUrl, 'https://meet.google.com/kov-ebku-fdx');

    const zoom = extractMeetingInfo('Sala 2 · https://us02web.zoom.us/j/123456');
    assert.equal(zoom.displaySubtitle, 'Sala 2 · Zoom');
    assert.equal(zoom.meetingUrl, 'https://us02web.zoom.us/j/123456');

    const plain = extractMeetingInfo('Escritório Paulista');
    assert.equal(plain.displaySubtitle, 'Escritório Paulista');
    assert.equal(plain.meetingUrl, undefined);
  });

  it('groupTodayItems separa feriados, eventos, tarefas e lembretes sem misturar tipos', () => {
    const sample: PlansItem[] = [
      { id: 'h1', kind: 'holiday', title: 'Ano Novo' },
      { id: 'e1', kind: 'event', title: 'Reunião' },
      { id: 't1', kind: 'task', title: 'Criar app', is_overdue: true },
      { id: 'r1', kind: 'reminder', title: 'Beber água' },
      { id: 'e2', kind: 'event', title: 'Call', subtitle: 'https://meet.google.com/abc-defg-hij' },
    ];
    const g = groupTodayItems(sample);
    assert.equal(g.holidays.length, 1);
    assert.equal(g.events.length, 2);
    assert.equal(g.tasks.length, 1);
    assert.equal(g.reminders.length, 1);
  });

  it('formatFullDateSubtitle capitaliza dia da semana em PT-BR como no protótipo', () => {
    const d = new Date('2026-12-27T12:00:00');
    const formatted = formatFullDateSubtitle(d);
    assert.equal(/^[A-ZÀ-Ý]/.test(formatted), true);
    assert.equal(formatted.includes('27'), true);
    assert.equal(formatted.toLowerCase().includes('dezembro'), true);
  });

  it('Colaborações movido do topo do Chat para o topo de Planos e conectado ao modal real', () => {
    const mainTabViews = read('navigation/MainTabViews.tsx');
    assert.equal(mainTabViews.includes('onPressCollaborations='), false);

    const plans = read('features/plans/PlansTabView.tsx');
    assert.equal(plans.includes('icon="groups"'), true);
    assert.equal(plans.includes('title="Planos"'), true);
    assert.equal(plans.includes("nav.navigate('Collaborations')"), false);
    assert.equal(plans.includes('<CollaborationsModal'), true);
    assert.equal(plans.includes('fabLabel="Novo item"'), true);
    assert.equal(plans.includes('TodayFilterBar'), true);
    assert.equal(plans.includes('TodayGroupHeader'), true);

    const shared = read('features/plans/SharedPlansSection.tsx');
    assert.equal(shared.includes('Planos compartilhados'), true);
    assert.equal(shared.includes('Ver colaborações'), true);
    assert.equal(shared.includes('onOpenCollaborations(sp.id)'), true);
    assert.equal(shared.includes("s.kind !== 'custom_artifact'"), true);

    const plansHook = read('features/plans/usePlansTab.ts');
    assert.equal(plansHook.includes("s.kind !== 'custom_artifact'"), true);
  });

  it('AgendaWeekStrip e PlansSectionCards seguem tipografia Inter, flat SwipeRow e estado sleeping', () => {
    const stripStyles = read('features/calendar/components/AgendaWeekStrip.styles.ts');
    assert.equal(stripStyles.includes('montserrat'), false);
    assert.equal(stripStyles.includes('Inter_'), true);

    const cards = read('features/plans/PlansSectionCards.tsx');
    assert.equal(cards.includes('VitoSwipeRow'), true);
    assert.equal(cards.includes('flat'), true);
    assert.equal(cards.includes('Tudo feito por hoje.'), true);
    assert.equal(cards.includes('state="sleeping"'), true);
  });
});
