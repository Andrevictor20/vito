import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useTheme } from '../../../../context/ThemeContext';
import { ProtoUiIcon } from '../../../../icons/ProtoUiIcons';

interface MerchantBrandIconProps {
  name?: string | null;
  category?: string | null;
  size?: number;
}

interface BrandSpec {
  label: string;
  bg: string;
  fg: string;
  fontSize?: number;
}

function resolveBrandSpec(rawName: string): BrandSpec | null {
  const n = rawName.toLowerCase();
  if (n.includes('uber')) return { label: 'Uber', bg: '#111113', fg: '#FFFFFF', fontSize: 9.5 };
  if (n.includes('nubank') || n.startsWith('nu ')) return { label: 'nu', bg: '#820AD1', fg: '#FFFFFF', fontSize: 13 };
  if (n.includes('inter')) return { label: 'in', bg: '#FF7A00', fg: '#FFFFFF', fontSize: 12.5 };
  if (n.includes('itaú') || n.includes('itau')) return { label: 'it', bg: '#EC7000', fg: '#FFFFFF', fontSize: 12 };
  if (n.includes('bradesco')) return { label: 'B', bg: '#CC092F', fg: '#FFFFFF', fontSize: 13 };
  if (n.includes('santander')) return { label: 'S', bg: '#EC0000', fg: '#FFFFFF', fontSize: 13 };
  if (n.includes('banco do brasil') || n === 'bb') return { label: 'BB', bg: '#F8D117', fg: '#0038A8', fontSize: 11 };
  if (n.includes('c6')) return { label: 'C6', bg: '#1C1C1E', fg: '#FFFFFF', fontSize: 11 };
  if (n.includes('caixa')) return { label: 'CX', bg: '#005CA9', fg: '#FFFFFF', fontSize: 10.5 };
  if (n.includes('google one') || n.includes('google')) return { label: 'G', bg: '#FFFFFF', fg: '#4285F4', fontSize: 14 };
  if (n.includes('amazon') || n.includes('prime')) return { label: 'a', bg: '#00A8E1', fg: '#FFFFFF', fontSize: 15 };
  if (n.includes('claro')) return { label: 'C', bg: '#DA291C', fg: '#FFFFFF', fontSize: 13 };
  if (n.includes('spotify')) return { label: 'S', bg: '#1DB954', fg: '#0A0A0A', fontSize: 13 };
  if (n.includes('netflix')) return { label: 'N', bg: '#141414', fg: '#E50914', fontSize: 14 };
  if (n.includes('drogaria') || n.includes('são paulo') || n.includes('sao paulo')) {
    return { label: 'D+', bg: '#E63946', fg: '#FFFFFF', fontSize: 10.5 };
  }
  if (n.includes('ifood')) return { label: 'iF', bg: '#EA1D2C', fg: '#FFFFFF', fontSize: 11 };
  return null;
}

function resolveCategoryIcon(category?: string | null): string {
  const c = (category ?? '').toLowerCase();
  if (c.includes('transporte') || c.includes('taxi') || c.includes('ride')) return 'directions-car';
  if (c.includes('mercado') || c.includes('grocer') || c.includes('aliment')) return 'shopping-bag';
  if (c.includes('internet') || c.includes('telecom') || c.includes('celular')) return 'wifi';
  if (c.includes('saúde') || c.includes('health') || c.includes('farm')) return 'favorite';
  if (c.includes('transfer')) return 'swap-horiz';
  if (c.includes('assinatura') || c.includes('stream')) return 'autorenew';
  if (c.includes('educa') || c.includes('school')) return 'school';
  return 'receipt-long';
}

function isPixMovement(rawName: string, category?: string | null): boolean {
  const n = rawName.toLowerCase();
  const c = (category ?? '').toLowerCase();
  return n.includes('pix') || (n.includes('transferência') && c.includes('transfer'));
}

const PixDiamondSvg: React.FC<{ size: number; color: string }> = ({ size, color }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
    <Path
      d="M7.5 16.5L11 13c.55-.55 1.45-.55 2 0l3.5 3.5m-9-9L11 11c.55.55 1.45.55 2 0l3.5-3.5M12 2.5l9.5 9.5L12 21.5 2.5 12 12 2.5z"
      stroke={color}
      strokeWidth={1.9}
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </Svg>
);

export const MerchantBrandIcon: React.FC<MerchantBrandIconProps> = ({
  name,
  category,
  size = 34,
}) => {
  const { colors } = useTheme();
  const radius = Math.round(size * 0.3);
  const raw = name ?? '';

  if (isPixMovement(raw, category)) {
    const isReceived = raw.toLowerCase().includes('recebid');
    return (
      <View
        style={[
          styles.badge,
          {
            width: size,
            height: size,
            borderRadius: radius,
            backgroundColor: isReceived ? 'rgba(50,188,173,0.18)' : 'rgba(50,188,173,0.12)',
            borderColor: 'rgba(50,188,173,0.35)',
          },
        ]}
      >
        <PixDiamondSvg size={Math.round(size * 0.54)} color="#32BCAD" />
      </View>
    );
  }

  const spec = resolveBrandSpec(raw);

  if (spec) {
    return (
      <View
        style={[
          styles.badge,
          {
            width: size,
            height: size,
            borderRadius: radius,
            backgroundColor: spec.bg,
            borderColor: colors.hairline,
          },
        ]}
      >
        <Text
          style={[
            styles.label,
            {
              color: spec.fg,
              fontSize: Math.max(8, Math.round((spec.fontSize ?? 11) * (size / 34))),
            },
          ]}
          numberOfLines={1}
        >
          {spec.label}
        </Text>
      </View>
    );
  }

  return (
    <View
      style={[
        styles.badge,
        {
          width: size,
          height: size,
          borderRadius: radius,
          backgroundColor: colors.surface,
          borderColor: colors.hairline,
        },
      ]}
    >
      <ProtoUiIcon name={resolveCategoryIcon(category)} size={Math.round(size * 0.48)} color={colors.muted} />
    </View>
  );
};

const styles = StyleSheet.create({
  badge: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
  label: {
    fontFamily: 'Geist_700Bold',
    letterSpacing: -0.3,
  },
});
