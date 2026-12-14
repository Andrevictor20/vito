import React from 'react';

export interface InteractiveRouteMapCanvasProps {
  html: string;
  height: number;
}

export const InteractiveRouteMapCanvas: React.FC<InteractiveRouteMapCanvasProps> = ({
  html,
  height,
}) =>
  React.createElement('iframe', {
    srcDoc: html,
    title: 'Mapa interativo da rota',
    sandbox: 'allow-scripts allow-same-origin',
    style: {
      width: '100%',
      height,
      border: 'none',
      display: 'block',
      backgroundColor: 'transparent',
    },
  });
