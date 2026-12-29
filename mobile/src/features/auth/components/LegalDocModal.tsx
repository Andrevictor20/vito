import React from 'react'
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  type TextStyle,
  type ViewStyle,
} from 'react-native'
import { VitoSheet } from '../../../components/ui/VitoSheet'
import { useTheme } from '../../../context/ThemeContext'
import { loginPalette } from '../utils/loginPalette'
import { LEGAL_DOCS, type LegalDocKind } from '../utils/legalDocs'

export { LEGAL_DOCS, type LegalDocKind, type LegalDocContent, type LegalDocSection } from '../utils/legalDocs'

export interface LegalDocModalProps {
  doc: LegalDocKind | null
  onClose: () => void
}

export const LegalDocModal: React.FC<LegalDocModalProps> = ({ doc, onClose }) => {
  const { isDark } = useTheme()
  const palette = loginPalette(isDark)
  const content = doc ? LEGAL_DOCS[doc] : null

  return (
    <VitoSheet
      visible={doc !== null}
      onClose={onClose}
      title={content?.title}
      subtitle={content?.updatedAt}
    >
      <View style={styles.content}>
        <ScrollView style={styles.scroll} showsVerticalScrollIndicator={false}>
          {content?.sections.map((sec) => (
            <View key={sec.heading} style={styles.section}>
              <Text style={[styles.secHeading, { color: palette.ink }]}>
                {sec.heading}
              </Text>
              <Text style={[styles.secBody, { color: palette.muted }]}>
                {sec.body}
              </Text>
            </View>
          ))}
        </ScrollView>

        <TouchableOpacity
          onPress={onClose}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel="Fechar documento"
          style={[styles.doneBtn, { backgroundColor: palette.btn, borderColor: palette.line }]}
        >
          <Text style={[styles.doneText, { color: palette.ink }]}>
            Fechar
          </Text>
        </TouchableOpacity>
      </View>
    </VitoSheet>
  )
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: 22,
    paddingBottom: 20,
    maxHeight: 540,
  } as ViewStyle,
  scroll: {
    marginBottom: 16,
  } as ViewStyle,
  section: {
    marginTop: 14,
  } as ViewStyle,
  secHeading: {
    fontFamily: 'Inter_500Medium',
    fontSize: 15,
    marginBottom: 4,
  } as TextStyle,
  secBody: {
    fontFamily: 'Inter_400Regular',
    fontSize: 13.5,
    lineHeight: 20,
  } as TextStyle,
  doneBtn: {
    height: 46,
    borderRadius: 23,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  } as ViewStyle,
  doneText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 14,
  } as TextStyle,
})
