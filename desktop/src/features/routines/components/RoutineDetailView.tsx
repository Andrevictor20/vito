import React, { useState } from 'react';
import { ArrowLeft, Send } from 'lucide-react';
import { ActionPolicy, AdjustRoutineResult, Bot, BotMemory, SkillPackage } from '../types/routine';
import { Switch } from '../../../components/ui/Switch';
import { BotDetailDetailsTab } from './RoutineDetailDetailsTab';
import { AddActionSheet, AddSkillSheet, ModelPickerSheet } from './RoutineActionSheets';
import { RoutineIconBadge } from './RoutineIconBadge';

interface BotDetailViewProps {
  bot: Bot;
  memories: BotMemory[];
  allSkills: SkillPackage[];
  busy?: boolean;
  onBack?: () => void;
  onToggle: (id: string, active: boolean) => Promise<void>;
  onRunNow: (id: string) => Promise<unknown>;
  onAddAction: (id: string, actionKey: string, policy?: ActionPolicy) => Promise<void>;
  onUpdateActionPolicy: (
    id: string,
    actionKey: string,
    policy: ActionPolicy,
    alwaysAsk?: boolean
  ) => Promise<void>;
  onAddSkill: (id: string, skillKey: string) => Promise<void>;
  onRemoveSkill: (id: string, skillKey: string, skillName?: string) => Promise<void>;
  onUpgradeSkill: (id: string, skillKey: string) => Promise<void>;
  onToggleQuiet: (id: string, quiet: boolean) => Promise<void>;
  onUpdateModel: (id: string, modelPref: string) => Promise<void>;
  onAddMemory: (id: string, content: string) => Promise<unknown>;
  onDeleteMemory: (id: string, memId: string) => Promise<void>;
  onDeleteBot: (id: string) => Promise<void>;
  onAdjustRoutine?: (id: string, message: string) => Promise<AdjustRoutineResult>;
  onOpenMainChat?: (prompt?: string, botId?: string) => void;
}

export const BotDetailView: React.FC<BotDetailViewProps> = ({
  bot,
  memories,
  allSkills,
  busy = false,
  onBack,
  onToggle,
  onRunNow,
  onAddAction,
  onUpdateActionPolicy,
  onAddSkill,
  onRemoveSkill,
  onUpgradeSkill,
  onToggleQuiet,
  onUpdateModel,
  onAddMemory,
  onDeleteMemory,
  onDeleteBot,
  onAdjustRoutine,
  onOpenMainChat,
}) => {
  const [showAddAction, setShowAddAction] = useState(false);
  const [showAddSkill, setShowAddSkill] = useState(false);
  const [showModelPicker, setShowModelPicker] = useState(false);
  const [adjustText, setAdjustText] = useState('');
  const [adjusting, setAdjusting] = useState(false);
  const [adjustFeedback, setAdjustFeedback] = useState<string | null>(null);

  const handleAdjustSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const msg = adjustText.trim();
    if (!msg) return;
    if (!onAdjustRoutine) {
      onOpenMainChat?.(`Ajuste na rotina "${bot.title}": ${msg}`, bot.id);
      setAdjustText('');
      return;
    }
    setAdjusting(true);
    setAdjustFeedback(null);
    try {
      const res = await onAdjustRoutine(bot.id, msg);
      setAdjustText('');
      setAdjustFeedback(res.message || 'Ajuste aplicado.');
    } catch (err) {
      setAdjustFeedback(err instanceof Error ? err.message : 'Não foi possível aplicar o ajuste.');
    } finally {
      setAdjusting(false);
    }
  };

  const isActive = bot.status !== 'paused';

  return (
    <div className="flex flex-col h-full bg-[var(--bg)] rounded-3xl border border-[var(--line)] overflow-hidden">
      {/* Cabeçalho do detalhe #s-rdd */}
      <div className="px-4 py-3 border-b border-[var(--line)] flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="lg:hidden p-1.5 rounded-xl border border-[var(--line)] text-[var(--ink)] hover:bg-[var(--surf)]"
              aria-label="Voltar"
            >
              <ArrowLeft size={16} />
            </button>
          )}
          <RoutineIconBadge icon={bot.icon} color={bot.color} category={bot.category} size="sm" />
          <div className="min-w-0">
            <h2 className="text-base font-extrabold text-[var(--ink)] truncate">{bot.title}</h2>
            <p className="text-xs text-[var(--muted)] truncate">
              {bot.category || 'Geral'} · {isActive ? 'Ativa' : 'Pausada'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <Switch
            checked={isActive}
            onChange={(checked) => onToggle(bot.id, checked)}
            aria-label={`Ativar ou pausar ${bot.title}`}
          />
        </div>
      </div>

      {/* Corpo unificado de Detalhes da Rotina (sem chat interno redundante) */}
      <div className="flex-1 min-h-0">
        <BotDetailDetailsTab
          bot={bot}
          memories={memories}
          running={busy}
          onRunNow={async () => {
            await onRunNow(bot.id);
          }}
          onTalkWithVito={
            onOpenMainChat
              ? () =>
                  onOpenMainChat(
                    `Quero conversar sobre a rotina "${bot.title}".`,
                    bot.id
                  )
              : undefined
          }
          onUpdateActionPolicy={(actionKey, policy, alwaysAsk) =>
            onUpdateActionPolicy(bot.id, actionKey, policy, alwaysAsk)
          }
          onOpenAddAction={() => setShowAddAction(true)}
          onOpenAddSkill={() => setShowAddSkill(true)}
          onRemoveSkill={(skillKey, skillName) => onRemoveSkill(bot.id, skillKey, skillName)}
          onUpgradeSkill={(skillKey) => onUpgradeSkill(bot.id, skillKey)}
          onToggleQuiet={(quiet) => onToggleQuiet(bot.id, quiet)}
          onOpenModelPicker={() => setShowModelPicker(true)}
          onAddMemory={async (content) => {
            await onAddMemory(bot.id, content);
          }}
          onDeleteMemory={(memId) => onDeleteMemory(bot.id, memId)}
          onDeleteBot={() => onDeleteBot(bot.id)}
        />
      </div>

      {/* Barra fixa de ajuste conversacional */}
      <form
        onSubmit={handleAdjustSubmit}
        className="px-4 py-3 border-t border-[var(--line)] bg-[var(--surf)] shrink-0 space-y-1.5"
      >
        {adjustFeedback && (
          <div className="text-[11px] font-semibold text-[var(--acc)] px-1">{adjustFeedback}</div>
        )}
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={adjustText}
            onChange={(e) => setAdjustText(e.target.value)}
            placeholder="Pedir ajuste nesta rotina..."
            aria-label="Pedir ajuste nesta rotina"
            className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-[var(--line)] bg-[var(--bg)] text-xs text-[var(--ink)] placeholder:text-[var(--muted)] focus:outline-none focus:border-[var(--ink)]"
          />
          <button
            type="submit"
            disabled={adjusting || !adjustText.trim()}
            className="inline-flex items-center justify-center p-2 rounded-xl bg-[var(--ink)] text-[var(--bg)] disabled:opacity-40"
            aria-label="Enviar ajuste"
          >
            <Send size={14} />
          </button>
        </div>
      </form>

      {showAddAction && (
        <AddActionSheet
          existingActionKeys={(bot.actions || []).map((a) => a.action_key)}
          onClose={() => setShowAddAction(false)}
          onAdd={(actionKey, policy) => onAddAction(bot.id, actionKey, policy)}
        />
      )}

      {showAddSkill && (
        <AddSkillSheet
          skills={allSkills}
          existingSkillKeys={(bot.skills || []).map((s) => s.skill_key)}
          onClose={() => setShowAddSkill(false)}
          onAdd={(skillKey) => onAddSkill(bot.id, skillKey)}
        />
      )}

      {showModelPicker && (
        <ModelPickerSheet
          currentModelPref={bot.model_pref}
          onClose={() => setShowModelPicker(false)}
          onSave={(modelPref) => onUpdateModel(bot.id, modelPref)}
        />
      )}
    </div>
  );
};
