import { useState } from 'react';
import { Calendar, CheckCircle2, FileText } from 'lucide-react';

type DayKey = 'hoje' | 'dia3' | 'dia7';

const DAYS: {
  key: DayKey;
  label: string;
  headline: string;
  description: string;
  items: { icon: 'calendar' | 'task' | 'note'; title: string; meta: string }[];
}[] = [
  {
    key: 'hoje',
    label: 'Hoje',
    headline: 'Comece com a agenda e tarefas que já existem',
    description:
      'Conecte sua agenda e anote pendências em português natural. O Vito organiza blocos de foco sem exigir formulários longos.',
    items: [
      { icon: 'calendar', title: 'Sync semanal de produto', meta: '10:00 — Google Agenda' },
      { icon: 'task', title: 'Revisar notas da última reunião', meta: 'Prioridade alta' },
      { icon: 'note', title: 'Resumo matinal gerado localmente', meta: '08:00' },
    ],
  },
  {
    key: 'dia3',
    label: 'Dia 3',
    headline: 'Contexto conectado entre conversas e planos',
    description:
      'Após alguns dias, o Vito lembra das suas preferências de horário, projetos ativos e compromissos recorrentes.',
    items: [
      { icon: 'task', title: 'Sugestão de reagendar tarefa adiada', meta: 'Baseado na semana' },
      { icon: 'note', title: 'Decisões de terça vinculadas ao projeto', meta: 'Memória local' },
      { icon: 'calendar', title: 'Bloco livre reservado para revisão', meta: '14:30 — 16:00' },
    ],
  },
  {
    key: 'dia7',
    label: 'Dia 7',
    headline: 'Um resumo semanal claro, sem ruído',
    description:
      'No fim da semana você enxerga o que avançou, o que ficou pendente e o que merece atenção nos próximos sete dias.',
    items: [
      { icon: 'note', title: '12 tarefas concluídas e 3 movidas', meta: 'Fechamento semanal' },
      { icon: 'task', title: 'Checklist da próxima segunda pronto', meta: 'Editável' },
      { icon: 'calendar', title: 'Conflitos de agenda sinalizados antes', meta: 'Sem surpresas' },
    ],
  },
];

function ItemIcon({ type }: { type: 'calendar' | 'task' | 'note' }) {
  if (type === 'calendar') return <Calendar className="h-4 w-4 text-ink-secondary shrink-0" />;
  if (type === 'task') return <CheckCircle2 className="h-4 w-4 text-ink-secondary shrink-0" />;
  return <FileText className="h-4 w-4 text-ink-secondary shrink-0" />;
}

export default function DayJourneyIsland() {
  const [selected, setSelected] = useState<DayKey>('hoje');
  const current = DAYS.find((d) => d.key === selected) ?? DAYS[0];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Jornada de uso">
        {DAYS.map((day) => {
          const active = day.key === selected;
          return (
            <button
              key={day.key}
              role="tab"
              type="button"
              aria-selected={active}
              onClick={() => setSelected(day.key)}
              className={`rounded-full px-4 py-2 text-sm font-medium transition-colors duration-150 ${
                active
                  ? 'bg-accent text-on-accent'
                  : 'border border-hairline bg-surface text-ink-secondary hover:bg-surface-hover hover:text-ink'
              }`}
            >
              {day.label}
            </button>
          );
        })}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 rounded-card border border-hairline bg-surface p-6 sm:p-8 shadow-soft">
        <div className="lg:col-span-5 flex flex-col justify-center space-y-3">
          <p className="font-mono text-xs uppercase tracking-wider text-ink-muted">{current.label}</p>
          <h3 className="text-2xl font-semibold tracking-tight text-ink">{current.headline}</h3>
          <p className="text-sm leading-relaxed text-ink-secondary">{current.description}</p>
        </div>
        <div className="lg:col-span-7 space-y-3">
          {current.items.map((item) => (
            <div
              key={item.title}
              className="flex items-center justify-between gap-3 rounded-lg border border-hairline bg-surface-alt/70 px-4 py-3.5"
            >
              <div className="flex items-center gap-3 min-w-0">
                <ItemIcon type={item.icon} />
                <span className="text-sm font-medium text-ink truncate">{item.title}</span>
              </div>
              <span className="font-mono text-[11px] text-ink-muted shrink-0">{item.meta}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
