import { DEFAULT_APPS_CATALOG } from '../data/routinesCatalogFallback';
import type {
  Bot,
  BotActionSpec,
  BotActivityItem,
  BotAppInfo,
  BotPendingApproval,
  BotRunReport,
  BotSkillRef,
  BotTemplate,
  RoutineArchetype,
  RoutineScheduleMode,
  SkillPackage,
} from '../types/routines';

function asRecord(val: unknown): Record<string, unknown> {
  return val && typeof val === 'object' ? (val as Record<string, unknown>) : {};
}

function asString(val: unknown, fallback = ''): string {
  return typeof val === 'string' ? val : fallback;
}

function asStringArray(val: unknown): string[] {
  if (!Array.isArray(val)) return [];
  return val.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
}

/**
 * Extrai a chave do app tanto de strings ('vito') quanto de objetos DTO ({ app_key: 'vito' }).
 */
export function extractAppKey(entry: unknown): string {
  if (typeof entry === 'string') {
    return entry.trim();
  }
  if (entry && typeof entry === 'object') {
    const rec = entry as Record<string, unknown>;
    if (typeof rec.app_key === 'string') {
      return rec.app_key.trim();
    }
  }
  return '';
}

export function formatBotTriggerLabel(frequency?: string, scheduledTime?: string): string {
  const timeSuffix = scheduledTime ? ` às ${scheduledTime}` : '';
  switch ((frequency || '').trim()) {
    case 'daily_morning':
      return scheduledTime ? `Todo dia às ${scheduledTime}` : 'Todo dia de manhã';
    case 'daily_evening':
      return scheduledTime ? `Todo dia às ${scheduledTime}` : 'Todo dia à noite';
    case 'hourly':
      return 'A cada hora';
    case 'immediate':
      return 'Monitoramento contínuo';
    default:
      return timeSuffix ? `Agendado${timeSuffix}` : 'Sob demanda';
  }
}

function normalizePending(raw: unknown): BotPendingApproval {
  const r = asRecord(raw);
  const title = asString(r.title) || asString(r.label) || 'Aguardando aprovação';
  return {
    confirmation_id: asString(r.confirmation_id),
    action_key: asString(r.action_key),
    app_key: asString(r.app_key) || undefined,
    title,
    label: asString(r.label) || undefined,
    summary: asString(r.summary),
    always_ask: Boolean(r.always_ask),
    created_at: asString(r.created_at),
  };
}

function normalizeSkillRef(raw: unknown): BotSkillRef {
  const r = asRecord(raw);
  const latestVersion = typeof r.latest_version === 'number' ? r.latest_version : undefined;
  const hasUpgrade = Boolean(r.has_upgrade) && typeof latestVersion === 'number';
  const upgradeActions = asStringArray(r.upgrade_new_actions);
  const existingUpgrade = r.upgrade_available && typeof r.upgrade_available === 'object'
    ? (r.upgrade_available as BotSkillRef['upgrade_available'])
    : null;

  return {
    skill_key: asString(r.skill_key),
    version: typeof r.version === 'number' ? r.version : 1,
    name: asString(r.name) || asString(r.skill_key),
    icon: asString(r.icon) || undefined,
    description: asString(r.description) || undefined,
    when: asString(r.when) || undefined,
    steps: asStringArray(r.steps),
    actions: asStringArray(r.actions),
    upgrade_available:
      existingUpgrade ??
      (hasUpgrade
        ? {
            new_version: latestVersion!,
            new_actions: upgradeActions,
            label: `Atualizar para v${latestVersion}`,
          }
        : null),
  };
}

function normalizeActionSpec(raw: unknown): BotActionSpec {
  const r = asRecord(raw);
  const policyRaw = asString(r.policy, 'ask');
  const policy = policyRaw === 'auto' || policyRaw === 'ask' || policyRaw === 'off' ? policyRaw : 'ask';
  return {
    app_key: asString(r.app_key, 'vito'),
    action_key: asString(r.action_key),
    label: asString(r.label) || asString(r.action_key),
    description: asString(r.description) || undefined,
    is_write: Boolean(r.is_write),
    always_ask: Boolean(r.always_ask),
    policy,
    app_connected: typeof r.app_connected === 'boolean' ? r.app_connected : true,
    app_name: asString(r.app_name) || undefined,
  };
}

function normalizeRunReport(raw: unknown, fallbackBotId: string): BotRunReport {
  const r = asRecord(raw);
  const report = r.report && typeof r.report === 'object' ? asRecord(r.report) : null;
  const statusRaw = asString(r.status) || asString(report?.status) || 'ok';
  const status =
    statusRaw === 'ok' ||
    statusRaw === 'ok_silent' ||
    statusRaw === 'pending' ||
    statusRaw === 'error' ||
    statusRaw === 'partial'
      ? statusRaw
      : 'ok';

  const structured =
    (report?.structured as BotRunReport['structured']) ??
    (r.structured && typeof r.structured === 'object'
      ? (r.structured as BotRunReport['structured'])
      : undefined);

  return {
    id: asString(r.id) || `${fallbackBotId}-${asString(r.triggered_at) || Date.now()}`,
    bot_id: asString(r.bot_id, fallbackBotId),
    status,
    ran_at: asString(r.ran_at) || asString(r.triggered_at),
    summary: asString(r.summary) || asString(report?.summary) || asString(r.message),
    verified: asStringArray(report?.verified ?? r.verified),
    actions_done: asStringArray(report?.did ?? r.actions_done),
    pending: asStringArray(report?.waiting ?? r.pending),
    cant: asStringArray(report?.cant ?? r.cant),
    structured,
  };
}

export function normalizeBot(raw: unknown): Bot {
  const r = asRecord(raw);
  const id = asString(r.id);
  const actions = Array.isArray(r.actions) ? r.actions.map(normalizeActionSpec) : [];
  const skills = Array.isArray(r.skills) ? r.skills.map(normalizeSkillRef) : [];
  const pending = Array.isArray(r.pending) ? r.pending.map(normalizePending) : [];

  const rawApps = Array.isArray(r.apps) ? r.apps : [];
  const appSet = new Set<string>();
  for (const item of rawApps) {
    const key = extractAppKey(item);
    if (key) appSet.add(key);
  }
  if (appSet.size === 0) {
    for (const act of actions) {
      if (act.app_key) appSet.add(act.app_key);
    }
  }

  const lastObj = r.last && typeof r.last === 'object' ? asRecord(r.last) : null;
  const runsSource = Array.isArray(r.runs) ? r.runs : Array.isArray(r.logs) ? r.logs : undefined;
  const statusRaw = asString(r.status, 'active');
  const status = statusRaw === 'active' || statusRaw === 'paused' || statusRaw === 'error' ? statusRaw : 'active';

  const rawTitle = asString(r.title, 'Bot');
  const rawCategory = asString(r.category, 'Geral');
  const lowerTitle = rawTitle.toLowerCase();
  const normalizedCategory =
    /(hidrata|água|agua|copos|saúde|saude|treino|sono|remedio|remédio)/.test(lowerTitle) &&
    /finan/i.test(rawCategory)
      ? 'Saúde'
      : /(hidrata|água|agua|copos)/.test(lowerTitle) && (!rawCategory || rawCategory === 'Geral')
        ? 'Saúde'
        : rawCategory;

  return {
    ...(r as unknown as Bot),
    id,
    title: rawTitle,
    category: normalizedCategory,
    goal: asString(r.goal),
    status,
    quiet: typeof r.quiet === 'boolean' ? r.quiet : Boolean(r.quiet_only_on_change),
    trigger_label:
      asString(r.trigger_label) || formatBotTriggerLabel(asString(r.frequency), asString(r.scheduled_time)),
    rules: asStringArray(r.rules),
    skills,
    actions,
    pending,
    apps: Array.from(appSet),
    last_line: asString(r.last_line) || asString(lastObj?.summary) || undefined,
    last_run_at:
      asString(r.last_checked_at) || asString(r.last_run_at) || asString(lastObj?.at) || undefined,
    last_structured:
      (lastObj?.structured && typeof lastObj.structured === 'object'
        ? (lastObj.structured as Bot['last_structured'])
        : undefined) ??
      (r.last_structured && typeof r.last_structured === 'object'
        ? (r.last_structured as Bot['last_structured'])
        : undefined),
    runs: runsSource ? runsSource.map((item) => normalizeRunReport(item, id)) : undefined,
    memories: Array.isArray(r.memories) ? r.memories : undefined,
    archetype:
      r.archetype === 'habit' || r.archetype === 'monitor' || r.archetype === 'agent_routine'
        ? (r.archetype as RoutineArchetype)
        : undefined,
    schedule_mode:
      r.schedule_mode === 'interval' ||
      r.schedule_mode === 'cron' ||
      r.schedule_mode === 'event' ||
      r.schedule_mode === 'manual'
        ? (r.schedule_mode as RoutineScheduleMode)
        : undefined,
    event_source: asString(r.event_source) || undefined,
    bound_toolkits: asStringArray(r.bound_toolkits),
    action_policies:
      r.action_policies && typeof r.action_policies === 'object'
        ? (r.action_policies as Bot['action_policies'])
        : undefined,
    last_outcome: asString(r.last_outcome) || undefined,
    last_error: asString(r.last_error) || undefined,
    habit_done_today: typeof r.habit_done_today === 'number' ? r.habit_done_today : undefined,
    habit_target_today: typeof r.habit_target_today === 'number' ? r.habit_target_today : undefined,
    habit_unit: asString(r.habit_unit) || undefined,
    streak_count: typeof r.streak_count === 'number' ? r.streak_count : undefined,
    active_hours_start: asString(r.active_hours_start) || undefined,
    active_hours_end: asString(r.active_hours_end) || undefined,
    active_days: asString(r.active_days) || undefined,
    calendar_conflict_policy:
      r.calendar_conflict_policy === 'defer_until_free' ||
      r.calendar_conflict_policy === 'skip_if_busy' ||
      r.calendar_conflict_policy === 'deliver_normally'
        ? r.calendar_conflict_policy
        : undefined,
    next_run_at: asString(r.next_run_at) || undefined,
  };
}

export function normalizeBotApps(rawApps: unknown): BotAppInfo[] {
  if (!Array.isArray(rawApps)) return DEFAULT_APPS_CATALOG;
  return rawApps.map((raw) => {
    const r = asRecord(raw);
    const appKey = asString(r.app_key);
    const fallback = DEFAULT_APPS_CATALOG.find((item) => item.app_key === appKey);
    const rawActions = Array.isArray(r.actions) && r.actions.length > 0 ? r.actions : fallback?.actions ?? [];
    return {
      app_key: appKey,
      name: asString(r.name) || fallback?.name || appKey,
      connected: Boolean(r.connected),
      icon: asString(r.icon) || fallback?.icon,
      color: asString(r.color) || fallback?.color,
      actions: rawActions.map((act) => {
        const a = asRecord(act);
        return {
          action_key: asString(a.action_key),
          label: asString(a.label) || asString(a.action_key),
          is_write: Boolean(a.is_write),
          always_ask: Boolean(a.always_ask),
        };
      }),
    };
  });
}

export function normalizeBotActivity(raw: unknown): BotActivityItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((entry) => {
    const r = asRecord(entry);
    const rawKind = asString(r.kind);
    const status = asString(r.status);
    const kind =
      rawKind === 'run' || rawKind === 'action' || rawKind === 'pending' || rawKind === 'error'
        ? rawKind
        : status === 'error'
          ? 'error'
          : status === 'pending'
            ? 'pending'
            : 'run';
    return {
      id: asString(r.id),
      bot_id: asString(r.bot_id),
      bot_title: asString(r.bot_title),
      kind,
      text: asString(r.text) || asString(r.message),
      created_at: asString(r.created_at) || asString(r.triggered_at),
      skin: r.skin as BotActivityItem['skin'],
    };
  });
}

export function normalizeBotTemplates(raw: unknown): BotTemplate[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((entry) => {
    const r = asRecord(entry);
    return {
      ...(r as unknown as BotTemplate),
      skills: asStringArray(r.skills),
      default_rules: asStringArray(r.default_rules),
      setup_questions: asStringArray(r.setup_questions),
      actions: asStringArray(r.actions),
      default_triggers: Array.isArray(r.default_triggers) ? r.default_triggers : [],
    };
  });
}

export function mergeRoutineMeta(bot: Bot, meta: Record<string, unknown>): Bot {
  const archetype =
    meta.archetype === 'habit' || meta.archetype === 'monitor' || meta.archetype === 'agent_routine'
      ? (meta.archetype as RoutineArchetype)
      : bot.archetype;
  const scheduleMode =
    meta.schedule_mode === 'interval' ||
    meta.schedule_mode === 'cron' ||
    meta.schedule_mode === 'event' ||
    meta.schedule_mode === 'manual'
      ? (meta.schedule_mode as RoutineScheduleMode)
      : bot.schedule_mode;
  return {
    ...bot,
    archetype,
    schedule_mode: scheduleMode,
    habit_done_today:
      typeof meta.habit_done_today === 'number' ? meta.habit_done_today : bot.habit_done_today,
    habit_target_today:
      typeof meta.habit_target_today === 'number'
        ? meta.habit_target_today
        : bot.habit_target_today,
    habit_unit: typeof meta.habit_unit === 'string' ? meta.habit_unit : bot.habit_unit,
    streak_count: typeof meta.streak_count === 'number' ? meta.streak_count : bot.streak_count,
    bound_toolkits: Array.isArray(meta.bound_toolkits)
      ? meta.bound_toolkits.filter((v): v is string => typeof v === 'string')
      : bot.bound_toolkits,
    last_outcome: typeof meta.last_outcome === 'string' ? meta.last_outcome : bot.last_outcome,
    last_error: typeof meta.last_error === 'string' ? meta.last_error : bot.last_error,
    action_policies:
      meta.action_policies && typeof meta.action_policies === 'object'
        ? (meta.action_policies as Bot['action_policies'])
        : bot.action_policies,
    next_run_at: typeof meta.next_run_at === 'string' ? meta.next_run_at : bot.next_run_at,
  };
}

export function normalizeSkillPackages(raw: unknown): SkillPackage[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((entry) => {
    const r = asRecord(entry);
    return {
      ...(r as unknown as SkillPackage),
      steps: asStringArray(r.steps),
      actions: asStringArray(r.actions),
    };
  });
}
