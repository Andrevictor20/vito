import React from 'react';
import { Calendar, Check, Mail, Plane, Repeat, Wallet } from 'lucide-react';
import { VitoMascot } from '@/components/common/VitoMascot';
import { MASCOT_PRESETS } from '@/components/mascot/mascotPalettes';

export interface LoginSceneConfig {
  id: number;
  word: string;
  chipLabel: string;
  rotatorLabel: string;
  rotatorColor: string;
  tile: 'blue' | 'pink' | 'green' | 'amber';
  bubble: string;
  reply: string;
  icon: 'plane' | 'mail' | 'wallet' | 'rotina';
  title: string;
  sub: string;
  endType: 'check' | 'pill-red' | 'val' | 'pill-green';
  endText?: string;
}

export const LOGIN_SCENES: ReadonlyArray<LoginSceneConfig> = [
  {
    id: 0,
    word: 'agenda',
    chipLabel: 'Agenda',
    rotatorLabel: 'organizar a agenda',
    rotatorColor: '#1D6FE0',
    tile: 'blue',
    bubble: 'Voo pra São Paulo sexta, 8h40',
    reply: 'Na agenda, com check-in lembrado na véspera.',
    icon: 'plane',
    title: 'Voo · São Paulo',
    sub: 'Sexta, 08:40 · Google Agenda',
    endType: 'check',
  },
  {
    id: 1,
    word: 'e-mails',
    chipLabel: 'E-mails',
    rotatorLabel: 'ler seus e-mails',
    rotatorColor: '#C2185B',
    tile: 'pink',
    bubble: 'Resume a caixa de entrada de hoje',
    reply: '12 e-mails, 1 pede retorno: o contrato da Marina.',
    icon: 'mail',
    title: 'Marina · Contrato',
    sub: 'Assinar hoje · Gmail',
    endType: 'pill-red',
    endText: 'Urgente',
  },
  {
    id: 2,
    word: 'finanças',
    chipLabel: 'Finanças',
    rotatorLabel: 'cuidar das finanças',
    rotatorColor: '#0B7A43',
    tile: 'green',
    bubble: 'Quanto sobrou livre esse mês?',
    reply: 'R$ 2.847,30 — e a fatura fecha amanhã.',
    icon: 'wallet',
    title: 'Sobra livre do mês',
    sub: '2 bancos · Pluggy',
    endType: 'val',
    endText: 'R$ 2.847',
  },
  {
    id: 3,
    word: 'rotinas',
    chipLabel: 'Rotinas',
    rotatorLabel: 'automatizar rotinas',
    rotatorColor: '#A85E00',
    tile: 'amber',
    bubble: 'Me avisa se o preço do monitor cair',
    reply: 'Vigiando. Te chamo quando baixar de R$ 3.000.',
    icon: 'rotina',
    title: 'Monitor de preços',
    sub: 'Todo dia · menor preço',
    endType: 'pill-green',
    endText: 'Vigiando',
  },
];

interface LoginSceneStageProps {
  sceneIndex: number;
  prevSceneIndex: number | null;
  swapping: boolean;
  mascotShy: boolean;
  mascotPeek: boolean;
  mascotReacting: boolean;
  onSelectScene: (idx: number) => void;
  onPauseChange: (paused: boolean) => void;
  onMascotTap: () => void;
}

const ProofIcon: React.FC<{ kind: LoginSceneConfig['icon'] }> = ({ kind }) => {
  if (kind === 'plane') return <Plane size={18} />;
  if (kind === 'mail') return <Mail size={18} />;
  if (kind === 'wallet') return <Wallet size={18} />;
  return <Repeat size={18} />;
};

export const LoginSceneStage: React.FC<LoginSceneStageProps> = ({
  sceneIndex,
  prevSceneIndex,
  swapping,
  mascotShy,
  mascotPeek,
  mascotReacting,
  onSelectScene,
  onPauseChange,
  onMascotTap,
}) => {
  const s = LOGIN_SCENES[sceneIndex] || LOGIN_SCENES[0];

  return (
    <section
      className="lg-scene"
      aria-label="O Vito trabalhando"
      onPointerEnter={() => onPauseChange(true)}
      onPointerLeave={() => onPauseChange(false)}
      onFocusCapture={() => onPauseChange(true)}
      onBlurCapture={() => onPauseChange(false)}
    >
      <div className="lg-word" aria-hidden="true">
        {s.word}
      </div>

      <h2>
        Seu assistente para
        <span className="lg-rotator">
          {LOGIN_SCENES.map((item, idx) => {
            const cls =
              idx === sceneIndex
                ? 'on'
                : idx === prevSceneIndex
                  ? 'off'
                  : '';
            return (
              <span
                key={item.id}
                className={cls}
                style={{ color: item.rotatorColor }}
              >
                {item.rotatorLabel}
              </span>
            );
          })}
        </span>
      </h2>

      <div className="lg-row">
        <div
          className="lg-mascot"
          role="button"
          tabIndex={0}
          aria-label="Vito. Ative para ver outro exemplo do que ele faz."
          onClick={onMascotTap}
          onPointerEnter={() => onMascotTap()}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onMascotTap();
            }
          }}
        >
          <VitoMascot
            size={212}
            skin={MASCOT_PRESETS[0]}
            darkStage={false}
            state={mascotReacting ? 'happy' : 'interactive'}
            shy={mascotShy}
            peek={mascotPeek}
          />
          <span className="lg-shadow" aria-hidden="true" />
        </div>

        <div className={`lg-talk ${swapping ? 'leaving' : 'entering'}`}>
          <div className="lg-bubble swap">{s.bubble}</div>
          <p className="lg-reply swap">{s.reply}</p>
        </div>
      </div>

      <div className={`lg-proof ${swapping ? 'leaving' : ''}`}>
        <span className={`lg-tile ${s.tile} swap`}>
          <ProofIcon kind={s.icon} />
        </span>
        <span className="flex-1 min-w-0 swap">
          <b>{s.title}</b>
          <small>{s.sub}</small>
        </span>
        <span className="swap">
          {s.endType === 'check' && (
            <span className="text-[#0B7A43] inline-flex">
              <Check size={20} strokeWidth={2.4} />
            </span>
          )}
          {s.endType === 'pill-red' && (
            <span className="lg-pill red">{s.endText}</span>
          )}
          {s.endType === 'val' && <span className="val">{s.endText}</span>}
          {s.endType === 'pill-green' && (
            <span className="lg-pill green">{s.endText}</span>
          )}
        </span>
      </div>

      <div className="lg-chips" role="group" aria-label="Exemplos do Vito">
        {LOGIN_SCENES.map((item, idx) => {
          const iconEl =
            idx === 0 ? (
              <Calendar size={17} />
            ) : idx === 1 ? (
              <Mail size={17} />
            ) : idx === 2 ? (
              <Wallet size={17} />
            ) : (
              <Repeat size={17} />
            );
          return (
            <button
              key={item.id}
              type="button"
              className="lg-chip"
              data-lg-scene={idx}
              aria-pressed={idx === sceneIndex}
              onClick={() => onSelectScene(idx)}
            >
              <span className={`lg-tile ${item.tile}`}>{iconEl}</span>
              {item.chipLabel}
            </button>
          );
        })}
      </div>
    </section>
  );
};
