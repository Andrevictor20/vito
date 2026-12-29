import React, { useState } from 'react';
import { useMascotSkin } from '../../context/MascotSkinContext';
import { MascotVectorRig } from '../mascot/MascotVectorRig';
import {
  MascotAnimationState,
  MascotSkin,
  nextHeroAnimState,
  normalizeMascotState,
} from '../mascot/mascotPalettes';

export interface VitoMascotProps {
  size?: number;
  animated?: boolean;
  state?: MascotAnimationState | 'success';
  speed?: number;
  skin?: MascotSkin;
  isNotification?: boolean;
  interactiveParts?: boolean;
  shy?: boolean;
  peek?: boolean;
  cycleOnTap?: boolean;
  darkStage?: boolean;
  className?: string;
  onClick?: () => void;
  onStateChange?: (next: MascotAnimationState) => void;
}

export const VitoMascot: React.FC<VitoMascotProps> = ({
  size = 48,
  animated = true,
  state = 'idle',
  speed = 1,
  skin,
  isNotification = false,
  interactiveParts = false,
  shy = false,
  peek = false,
  cycleOnTap = false,
  darkStage,
  className = '',
  onClick,
  onStateChange,
}) => {
  const { skin: globalSkin } = useMascotSkin();
  const [cycledState, setCycledState] = useState<MascotAnimationState | null>(null);
  const propState = normalizeMascotState(state);
  const activeState = cycleOnTap && cycledState ? cycledState : propState;
  const effectiveSkin = skin ?? globalSkin;

  const handleClick = () => {
    if (cycleOnTap) {
      const next = nextHeroAnimState(activeState);
      setCycledState(next);
      onStateChange?.(next);
    }
    onClick?.();
  };

  return (
    <div
      onClick={cycleOnTap || onClick ? handleClick : undefined}
      style={{ width: size, height: size }}
      className={`relative inline-flex items-center justify-center select-none shrink-0 ${
        cycleOnTap || onClick ? 'cursor-pointer' : ''
      } ${className}`}
      data-state={activeState}
    >
      <MascotVectorRig
        skin={effectiveSkin}
        state={activeState}
        size={size}
        animated={animated}
        speed={speed}
        darkStage={darkStage}
        isNotification={isNotification}
        interactiveParts={interactiveParts}
        shy={shy}
        peek={peek}
      />
    </div>
  );
};
