import React from 'react';
import { StyleSheet, View, TouchableOpacity } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { VitoGlassSurface } from '../../../components/glass';
import { PressableScale } from '../../../theme/vitoMotion';
import { MD3Shapes } from '../../../theme/tokens';
import { useTheme } from '../../../context/ThemeContext';

interface CalendarDensitySliderProps {
  isExpanded: boolean;
  onToggleExpanded: () => void;
  onSetExpanded: (expanded: boolean) => void;
}

export const CalendarDensitySlider: React.FC<CalendarDensitySliderProps> = ({
  isExpanded,
  onToggleExpanded,
  onSetExpanded,
}) => {
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();
  // Posiciona o slider flutuante confortavelmente acima da FloatingTabBar (bottom ~26 + altura ~56 = ~82px)
  const bottomOffset = Math.max(insets.bottom + 88, 96);

  return (
    <View style={[styles.floatingContainer, { bottom: bottomOffset }]} pointerEvents="box-none">
      {/* Slider Vertical de Densidade em Liquid Glass */}
      <VitoGlassSurface variant="pill" borderRadius={16} style={styles.sliderTrack}>
        <TouchableOpacity
          style={styles.sliderHalfTop}
          onPress={() => onSetExpanded(true)}
          activeOpacity={0.8}
          accessibilityLabel="Aumentar zoom do calendário para visualização expandida"
          accessibilityRole="button"
        />

        {/* Linha vertical central do trilho */}
        <View
          style={[
            styles.sliderRail,
            { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.25)' : 'rgba(0, 0, 0, 0.2)' },
          ]}
        />

        {/* Knob / Thumb do Slider */}
        <View
          style={[
            styles.sliderThumb,
            isExpanded ? styles.thumbTop : styles.thumbBottom,
            { backgroundColor: colors.ink },
          ]}
        />

        <TouchableOpacity
          style={styles.sliderHalfBottom}
          onPress={() => onSetExpanded(false)}
          activeOpacity={0.8}
          accessibilityLabel="Diminuir zoom do calendário para visualização compacta"
          accessibilityRole="button"
        />
      </VitoGlassSurface>

      {/* Botão Flutuante de Toggle Rápido */}
      <PressableScale
        onPress={onToggleExpanded}
        accessibilityLabel={isExpanded ? 'Visualização compacta do mês' : 'Visualização expandida com eventos'}
        accessibilityRole="button"
      >
        <VitoGlassSurface variant="chip" borderRadius={22} style={styles.expandToggleFab}>
          <ProtoUiIcon
            name={isExpanded ? 'calendar-month' : 'open-in-full'}
            size={19}
            color={colors.ink}
          />
        </VitoGlassSurface>
      </PressableScale>
    </View>
  );
};

const styles = StyleSheet.create({
  floatingContainer: {
    position: 'absolute',
    right: 14,
    bottom: 24,
    alignItems: 'center',
    gap: 12,
    zIndex: 90,
  },
  sliderTrack: {
    width: 32,
    height: 110,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    overflow: 'hidden',
  },
  sliderRail: {
    position: 'absolute',
    width: 2.5,
    height: 80,
    borderRadius: 1.25,
  },
  sliderThumb: {
    position: 'absolute',
    width: 18,
    height: 18,
    borderRadius: 9,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.35,
    shadowRadius: 3,
    elevation: 4,
  },
  thumbTop: {
    top: 12,
  },
  thumbBottom: {
    bottom: 12,
  },
  sliderHalfTop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 55,
    zIndex: 10,
  },
  sliderHalfBottom: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 55,
    zIndex: 10,
  },
  expandToggleFab: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
