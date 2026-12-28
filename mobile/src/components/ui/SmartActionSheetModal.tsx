import React, { useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  TouchableWithoutFeedback,
  ScrollView,
  BackHandler,
} from 'react-native';
import { styles } from './SmartActionSheetModal.styles';
import { ProtoUiIcon } from '../../icons/ProtoUiIcons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '../../context/ThemeContext';
import { hapticFeedback } from '../../theme/motion';
import { pagerSwipeLockBus } from '../../services/dataSync';
import { SmartActionItem } from '../../utils/formatting/smartActionBuilders';

export interface SmartActionSheetModalProps {
  visible: boolean;
  onClose: () => void;
  tag?: string;
  tagColor?: string;
  tagBg?: string;
  title: string;
  subtitle?: string;
  actions: SmartActionItem[];
  cancelLabel?: string;
}

export const SmartActionSheetModal: React.FC<SmartActionSheetModalProps> = ({
  visible,
  onClose,
  tag,
  tagColor,
  tagBg,
  title,
  subtitle,
  actions,
  cancelLabel = 'Voltar',
}) => {
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();

  // Garante que o gesto de voltar do Android (físico ou deslizamento de borda) feche o modal
  useEffect(() => {
    if (!visible) return;
    pagerSwipeLockBus.notify(true);

    const backSubscription = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });

    return () => {
      pagerSwipeLockBus.notify(false);
      backSubscription.remove();
    };
  }, [visible, onClose]);

  const handleActionPress = (action: SmartActionItem) => {
    hapticFeedback.selection();
    onClose();
    // Executa a ação após pequeno tick para dismiss suave
    setTimeout(() => {
      action.onPress();
    }, 60);
  };

  const handleCancel = () => {
    hapticFeedback.light();
    onClose();
  };

  // Cores dinâmicas para o tema claro / escuro
  const sheetBg = colors.surface;
  const overlayBg = isDark ? 'rgba(0, 0, 0, 0.65)' : 'rgba(0, 0, 0, 0.40)';
  const borderColor = colors.outlineVariant || (isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.08)');
  const handleColor = isDark ? 'rgba(255, 255, 255, 0.20)' : 'rgba(0, 0, 0, 0.16)';

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.modalRoot}>
        {/* Scrim / Backdrop clicável */}
        <TouchableWithoutFeedback onPress={handleCancel} accessibilityLabel="Fechar janela">
          <View style={[styles.overlay, { backgroundColor: overlayBg }]} />
        </TouchableWithoutFeedback>

        {/* Modal Container Centralizado (Design do Vito) */}
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: sheetBg,
              borderColor: borderColor,
            },
          ]}
        >
          {/* Cabeçalho Contextual */}
          <View style={styles.header}>
            <View style={styles.headerMain}>
              {tag ? (
                <View
                  style={[
                    styles.tagBadge,
                    {
                      backgroundColor:
                        tagBg ||
                        (isDark ? 'rgba(52, 211, 153, 0.14)' : 'rgba(5, 150, 105, 0.10)'),
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.tagText,
                      {
                        color:
                          tagColor ||
                          (isDark ? colors.accents.emerald : colors.accents.emeraldText),
                      },
                    ]}
                  >
                    {tag.toUpperCase()}
                  </Text>
                </View>
              ) : null}

              <Text
                style={[styles.title, { color: colors.onSurface }]}
                numberOfLines={2}
                accessibilityRole="header"
              >
                {title}
              </Text>

              {subtitle ? (
                <Text style={[styles.subtitle, { color: colors.textMuted }]} numberOfLines={2}>
                  {subtitle}
                </Text>
              ) : null}
            </View>

            <TouchableOpacity
              onPress={handleCancel}
              style={[
                styles.closeButton,
                {
                  backgroundColor: isDark ? 'rgba(255, 255, 255, 0.06)' : 'rgba(0, 0, 0, 0.05)',
                },
              ]}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              accessibilityLabel="Fechar"
              accessibilityRole="button"
            >
              <ProtoUiIcon name="close" size={18} color={colors.onSurfaceVariant} />
            </TouchableOpacity>
          </View>

          {/* Lista de Ações Inteligentes */}
          <ScrollView
            style={styles.actionsScroll}
            contentContainerStyle={styles.actionsContent}
            showsVerticalScrollIndicator={false}
            bounces={false}
          >
            {actions.map((act) => {
              const isAi = act.variant === 'ai';
              const isDestructive = act.variant === 'destructive';
              const isPrimary = act.variant === 'primary';

              let cardBg = isDark ? 'rgba(255, 255, 255, 0.03)' : 'rgba(0, 0, 0, 0.02)';
              let cardBorder = borderColor;
              let iconBg = isDark ? 'rgba(255, 255, 255, 0.07)' : 'rgba(0, 0, 0, 0.05)';
              let iconColor = colors.onSurfaceVariant;
              let titleColor = colors.onSurface;

              if (isAi) {
                cardBg = isDark ? 'rgba(52, 211, 153, 0.07)' : 'rgba(5, 150, 105, 0.05)';
                cardBorder = isDark ? 'rgba(52, 211, 153, 0.28)' : 'rgba(5, 150, 105, 0.22)';
                iconBg = isDark ? 'rgba(52, 211, 153, 0.18)' : 'rgba(5, 150, 105, 0.12)';
                iconColor = isDark ? '#34D399' : '#059669';
              } else if (isDestructive) {
                cardBg = isDark ? 'rgba(239, 68, 68, 0.06)' : 'rgba(225, 29, 72, 0.04)';
                cardBorder = isDark ? 'rgba(239, 68, 68, 0.25)' : 'rgba(225, 29, 72, 0.20)';
                iconBg = isDark ? 'rgba(239, 68, 68, 0.16)' : 'rgba(225, 29, 72, 0.10)';
                iconColor = isDark ? '#F87171' : '#E11D48';
                titleColor = isDark ? '#FCA5A5' : '#BE123C';
              } else if (isPrimary) {
                cardBg = isDark ? 'rgba(56, 189, 248, 0.06)' : 'rgba(2, 132, 199, 0.04)';
                cardBorder = isDark ? 'rgba(56, 189, 248, 0.25)' : 'rgba(2, 132, 199, 0.18)';
                iconBg = isDark ? 'rgba(56, 189, 248, 0.16)' : 'rgba(2, 132, 199, 0.10)';
                iconColor = isDark ? '#38BDF8' : '#0284C7';
              }

              return (
                <TouchableOpacity
                  key={act.id}
                  style={[
                    styles.actionCard,
                    {
                      backgroundColor: cardBg,
                      borderColor: cardBorder,
                    },
                  ]}
                  activeOpacity={0.7}
                  onPress={() => handleActionPress(act)}
                  accessibilityRole="button"
                  accessibilityLabel={`${act.title}${act.subtitle ? `, ${act.subtitle}` : ''}`}
                >
                  <View style={[styles.actionIconWrap, { backgroundColor: iconBg }]}>
                    <ProtoUiIcon
                      name={act.icon as string}
                      size={20}
                      color={iconColor}
                    />
                  </View>

                  <View style={styles.actionTextWrap}>
                    <View style={styles.actionTitleRow}>
                      <Text style={[styles.actionTitle, { color: titleColor }]}>
                        {act.title}
                      </Text>
                      {act.badge ? (
                        <View
                          style={[
                            styles.actionBadge,
                            {
                              backgroundColor: isDark
                                ? 'rgba(52, 211, 153, 0.22)'
                                : 'rgba(5, 150, 105, 0.14)',
                            },
                          ]}
                        >
                          <ProtoUiIcon
                            name="auto-awesome"
                            size={10}
                            color={isDark ? '#34D399' : '#059669'}
                            style={styles.actionBadgeIcon}
                          />
                          <Text
                            style={[
                              styles.actionBadgeText,
                              { color: isDark ? '#34D399' : '#059669' },
                            ]}
                          >
                            {act.badge}
                          </Text>
                        </View>
                      ) : null}
                    </View>

                    {act.subtitle ? (
                      <Text
                        style={[styles.actionSubtitle, { color: colors.textMuted }]}
                        numberOfLines={1}
                      >
                        {act.subtitle}
                      </Text>
                    ) : null}
                  </View>

                  <ProtoUiIcon
                    name="chevron-right"
                    size={20}
                    color={colors.onSurfaceVariant}
                    style={styles.chevron}
                  />
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* Botão de Cancelar / Voltar */}
          <TouchableOpacity
            style={[
              styles.cancelButton,
              {
                backgroundColor: isDark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(0, 0, 0, 0.04)',
                borderColor,
              },
            ]}
            activeOpacity={0.7}
            onPress={handleCancel}
            accessibilityRole="button"
            accessibilityLabel={cancelLabel}
          >
            <Text style={[styles.cancelButtonText, { color: colors.onSurface }]}>
              {cancelLabel}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
};
