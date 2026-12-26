import React, { useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Rect } from 'react-native-svg';

interface QrCodeSvgProps {
  value: string;
  size?: number;
  color: string;
  backgroundColor: string;
}

/**
 * Matriz visual determinística estilo QR (21x21 com finder patterns nos 3 cantos)
 * para exibição do link público no MyLinkSheet sem dependências nativas extras.
 */
export const QrCodeSvg: React.FC<QrCodeSvgProps> = ({
  value,
  size = 132,
  color,
  backgroundColor,
}) => {
  const modules = 21;
  const cells = useMemo(() => {
    const grid: boolean[][] = Array.from({ length: modules }, () =>
      Array.from({ length: modules }, () => false),
    );
    const drawFinder = (ox: number, oy: number) => {
      for (let y = 0; y < 7; y++) {
        for (let x = 0; x < 7; x++) {
          const border = x === 0 || x === 6 || y === 0 || y === 6;
          const inner = x >= 2 && x <= 4 && y >= 2 && y <= 4;
          grid[oy + y][ox + x] = border || inner;
        }
      }
    };
    drawFinder(0, 0);
    drawFinder(modules - 7, 0);
    drawFinder(0, modules - 7);

    // Timing patterns
    for (let i = 8; i < modules - 8; i++) {
      grid[6][i] = i % 2 === 0;
      grid[i][6] = i % 2 === 0;
    }

    // Hash determinístico do valor para preencher os módulos de dados
    let hash = 2166136261;
    for (let i = 0; i < value.length; i++) {
      hash ^= value.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const isReserved = (x: number, y: number) =>
      (x < 8 && y < 8) ||
      (x >= modules - 8 && y < 8) ||
      (x < 8 && y >= modules - 8) ||
      x === 6 ||
      y === 6;

    for (let y = 0; y < modules; y++) {
      for (let x = 0; x < modules; x++) {
        if (isReserved(x, y)) continue;
        hash ^= (x * 31 + y * 17 + (value.charCodeAt((x + y) % Math.max(1, value.length)) || 7));
        hash = Math.imul(hash, 16777619);
        grid[y][x] = ((hash >>> 0) & 1) === 1;
      }
    }
    return grid;
  }, [value]);

  const cellSize = size / modules;
  return (
    <View style={{ width: size, height: size, borderRadius: 12, overflow: 'hidden', backgroundColor }}>
      <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <Rect x={0} y={0} width={size} height={size} fill={backgroundColor} />
        {cells.map((row, y) =>
          row.map((on, x) =>
            on ? (
              <Rect
                key={`${x}-${y}`}
                x={x * cellSize}
                y={y * cellSize}
                width={cellSize + 0.2}
                height={cellSize + 0.2}
                fill={color}
              />
            ) : null,
          ),
        )}
      </Svg>
    </View>
  );
};
