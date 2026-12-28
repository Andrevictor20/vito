import React from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { styles } from '../screens/TasksScreen.styles';
import { useTheme } from '../../../context/ThemeContext';

interface TasksUndoToastProps {
  toast: { msg: string; onUndo?: () => void } | null;
  onDismiss: () => void;
}

export const TasksUndoToast: React.FC<TasksUndoToastProps> = ({ toast, onDismiss }) => {
  const { colors } = useTheme();
  if (!toast) return null;

  return (
    <View style={[styles.toast, { backgroundColor: colors.ink }]}>
      <Text style={[styles.toastText, { color: colors.bg }]}>{toast.msg}</Text>
      {toast.onUndo && (
        <TouchableOpacity
          onPress={() => {
            toast.onUndo?.();
            onDismiss();
          }}
        >
          <Text style={[styles.toastUndo, { color: colors.acc }]}>Desfazer</Text>
        </TouchableOpacity>
      )}
    </View>
  );
};
