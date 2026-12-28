import React from 'react';
import Svg, { Circle, Path } from 'react-native-svg';

export type MerchantKey =
  | 'uber' | 'ifood' | 'netflix' | 'spotify' | 'googleone'
  | 'amazonprime' | 'smartfit' | 'shell' | 'padaria' | 'pix' | 'youtube';

export function detectMerchantKey(text?: string, isPix?: boolean): MerchantKey | null {
  const s = (text || '').toLowerCase();
  if (/uber/.test(s)) return 'uber';
  if (/ifood|i-food/.test(s)) return 'ifood';
  if (/netflix/.test(s)) return 'netflix';
  if (/spotify/.test(s)) return 'spotify';
  if (/google\s*one|google\s*play|google\s*storage/.test(s)) return 'googleone';
  if (/amazon|prime\s*video/.test(s)) return 'amazonprime';
  if (/smart\s*fit|bluefit|academia/.test(s)) return 'smartfit';
  if (/shell|ipiranga|petrobras|posto/.test(s)) return 'shell';
  if (/padaria|panificadora|starbucks|caf[eé]/.test(s)) return 'padaria';
  if (/youtube/.test(s)) return 'youtube';
  if (isPix || /\bpix\b/.test(s)) return 'pix';
  return null;
}

export const MERCHANT_BG: Record<MerchantKey, string> = {
  uber: '#111111',
  ifood: '#EA1D2C',
  netflix: '#141414',
  spotify: '#1DB954',
  googleone: '#F4F4F4',
  amazonprime: '#00A8E1',
  smartfit: '#1B1B1B',
  shell: '#FBCE07',
  padaria: '#FDEEDB',
  pix: '#E3F6EC',
  youtube: '#FF0000',
};

export const MerchantBrandGlyph: React.FC<{ brand: MerchantKey; size: number }> = ({ brand, size }) => {
  switch (brand) {
    case 'uber':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path d="M8.4 7.5v5.1a3.6 3.6 0 0 0 7.2 0V7.5" stroke="#FFF" strokeWidth={2.2} strokeLinecap="round" />
          <Circle cx={12} cy={17.2} r={1.2} fill="#FFF" />
        </Svg>
      );
    case 'ifood':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Circle cx={9.2} cy={9.2} r={1.3} fill="#FFF" />
          <Circle cx={14.8} cy={9.2} r={1.3} fill="#FFF" />
          <Path d="M7.2 13.4c1.3 2.3 3 3.2 4.8 3.2 2.2 0 4-1.3 5.2-3.5" stroke="#FFF" strokeWidth={2.1} strokeLinecap="round" />
          <Path d="M15.4 13.2l2.4-.4-.7 2.3" stroke="#FFF" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      );
    case 'netflix':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path d="M7.2 19V5h2.7l4.2 8.7V5h2.7v14h-2.6l-4.3-8.8V19H7.2z" fill="#E50914" />
        </Svg>
      );
    case 'spotify':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path d="M6.4 9.5c3.7-1.1 7.9-.9 11.4.7" stroke="#FFF" strokeWidth={2.1} strokeLinecap="round" />
          <Path d="M7.4 13c3-.9 6.3-.7 9.1.6" stroke="#FFF" strokeWidth={1.9} strokeLinecap="round" />
          <Path d="M8.5 16.2c2.2-.6 4.7-.4 6.8.5" stroke="#FFF" strokeWidth={1.7} strokeLinecap="round" />
        </Svg>
      );
    case 'googleone':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path d="M12.2 6.8v10.4" stroke="#4285F4" strokeWidth={3.2} strokeLinecap="round" />
          <Path d="M8.5 9.8l3.7-3" stroke="#EA4335" strokeWidth={3.2} strokeLinecap="round" />
          <Path d="M8.5 9.8v4.1" stroke="#FBBC04" strokeWidth={3.2} strokeLinecap="round" />
          <Path d="M9.6 17.2h5.2" stroke="#34A853" strokeWidth={2.8} strokeLinecap="round" />
        </Svg>
      );
    case 'amazonprime':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path d="M6.5 13.5c3.2 2.4 7.7 2.4 10.9.1" stroke="#FFF" strokeWidth={2.1} strokeLinecap="round" />
          <Path d="M15.6 12.6l2.3.7-.6 2.2" stroke="#FFF" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" />
          <Path d="M8.5 9.2h7" stroke="#FFF" strokeWidth={2} strokeLinecap="round" />
        </Svg>
      );
    case 'smartfit':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path d="M6 9v6M18 9v6M3.5 10.5v3M20.5 10.5v3M6 12h12" stroke="#FFB800" strokeWidth={2.2} strokeLinecap="round" />
        </Svg>
      );
    case 'shell':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path d="M12 4.8l6.2 4.6-2 9.4H7.8l-2-9.4L12 4.8z" stroke="#DD1D21" strokeWidth={2} strokeLinejoin="round" />
          <Path d="M12 8.5v7.5M9.5 10l2.5 6M14.5 10L12 16" stroke="#DD1D21" strokeWidth={1.5} strokeLinecap="round" />
        </Svg>
      );
    case 'padaria':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path d="M5 10h11v5a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4v-5z" stroke="#F08300" strokeWidth={1.9} />
          <Path d="M16 11h1.8a2.2 2.2 0 0 1 0 4.4H16" stroke="#F08300" strokeWidth={1.9} />
          <Path d="M8.5 5.5c0 1.2.9 1.6.9 2.5M12 5c0 1.2.9 1.6.9 2.5" stroke="#F08300" strokeWidth={1.7} strokeLinecap="round" />
        </Svg>
      );
    case 'youtube':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path d="M10 8.5l6 3.5-6 3.5V8.5z" fill="#FFF" />
        </Svg>
      );
    case 'pix':
    default:
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path d="M12 4.5l4.2 4.2-4.2 4.2-4.2-4.2L12 4.5z" stroke="#0AA55C" strokeWidth={1.9} strokeLinejoin="round" />
          <Path d="M12 11.1l4.2 4.2-4.2 4.2-4.2-4.2 4.2-4.2z" stroke="#0AA55C" strokeWidth={1.9} strokeLinejoin="round" />
        </Svg>
      );
  }
};
