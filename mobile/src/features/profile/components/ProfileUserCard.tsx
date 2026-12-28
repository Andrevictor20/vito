import React from 'react';
import { StyleSheet, View, Text, TouchableOpacity } from 'react-native';
import { tokens, v6Radii } from '../../../theme/tokens';
import { useTheme } from '../../../context/ThemeContext';
import { formatPhoneNumber } from '../../../utils/formatting/phoneFormat';

interface ProfileUserCardProps {
  name: string;
  email: string;
  phone?: string;
  onEditPhone?: () => void;
  quotaPercentage?: number;
}

export const ProfileUserCard: React.FC<ProfileUserCardProps> = ({
  name,
  email,
  phone,
  onEditPhone,
}) => {
  const { colors } = useTheme();
  const initials = (name || 'U')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((n) => n[0])
    .join('')
    .toUpperCase() || 'U';

  const hasPhone = Boolean(phone && phone.trim());

  return (
    <View style={[styles.pf, { backgroundColor: colors.surfaceContainerLow }]}>
      <View style={[styles.av, { backgroundColor: colors.ink }]}>
        <Text style={[styles.avText, { color: colors.bg }]}>
          {initials || 'U'}
        </Text>
      </View>

      <View style={styles.infoCol}>
        <Text style={[styles.name, { color: colors.ink }]} numberOfLines={1}>
          {name}
        </Text>

        <Text style={[styles.email, { color: colors.muted }]} numberOfLines={1}>
          {email}
        </Text>

        {onEditPhone ? (
          <TouchableOpacity
            style={[
              styles.phn,
              { backgroundColor: hasPhone ? colors.greenBg : colors.surfaceContainerHigh },
            ]}
            onPress={onEditPhone}
            activeOpacity={0.7}
            accessibilityLabel="Editar ou confirmar telefone"
          >
            <View
              style={[
                styles.statusDot,
                { backgroundColor: hasPhone ? colors.acc : colors.muted },
              ]}
            />
            <Text style={[styles.phnText, { color: hasPhone ? colors.acc : colors.muted }]}>
              {hasPhone ? formatPhoneNumber(phone as string) : 'Confirmar telefone'}
            </Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  pf: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    borderRadius: v6Radii.lg,
    paddingHorizontal: 16,
    paddingVertical: 16,
  },
  av: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avText: {
    fontSize: 15,
    fontFamily: 'Geist_600SemiBold',
    fontWeight: '600',
  },
  infoCol: {
    flex: 1,
    justifyContent: 'center',
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  name: {
    fontSize: 18,
    fontFamily: 'Geist_500Medium',
    fontWeight: '500',
    letterSpacing: -0.35,
  },
  email: {
    fontFamily: 'Geist',
    fontSize: 13.5,
    marginTop: 2,
  },
  phn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    marginTop: 8,
    borderRadius: v6Radii.pill,
    paddingVertical: 4,
    paddingHorizontal: 10,
  },
  statusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  phnText: {
    fontSize: 12,
    fontWeight: '500',
    fontFamily: tokens.typography.family.medium,
  },
});
