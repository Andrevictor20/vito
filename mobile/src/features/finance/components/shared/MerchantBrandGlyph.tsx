import React from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

export type MerchantKey =
  | 'uber' | 'ifood' | 'netflix' | 'spotify' | 'googleone'
  | 'amazonprime' | 'smartfit' | 'shell' | 'padaria' | 'pix' | 'youtube'
  | 'claro' | 'vivo' | 'tim' | 'nio' | 'apple' | 'disney' | 'max'
  | 'chatgpt' | 'mercadolivre' | 'nine9' | 'rappi' | 'gas';

export function detectMerchantKey(text?: string, isPix?: boolean): MerchantKey | null {
  const s = (text || '').toLowerCase();
  if (/uber/.test(s)) return 'uber';
  if (/\b99\b|99app|99pop/.test(s)) return 'nine9';
  if (/rappi/.test(s)) return 'rappi';
  if (/ifood|i-food/.test(s)) return 'ifood';
  if (/netflix/.test(s)) return 'netflix';
  if (/spotify/.test(s)) return 'spotify';
  if (/google\s*one|google\s*play|google\s*storage|\bgoogle\b/.test(s)) return 'googleone';
  if (/amazon|prime\s*video/.test(s)) return 'amazonprime';
  if (/claro/.test(s)) return 'claro';
  if (/\bvivo\b|vivo\s*fibra/.test(s)) return 'vivo';
  if (/\btim\b|tim\s*live/.test(s)) return 'tim';
  if (/\bnio\b|nio\s*fibra/.test(s)) return 'nio';
  if (/apple|icloud|app\s*store/.test(s)) return 'apple';
  if (/disney/.test(s)) return 'disney';
  if (/hbo|\bmax\b/.test(s)) return 'max';
  if (/chatgpt|openai/.test(s)) return 'chatgpt';
  if (/mercado\s*livre|mercadopago/.test(s)) return 'mercadolivre';
  if (/smart\s*fit|bluefit|academia/.test(s)) return 'smartfit';
  if (/shell|ipiranga|petrobras|posto/.test(s)) return 'shell';
  if (/\bg[aá]s\b|comgas|ultragaz|supergasbras/.test(s)) return 'gas';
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
  googleone: '#F4F4F5',
  amazonprime: '#00A8E1',
  smartfit: '#1B1B1B',
  shell: '#FBCE07',
  padaria: '#FDEEDB',
  pix: '#E3F6EC',
  youtube: '#FF0000',
  claro: '#DA291C',
  vivo: '#660099',
  tim: '#003399',
  nio: '#00A859',
  apple: '#1C1C1E',
  disney: '#113CCF',
  max: '#002BE7',
  chatgpt: '#10A37F',
  mercadolivre: '#FFE600',
  nine9: '#FFDC00',
  rappi: '#FF441F',
  gas: '#FFF0D9',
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
          <Path d="M5.6 9.2c4.1-1.3 8.8-1.1 12.8.8" stroke="#0A0A0A" strokeWidth={2.2} strokeLinecap="round" />
          <Path d="M6.8 12.8c3.3-1 7-.8 10.2.6" stroke="#0A0A0A" strokeWidth={2} strokeLinecap="round" />
          <Path d="M8.1 16.2c2.4-.7 5.1-.5 7.4.5" stroke="#0A0A0A" strokeWidth={1.8} strokeLinecap="round" />
        </Svg>
      );
    case 'googleone':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path d="M12.6 6.2v11.6" stroke="#4285F4" strokeWidth={3.2} strokeLinecap="round" />
          <Path d="M8.8 9.4l3.8-3.2" stroke="#EA4335" strokeWidth={3.2} strokeLinecap="round" />
          <Path d="M8.8 9.4v3.8" stroke="#FBBC04" strokeWidth={3.2} strokeLinecap="round" />
          <Path d="M9.6 17.8h5.4" stroke="#34A853" strokeWidth={2.8} strokeLinecap="round" />
        </Svg>
      );
    case 'amazonprime':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path d="M5.6 13.8c3.8 2.8 8.9 2.8 12.7.2" stroke="#FFF" strokeWidth={2.2} strokeLinecap="round" />
          <Path d="M16.2 12.8l2.5.8-.7 2.4" stroke="#FFF" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" />
          <Path d="M8.6 9.5a2.6 2.6 0 0 1 5 0v2.3M13.6 10.8c0 1-.8 1.6-2 1.6-1.1 0-1.9-.6-1.9-1.4 0-.9.8-1.4 2-1.4h1.9" stroke="#FFF" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      );
    case 'claro':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Circle cx={10.5} cy={13} r={4.5} stroke="#FFF" strokeWidth={2.3} />
          <Path d="M15.8 7.6L18 5.4M17.2 11.4H20M14 6.2V3.8" stroke="#FFF" strokeWidth={2} strokeLinecap="round" />
        </Svg>
      );
    case 'vivo':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Circle cx={12} cy={7} r={1.8} fill="#FFF" />
          <Path d="M8 10.5l4 7 4-7" stroke="#FFF" strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      );
    case 'tim':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path d="M6.5 8.5h11M12 8.5v7.5" stroke="#FF1E1E" strokeWidth={2.4} strokeLinecap="round" />
          <Path d="M6.5 16h11" stroke="#FFF" strokeWidth={1.8} strokeLinecap="round" />
        </Svg>
      );
    case 'nio':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path d="M6 12.5c2.2-2.8 5.8-4 12-4" stroke="#FFF" strokeWidth={2.1} strokeLinecap="round" />
          <Path d="M8.5 15c1.8-1.8 4.4-2.6 8.5-2.6" stroke="#FFF" strokeWidth={2} strokeLinecap="round" />
          <Circle cx={12} cy={17.5} r={1.4} fill="#FFF" />
        </Svg>
      );
    case 'apple':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path d="M12.2 7.2c.2-1.4 1.3-2.5 2.5-2.7-.2 1.4-1.2 2.5-2.5 2.7z" fill="#FFF" />
          <Path d="M15.8 12.2c0-1.6 1.2-2.5 1.3-2.6-.7-1-1.8-1.2-2.2-1.2-1-.1-1.9.6-2.4.6s-1.2-.6-2-.6c-1 0-2 .6-2.5 1.5-1.1 1.9-.3 4.7.8 6.2.5.8 1.1 1.6 1.9 1.6.8 0 1.1-.5 2-.5s1.2.5 2 .5c.8 0 1.4-.8 1.9-1.5.6-.9.8-1.7.9-1.8 0-.1-1.7-.7-1.7-2.2z" fill="#FFF" />
        </Svg>
      );
    case 'disney':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path d="M5.5 13.5c2.8-4.5 9.2-5.5 13-2.5" stroke="#FFF" strokeWidth={1.8} strokeLinecap="round" />
          <Path d="M12 9.5v6.5M8.8 12.8h6.4" stroke="#FFF" strokeWidth={2.2} strokeLinecap="round" />
        </Svg>
      );
    case 'max':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Circle cx={12} cy={12} r={5.5} stroke="#FFF" strokeWidth={2.2} />
          <Circle cx={12} cy={12} r={2.2} fill="#FFF" />
        </Svg>
      );
    case 'chatgpt':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Circle cx={12} cy={12} r={5.2} stroke="#FFF" strokeWidth={2} />
          <Path d="M12 6.8v10.4M7.5 9.4l9 5.2M16.5 9.4l-9 5.2" stroke="#FFF" strokeWidth={1.6} strokeLinecap="round" />
        </Svg>
      );
    case 'mercadolivre':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Rect x={4.5} y={7.5} width={15} height={9} rx={4.5} stroke="#2D3277" strokeWidth={2} />
          <Path d="M8.5 12c1.2-1.2 2.4-1.2 3.5 0 1.1 1.2 2.3 1.2 3.5 0" stroke="#2D3277" strokeWidth={1.9} strokeLinecap="round" />
        </Svg>
      );
    case 'nine9':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Circle cx={9} cy={10.5} r={2.5} stroke="#111" strokeWidth={2} />
          <Path d="M11.5 10.5v4c0 1.4-1 2.5-2.4 2.5" stroke="#111" strokeWidth={2} strokeLinecap="round" />
          <Circle cx={15} cy={10.5} r={2.5} stroke="#111" strokeWidth={2} />
          <Path d="M17.5 10.5v4c0 1.4-1 2.5-2.4 2.5" stroke="#111" strokeWidth={2} strokeLinecap="round" />
        </Svg>
      );
    case 'rappi':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path d="M7 14c1.2 2 3 3 5 3 2.5 0 4.3-1.4 5-3.6" stroke="#FFF" strokeWidth={2.2} strokeLinecap="round" />
          <Path d="M9.5 8.5l2-1.5 2 1.5" stroke="#FFF" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      );
    case 'gas':
      return (
        <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
          <Path d="M12.5 4.5c2.2 2.5 4 4.8 4 8a4.5 4.5 0 1 1-9 0c0-2.1 1-3.9 2.3-5.2.3 1.4 1.2 2.2 2.1 2.2-.3-1.6.1-3.3.6-5z" stroke="#F08300" strokeWidth={1.9} strokeLinejoin="round" />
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
