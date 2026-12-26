import React from 'react';
import { Modal, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { ProtoUiIcon } from '../../../icons/ProtoUiIcons';
import { FeedPreference } from '../types/feed';

export interface FeedPreferencesSheetProps {
  visible: boolean;
  preferences: FeedPreference[];
  onClose: () => void;
  onToggleMute: (topic: string, muted: boolean) => void;
}

export function FeedPreferencesSheet({
  visible,
  preferences,
  onClose,
  onToggleMute,
}: FeedPreferencesSheetProps) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>Tópicos aprendidos</Text>
            <TouchableOpacity onPress={onClose} accessibilityLabel="Fechar">
              <ProtoUiIcon name="close" size={20} color="#18181B" />
            </TouchableOpacity>
          </View>
          <ScrollView style={styles.list}>
            {preferences.length === 0 ? (
              <Text style={styles.empty}>
                Use a barra no topo do Feed ou toque em "Menos disso" para ensinar suas preferências.
              </Text>
            ) : (
              preferences.map((pref) => (
                <View key={pref.topic} style={styles.row}>
                  <View style={styles.rowText}>
                    <Text style={styles.topic}>{pref.topic}</Text>
                    <Text style={styles.weight}>Peso: {pref.weight.toFixed(2)}x</Text>
                  </View>
                  <Switch
                    value={!pref.muted}
                    onValueChange={(enabled) => onToggleMute(pref.topic, !enabled)}
                  />
                </View>
              ))
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    maxHeight: '65%',
  },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  title: { fontSize: 17, fontWeight: '600', color: '#18181B' },
  list: { marginBottom: 8 },
  empty: { fontSize: 14, color: '#71717A', lineHeight: 20 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F4F4F5',
  },
  rowText: { flex: 1 },
  topic: { fontSize: 15, fontWeight: '500', color: '#18181B', textTransform: 'capitalize' },
  weight: { fontSize: 12, color: '#71717A', marginTop: 2 },
});
