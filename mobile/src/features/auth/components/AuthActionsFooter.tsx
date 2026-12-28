import React from 'react'
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  View,
  type TextStyle,
  type ViewStyle,
} from 'react-native'
import { GoogleIcon } from '../../../icons/GoogleBrandLogos'
import { MailIcon, WhatsAppGlyph } from '../../../icons/AppGlyphs'
import { hapticFeedback } from '../../../theme/motion'
import { PressableScale } from '../../../theme/vitoMotion'
import { useTheme } from '../../../context/ThemeContext'
import { loginPalette } from '../utils/loginPalette'
import type { LegalDocKind } from './LegalDocModal'

export interface AuthActionsFooterProps {
  onGoogle: () => void
  onWhatsApp: () => void
  onEmail: () => void
  onOpenLegal: (doc: LegalDocKind) => void
  loading?: boolean
  errorMessage?: string | null
}

/**
 * Rodape de autenticacao v5 (#s-login .lg-auth):
 * - CTA primario pill: "Continuar com Google"
 * - Linha secundaria: "WhatsApp" + "E-mail"
 * - Aviso legal clicavel: Termos de Uso e Politica de Privacidade ("Uso a partir de 13 anos.")
 */
export const AuthActionsFooter: React.FC<AuthActionsFooterProps> = ({
  onGoogle,
  onWhatsApp,
  onEmail,
  onOpenLegal,
  loading = false,
  errorMessage = null,
}) => {
  const { isDark } = useTheme()
  const palette = loginPalette(isDark)

  return (
    <View style={styles.authFooter}>
      {errorMessage ? (
        <View
          testID="lg-auth-error"
          style={[
            styles.errorBanner,
            {
              backgroundColor: isDark ? 'rgba(248, 113, 113, 0.14)' : 'rgba(220, 38, 38, 0.08)',
              borderColor: isDark ? 'rgba(248, 113, 113, 0.36)' : 'rgba(220, 38, 38, 0.24)',
            },
          ]}
        >
          <Text
            style={[styles.errorText, { color: isDark ? '#FCA5A5' : '#B91C1C' }]}
            accessibilityLiveRegion="polite"
          >
            {errorMessage}
          </Text>
        </View>
      ) : null}
      <PressableScale
        testID="lg-google"
        onPress={() => {
          void hapticFeedback.light()
          onGoogle()
        }}
        disabled={loading}
        accessibilityRole="button"
        accessibilityLabel="Continuar com Google"
        style={[
          styles.primaryBtn,
          {
            backgroundColor: palette.ink,
            opacity: loading ? 0.6 : 1,
          },
        ]}
      >
        {loading ? (
          <ActivityIndicator size="small" color={palette.bg} />
        ) : (
          <View style={styles.googleBadge}>
            <GoogleIcon size={15} />
          </View>
        )}
        <Text style={[styles.primaryBtnText, { color: palette.bg }]}>
          Continuar com Google
        </Text>
      </PressableScale>

      <View style={styles.secRow}>
        <PressableScale
          testID="lg-wa"
          onPress={() => {
            void hapticFeedback.light()
            onWhatsApp()
          }}
          disabled={loading}
          accessibilityRole="button"
          accessibilityLabel="Entrar com WhatsApp"
          containerStyle={styles.secBtnWrap}
          style={styles.secBtnInner}
        >
          <View
            style={[
              styles.secBtn,
              { backgroundColor: palette.bg, borderColor: palette.line },
            ]}
          >
            <WhatsAppGlyph color={palette.wa} size={18} />
            <Text style={[styles.secBtnText, { color: palette.ink }]} numberOfLines={1}>
              WhatsApp
            </Text>
          </View>
        </PressableScale>

        <PressableScale
          testID="lg-mail"
          onPress={() => {
            void hapticFeedback.light()
            onEmail()
          }}
          disabled={loading}
          accessibilityRole="button"
          accessibilityLabel="Entrar com E-mail"
          containerStyle={styles.secBtnWrap}
          style={styles.secBtnInner}
        >
          <View
            style={[
              styles.secBtn,
              { backgroundColor: palette.bg, borderColor: palette.line },
            ]}
          >
            <MailIcon color={palette.ink} size={18} />
            <Text style={[styles.secBtnText, { color: palette.ink }]} numberOfLines={1}>
              E-mail
            </Text>
          </View>
        </PressableScale>
      </View>

      <Text style={[styles.legalText, { color: palette.muted }]}>
        Ao continuar, você concorda com os{' '}
        <Text
          onPress={() => onOpenLegal('terms')}
          accessibilityRole="link"
          style={[styles.legalLink, { color: palette.ink }]}
        >
          Termos de Uso
        </Text>
        {' '}e a{' '}
        <Text
          onPress={() => onOpenLegal('priv')}
          accessibilityRole="link"
          style={[styles.legalLink, { color: palette.ink }]}
        >
          Política de Privacidade
        </Text>
        . Uso a partir de 13 anos.
      </Text>
    </View>
  )
}

const styles = StyleSheet.create({
  authFooter: {
    paddingHorizontal: 22,
    paddingTop: 8,
    paddingBottom: 6,
    gap: 10,
  } as ViewStyle,
  errorBanner: {
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 8,
  } as ViewStyle,
  errorText: {
    fontFamily: 'Geist_500Medium',
    fontSize: 12.5,
    lineHeight: 17,
    textAlign: 'center',
  } as TextStyle,
  primaryBtn: {
    width: '100%',
    height: 52,
    borderRadius: 999,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  } as ViewStyle,
  googleBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#ffffff',
    alignItems: 'center',
    justifyContent: 'center',
  } as ViewStyle,
  primaryBtnText: {
    fontFamily: 'Geist_600SemiBold',
    fontSize: 15,
    letterSpacing: -0.15,
  } as TextStyle,
  secRow: {
    flexDirection: 'row',
    gap: 10,
  } as ViewStyle,
  secBtnWrap: {
    flex: 1,
    minWidth: 0,
  } as ViewStyle,
  secBtnInner: {
    width: '100%',
  } as ViewStyle,
  secBtn: {
    width: '100%',
    height: 48,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  } as ViewStyle,
  secBtnText: {
    fontFamily: 'Geist_500Medium',
    fontSize: 14,
  } as TextStyle,
  legalText: {
    textAlign: 'center',
    fontFamily: 'Geist_400Regular',
    fontSize: 11.5,
    lineHeight: 16,
    marginTop: 4,
  } as TextStyle,
  legalLink: {
    fontFamily: 'Geist_600SemiBold',
    textDecorationLine: 'underline',
  } as TextStyle,
})
