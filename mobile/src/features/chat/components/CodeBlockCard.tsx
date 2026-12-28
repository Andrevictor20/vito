import React, { useState } from 'react';
import { StyleSheet, View, Text, ScrollView, TouchableOpacity } from 'react-native';
import { copyToClipboard } from '../../../utils/device/clipboard';
import { useTheme } from '../../../context/ThemeContext';

export const CodeBlockCard: React.FC<{
  code: string;
  language: string;
  isDark: boolean;
  textColor: string;
}> = ({ code, language, isDark, textColor }) => {
  const { colors } = useTheme();
  const [copied, setCopied] = useState(false);
  const bg = colors.surf;
  const border = colors.hairline;
  const muted = colors.muted;

  return (
    <View style={[styles.codeBlock, { backgroundColor: bg, borderColor: border }]}>
      <View style={[styles.header, { borderBottomColor: border }]}>
        <Text style={[styles.langLabel, { color: muted }]}>
          {language || 'código'}
        </Text>
        <TouchableOpacity
          onPress={() => {
            void copyToClipboard(code).then((ok) => {
              if (ok) {
                setCopied(true);
                setTimeout(() => setCopied(false), 1800);
              }
            });
          }}
          accessibilityRole="button"
          accessibilityLabel="Copiar bloco de código"
        >
          <Text style={[styles.copyLabel, { color: copied ? colors.acc : muted }]}>
            {copied ? '✓ Copiado' : 'Copiar'}
          </Text>
        </TouchableOpacity>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        <Text style={[styles.codeBlockText, { color: textColor }]}>{code}</Text>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  codeBlock: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 0,
    marginVertical: 6,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  langLabel: {
    fontSize: 11,
    fontFamily: 'Geist_500Medium',
    textTransform: 'uppercase',
  },
  copyLabel: {
    fontSize: 11,
    fontFamily: 'Geist_600SemiBold',
  },
  scrollContent: {
    padding: 12,
  },
  codeBlockText: {
    fontFamily: 'monospace',
    fontSize: 13.5,
    lineHeight: 20,
  },
});
