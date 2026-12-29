import React, { useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { api } from '@/services/api';
import { SessionDevice, WhatsAppStatus } from '@/types';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import {
  Brain,
  Crown,
  History,
  LogOut,
  Shield,
  Sliders,
  Sparkles,
  User as UserIcon,
} from 'lucide-react';
import { PersonaStyleSelector } from './PersonaStyleSelector';
import { MemoryPanel } from './MemoryPanel';
import { AiProvidersPanel } from '@/features/settings/components/ai/AiProvidersPanel';
import { StorePage, StorePanel } from '@/features/integrations/components/store/StorePanel';
import { SettingsMyVitoTab } from './SettingsMyVitoTab';
import { SettingsActivityTab } from './SettingsActivityTab';

export type SettingsTab =
  | 'meu-vito'
  | 'autonomia'
  | 'ia-voz'
  | 'memoria'
  | 'atividade'
  | 'conta-lgpd';

const LEGACY_TAB_MAP: Record<string, SettingsTab> = {
  conta: 'meu-vito',
  aparencia: 'meu-vito',
  dispositivos: 'meu-vito',
  ia: 'ia-voz',
  voz: 'ia-voz',
  loja: 'conta-lgpd',
  'meu-vito': 'meu-vito',
  autonomia: 'autonomia',
  'ia-voz': 'ia-voz',
  memoria: 'memoria',
  atividade: 'atividade',
  'conta-lgpd': 'conta-lgpd',
};

const VOICE_PRESETS = [
  { id: 'Puck', label: 'Puck (Masculina)', sub: 'Tom firme e conversacional' },
  { id: 'Kore', label: 'Kore (Feminina)', sub: 'Tom caloroso e expressivo' },
  { id: 'Aoede', label: 'Aoede (Feminina)', sub: 'Tom leve e natural' },
  { id: 'Zephyr', label: 'Zephyr (Feminina)', sub: 'Tom brilhante e fluido' },
  { id: 'Leda', label: 'Leda (Feminina)', sub: 'Tom jovial e claro' },
  { id: 'Charon', label: 'Charon (Masculina)', sub: 'Tom sério e informativo' },
  { id: 'Fenrir', label: 'Fenrir (Masculina)', sub: 'Tom expressivo e dinâmico' },
  { id: 'Orus', label: 'Orus (Masculina)', sub: 'Tom firme e executivo' },
] as const;

export const SettingsView: React.FC = () => {
  const { user, logout } = useAuth();
  const { themeMode, setThemeMode } = useTheme();
  const [activeTab, setActiveTab] = useState<SettingsTab>('meu-vito');
  const [storePage] = useState<StorePage>('pro');

  const [waStatus, setWaStatus] = useState<WhatsAppStatus | null>(null);
  const [sessions, setSessions] = useState<SessionDevice[]>([]);
  const [personaStyle, setPersonaStyle] = useState('balanced');
  const [autMode, setAutMode] = useState<'assisted' | 'proactive'>('assisted');
  const [focusBlocks, setFocusBlocks] = useState(true);
  const [preferredVoice, setPreferredVoice] = useState<string>('Puck');

  useEffect(() => {
    const onOpenTab = (event: Event) => {
      const raw = (event as CustomEvent<string>).detail;
      const mapped = raw ? LEGACY_TAB_MAP[raw] : undefined;
      if (mapped) setActiveTab(mapped);
    };
    const refreshWa = () => {
      api.getWhatsAppStatus().then(setWaStatus).catch(() => {});
    };
    window.addEventListener('vito:open-settings-tab', onOpenTab);
    window.addEventListener('focus', refreshWa);
    Promise.allSettled([
      api.getWhatsAppStatus().then(setWaStatus),
      api.getSessions().then(setSessions),
      api.getAISettings().then((s) => {
        if (s?.persona_style) setPersonaStyle(s.persona_style);
        if (s?.autonomy_mode === 'proactive') setAutMode('proactive');
        if (typeof s?.auto_focus_blocks === 'boolean') setFocusBlocks(s.auto_focus_blocks);
        if (s?.preferred_voice) {
          const v = s.preferred_voice.trim();
          const found = VOICE_PRESETS.find((p) => p.id.toLowerCase() === v.toLowerCase());
          setPreferredVoice(
            found?.id || (v.toLowerCase().includes('kore') || v.toLowerCase().includes('fem') ? 'Kore' : 'Puck'),
          );
        }
      }),
    ]);
    return () => {
      window.removeEventListener('vito:open-settings-tab', onOpenTab);
      window.removeEventListener('focus', refreshWa);
    };
  }, []);

  const navItems: Array<{ id: SettingsTab; label: string; icon: React.ComponentType<{ size?: number }>; desc: string }> = [
    { id: 'meu-vito', label: 'Meu Vito', icon: UserIcon, desc: 'Perfil, tema e aparelhos' },
    { id: 'autonomia', label: 'Autonomia', icon: Sliders, desc: 'Iniciativa e foco' },
    { id: 'ia-voz', label: 'IA & Voz', icon: Sparkles, desc: 'Provedores, voz e tom' },
    { id: 'memoria', label: 'Memória', icon: Brain, desc: 'Temas, episódios, fatos' },
    { id: 'atividade', label: 'Atividade', icon: History, desc: 'Sessões e histórico' },
    { id: 'conta-lgpd', label: 'Conta, Planos & LGPD', icon: Crown, desc: 'Assinatura e privacidade' },
  ];

  return (
    <div className="flex-1 h-full flex min-h-0 bg-[var(--bg)] text-[var(--ink)] overflow-hidden select-none">
      <aside className="w-[260px] shrink-0 border-r border-[var(--border-hairline)] overflow-y-auto p-3.5 space-y-1.5 bg-[var(--bg)]">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`w-full flex items-center gap-3 p-3 rounded-2xl text-left transition-[color,background-color,border-color,opacity] ${
                active
                  ? 'bg-[var(--surf)] border border-[var(--ink)]'
                  : 'border border-transparent hover:bg-[var(--surf)] text-[var(--muted)] hover:text-[var(--ink)]'
              }`}
            >
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                  active ? 'bg-[var(--ink)] text-[var(--bg)]' : 'bg-[var(--surf)] text-[var(--muted)]'
                }`}
              >
                <Icon size={17} />
              </div>
              <div className="flex-1 min-w-0">
                <b className={`text-sm block truncate ${active ? 'text-[var(--ink)]' : ''}`}>{item.label}</b>
                <span className="text-[11px] text-[var(--muted)] block truncate">{item.desc}</span>
              </div>
            </button>
          );
        })}
      </aside>

      <div className="flex-1 overflow-y-auto p-6 md:p-8 bg-[var(--surf)]">
        <div className="max-w-3xl space-y-6">
          {activeTab === 'meu-vito' && (
            <SettingsMyVitoTab
              userName={user?.name}
              userEmail={user?.email}
              waStatus={waStatus}
              themeMode={themeMode}
              setThemeMode={setThemeMode}
              sessions={sessions}
            />
          )}

          {activeTab === 'autonomia' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Card padding="lg" className="bg-[var(--bg)] border border-[var(--border-hairline)] space-y-3">
                <div>
                  <b className="text-sm block">Modo de iniciativa</b>
                  <span className="text-xs text-[var(--muted)]">Defina quanto o Vito age sozinho</span>
                </div>
                <div className="flex rounded-full bg-[var(--surf)] p-1 border border-[var(--border-hairline)] w-fit">
                  {(
                    [
                      ['assisted', 'Assistido'],
                      ['proactive', 'Proativo'],
                    ] as const
                  ).map(([id, lbl]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={async () => {
                        setAutMode(id);
                        await api.updateAISettings({ autonomy_mode: id }).catch(() => {});
                      }}
                      className={`px-4 h-9 rounded-full text-xs font-semibold transition-colors ${
                        autMode === id ? 'bg-[var(--ink)] text-[var(--bg)]' : 'text-[var(--muted)]'
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </Card>

              <Card padding="lg" className="bg-[var(--bg)] border border-[var(--border-hairline)] flex items-center justify-between gap-4">
                <div>
                  <b className="text-sm block">Blocos de foco</b>
                  <span className="text-xs text-[var(--muted)]">
                    Reserva janelas livres para trabalho profundo
                  </span>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    const next = !focusBlocks;
                    setFocusBlocks(next);
                    await api.updateAISettings({ auto_focus_blocks: next }).catch(() => {});
                  }}
                  className={`w-11 h-6 rounded-full p-0.5 shrink-0 transition-colors ${
                    focusBlocks ? 'bg-[var(--acc)]' : 'bg-[var(--line)]'
                  }`}
                >
                  <div
                    className={`w-5 h-5 rounded-full bg-[var(--bg)] transition-transform ${
                      focusBlocks ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </Card>
            </div>
          )}

          {activeTab === 'ia-voz' && (
            <div className="space-y-6">
              <AiProvidersPanel />

              <section className="space-y-3">
                <h3 className="text-sm font-semibold">Voz neural do assistente</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {VOICE_PRESETS.map((v) => {
                    const active = preferredVoice.toLowerCase() === v.id.toLowerCase();
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={async () => {
                          setPreferredVoice(v.id);
                          await api.updateAISettings({ preferred_voice: v.id }).catch(() => {});
                        }}
                        className={`p-4 rounded-2xl border text-left bg-[var(--bg)] transition-colors ${
                          active ? 'border-[var(--ink)]' : 'border-[var(--border-hairline)] hover:border-[var(--line)]'
                        }`}
                      >
                        <b className="text-sm block">{v.label}</b>
                        <span className="text-xs text-[var(--muted)]">{v.sub}</span>
                      </button>
                    );
                  })}
                </div>
              </section>

              <Card padding="lg" className="space-y-3 bg-[var(--bg)] border border-[var(--border-hairline)]">
                <b className="text-sm block">Tom das respostas</b>
                <PersonaStyleSelector
                  value={personaStyle}
                  onChange={async (id) => {
                    setPersonaStyle(id);
                    await api.updateAISettings({ persona_style: id }).catch(() => {});
                  }}
                />
              </Card>
            </div>
          )}

          {activeTab === 'memoria' && <MemoryPanel />}

          {activeTab === 'atividade' && (
            <SettingsActivityTab
              sessions={sessions}
              autonomyMode={autMode}
              preferredVoice={preferredVoice}
              personaStyle={personaStyle}
            />
          )}

          {activeTab === 'conta-lgpd' && (
            <div className="space-y-6">
              <StorePanel initialPage={storePage} onLogout={logout} />
              <Card padding="md" className="bg-[var(--bg)] border border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-3">
                <a
                  href="/security"
                  className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--ink)] hover:underline"
                >
                  <Shield size={15} />
                  Segurança, privacidade e LGPD →
                </a>
                <Button
                  variant="outline"
                  size="sm"
                  pill
                  onClick={logout}
                  className="text-[var(--red)] border-[var(--red)]"
                  leftIcon={<LogOut size={15} />}
                >
                  Encerrar sessão
                </Button>
              </Card>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
