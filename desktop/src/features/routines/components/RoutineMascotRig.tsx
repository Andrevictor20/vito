import React from 'react';
import { BotAnimState, BotSkin } from '../types/routine';
import { MascotVectorRig } from '../../../components/mascot/MascotVectorRig';
import { MascotPart } from '../../../components/mascot/mascotPalettes';

export interface RoutineMascotRigProps {
  skin?: BotSkin;
  state?: BotAnimState;
  size?: number;
  animated?: boolean;
  darkStage?: boolean;
  isNotification?: boolean;
  reaction?: MascotPart | null;
  interactiveParts?: boolean;
  className?: string;
}

export const RoutineMascotRig: React.FC<RoutineMascotRigProps> = ({
  skin,
  state = 'idle',
  size = 60,
  animated = true,
  darkStage,
  isNotification = false,
  reaction = null,
  interactiveParts = false,
  className = '',
}) => {
  return (
    <MascotVectorRig
      skin={skin}
      state={state}
      size={size}
      animated={animated}
      darkStage={darkStage}
      isNotification={isNotification}
      reaction={reaction}
      interactiveParts={interactiveParts}
      className={className}
    />
  );
};
