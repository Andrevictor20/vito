import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { useTheme } from '../../../context/ThemeContext';
import { hapticFeedback } from '../../../theme/motion';
import { voiceFullscreenStyles as styles } from './voiceFullscreenStyles';

interface VoiceFullscreenControlsProps {
  isMuted: boolean;
  onToggleMute: () => void;
  onClose: () => void;
  onSwitchToText: () => void;
}

export const VoiceFullscreenControls: React.FC<VoiceFullscreenControlsProps> = ({
  isMuted,
  onToggleMute,
  onClose,
  onSwitchToText,
}) => {
  const { colors } = useTheme();

  return (
    <View style={styles.vctl}>
      {/* Botão Mudo */}
      <View style={styles.vbCol}>
        <View
          style={[
            styles.vbCircle,
            {
              borderRadius: 29,
              borderWidth: 1,
              borderColor: isMuted ? colors.ink : colors.line,
              backgroundColor: isMuted ? colors.ink : colors.bg,
            },
          ]}
        >
          <TouchableOpacity
            style={{ flex: 1, width: '100%', alignItems: 'center', justifyContent: 'center' }}
            onPress={() => {
              void hapticFeedback.selection();
              onToggleMute();
            }}
            activeOpacity={0.7}
            accessibilityLabel={isMuted ? 'Ativar microfone' : 'Desativar microfone'}
          >
            <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
              {isMuted ? (
                <Path
                  d="M1 1l22 22M9 9v3a3 3 0 0 0 5.12 2.12M15 9.34V4a3 3 0 0 0-5.94-.6M19 10v2a7 7 0 0 1-.5 2.6M12 19v4M8 23h8"
                  stroke={colors.bg}
                  strokeWidth={2.2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ) : (
                <>
                  <Rect x={9} y={2} width={6} height={12} rx={3} stroke={colors.ink} strokeWidth={2.2} />
                  <Path d="M5 10a7 7 0 0 0 14 0M12 18v4M8 22h8" stroke={colors.ink} strokeWidth={2.2} strokeLinecap="round" />
                </>
              )}
            </Svg>
          </TouchableOpacity>
        </View>
        <Text style={[styles.vbLabel, { color: colors.muted }]}>
          {isMuted ? 'Mudo' : 'Microfone'}
        </Text>
      </View>

      {/* Botão Encerrar */}
      <View style={styles.vbCol}>
        <TouchableOpacity
          style={styles.vbEndCircle}
          onPress={() => {
            void hapticFeedback.medium();
            onClose();
          }}
          activeOpacity={0.8}
          accessibilityLabel="Encerrar conversa por voz"
        >
          <Svg width={28} height={28} viewBox="0 0 24 24" fill="none">
            <Path
              d="M6 6l12 12M18 6L6 18"
              stroke={colors.onPrimary}
              strokeWidth={2.8}
              strokeLinecap="round"
            />
          </Svg>
        </TouchableOpacity>
        <Text style={[styles.vbLabel, { color: colors.red, fontWeight: '700' }]}>
          Encerrar
        </Text>
      </View>

      {/* Botão Texto */}
      <View style={styles.vbCol}>
        <View
          style={[
            styles.vbCircle,
            {
              borderRadius: 29,
              borderWidth: 1,
              borderColor: colors.line,
              backgroundColor: colors.bg,
            },
          ]}
        >
          <TouchableOpacity
            style={{ flex: 1, width: '100%', alignItems: 'center', justifyContent: 'center' }}
            onPress={() => {
              void hapticFeedback.light();
              onSwitchToText();
            }}
            activeOpacity={0.7}
            accessibilityLabel="Voltar para digitação de texto"
          >
            <Svg width={22} height={22} viewBox="0 0 24 24" fill="none">
              <Rect x={2} y={5} width={20} height={14} rx={3} stroke={colors.ink} strokeWidth={2.2} />
              <Path
                d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 15h10"
                stroke={colors.ink}
                strokeWidth={2.2}
                strokeLinecap="round"
              />
            </Svg>
          </TouchableOpacity>
        </View>
        <Text style={[styles.vbLabel, { color: colors.muted }]}>Texto</Text>
      </View>
    </View>
  );
};
