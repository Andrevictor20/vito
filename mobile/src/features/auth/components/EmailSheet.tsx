import React, { useCallback, useEffect, useState } from 'react'
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TextInput as RNTextInput,
  TouchableOpacity,
  View,
  type StyleProp,
  type ViewStyle,
  type TextStyle,
} from 'react-native'
import { VitoSheet } from '../../../components/ui/VitoSheet'
import { PressableScale } from '../../../theme/vitoMotion'
import { useTheme } from '../../../context/ThemeContext'
import { loginPalette } from '../utils/loginPalette'
import { EyeIcon } from '../../../icons/AppGlyphs'
import { normalizeEmail, validateEmailAuth } from '../utils/emailAuth'

export type EmailSheetMode = 'login' | 'register'

export interface EmailSheetProps {
  visible: boolean
  mode?: EmailSheetMode
  onClose: () => void
  onLogin: (email: string, password: string) => void
  onRegister?: (name: string, email: string, password: string) => void
  onForgotPassword?: (email: string) => void
  onSwitchMode?: (mode: EmailSheetMode) => void
  isLoading?: boolean
  error?: string | null
  style?: StyleProp<ViewStyle>
}

const INPUT_HEIGHT = 54
const CTA_HEIGHT = 52

/**
 * Bottom sheet de login e criacao de conta por e-mail v5 (#s-login):
 * - Modos 'login' ("Entrar com e-mail") e 'register' ("Criar conta com e-mail")
 * - Botao "Esqueci minha senha" no modo login com validacao e confirmacao inline
 */
export const EmailSheet: React.FC<EmailSheetProps> = ({
  visible,
  mode = 'login',
  onClose,
  onLogin,
  onRegister,
  onForgotPassword,
  onSwitchMode,
  isLoading = false,
  error = null,
  style,
}) => {
  const { isDark } = useTheme()
  const palette = loginPalette(isDark)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [localError, setLocalError] = useState<string | null>(null)
  const [infoMsg, setInfoMsg] = useState<string | null>(null)

  const isRegister = mode === 'register'

  useEffect(() => {
    setLocalError(null)
    setInfoMsg(null)
  }, [mode, visible])

  const handleSubmit = useCallback(() => {
    setInfoMsg(null)
    const validationErr = validateEmailAuth({
      email,
      password,
      name,
      isRegister,
    })
    if (validationErr) {
      setLocalError(validationErr)
      return
    }
    setLocalError(null)
    const normalizedEmail = normalizeEmail(email)
    if (isRegister) {
      if (onRegister) {
        onRegister(name.trim(), normalizedEmail, password)
      } else {
        onLogin(normalizedEmail, password)
      }
    } else {
      onLogin(normalizedEmail, password)
    }
  }, [email, password, name, isRegister, onRegister, onLogin])

  const handleForgotPassword = useCallback(() => {
    const clean = normalizeEmail(email)
    if (!clean || !clean.includes('@') || !clean.includes('.')) {
      setInfoMsg(null)
      setLocalError('Informe seu e-mail acima para receber o link de recuperação.')
      return
    }
    setLocalError(null)
    setInfoMsg(`Link de recuperação enviado por e-mail para ${clean}.`)
    onForgotPassword?.(clean)
  }, [email, onForgotPassword])

  const handleTogglePassword = useCallback(() => {
    setShowPassword((prev) => !prev)
  }, [])

  const handleToggleMode = useCallback(() => {
    setLocalError(null)
    setInfoMsg(null)
    onSwitchMode?.(isRegister ? 'login' : 'register')
  }, [isRegister, onSwitchMode])

  const displayedError = localError || error

  return (
    <VitoSheet
      visible={visible}
      onClose={onClose}
      title={isRegister ? 'Criar conta' : 'Entrar com e-mail'}
      subtitle={
        isRegister
          ? 'Comece em segundos com sua conta Vito'
          : 'Acesse sua agenda, tarefas, finanças e bots'
      }
    >
      <View style={[styles.formWrap, style]}>

          {isRegister ? (
            <View style={styles.inpWrap}>
              <RNTextInput
                placeholder="Seu nome"
                placeholderTextColor={palette.muted}
                value={name}
                onChangeText={(v) => {
                  setName(v)
                  if (localError) setLocalError(null)
                }}
                autoCapitalize="words"
                autoComplete="name"
                accessibilityLabel="Seu nome"
                style={[
                  styles.input,
                  {
                    borderColor: palette.line,
                    backgroundColor: palette.bg,
                    color: palette.ink,
                  },
                ]}
              />
            </View>
          ) : null}

          <View style={styles.inpWrap}>
            <RNTextInput
              placeholder="E-mail"
              placeholderTextColor={palette.muted}
              value={email}
              onChangeText={(v) => {
                setEmail(v)
                if (localError) setLocalError(null)
                if (infoMsg) setInfoMsg(null)
              }}
              autoCapitalize="none"
              keyboardType="email-address"
              autoComplete="email"
              accessibilityLabel="E-mail"
              style={[
                styles.input,
                {
                  borderColor: palette.line,
                  backgroundColor: palette.surf,
                  color: palette.ink,
                },
              ]}
            />
          </View>

          <View style={styles.inpWrap}>
            <RNTextInput
              placeholder={isRegister ? 'Criar senha (mín. 8 caracteres, letra e número)' : 'Senha'}
              placeholderTextColor={palette.muted}
              value={password}
              onChangeText={(v) => {
                setPassword(v)
                if (localError) setLocalError(null)
              }}
              secureTextEntry={!showPassword}
              autoComplete={isRegister ? 'new-password' : 'current-password'}
              accessibilityLabel="Senha"
              style={[
                styles.input,
                {
                  borderColor: palette.line,
                  backgroundColor: palette.surf,
                  color: palette.ink,
                  paddingRight: 48,
                },
              ]}
            />
            <TouchableOpacity
              onPress={handleTogglePassword}
              style={styles.eyeBtn}
              accessibilityRole="button"
              accessibilityLabel={
                showPassword ? 'Ocultar senha' : 'Mostrar senha'
              }
            >
              <EyeIcon color={palette.muted} />
            </TouchableOpacity>
          </View>

          {displayedError ? (
            <Text style={[styles.feedbackText, { color: palette.red }]}>
              {displayedError}
            </Text>
          ) : null}

          {infoMsg ? (
            <Text style={[styles.feedbackText, { color: palette.acc }]}>
              {infoMsg}
            </Text>
          ) : null}

          <PressableScale
            onPress={handleSubmit}
            disabled={isLoading}
            accessibilityRole="button"
            accessibilityLabel={isRegister ? 'Criar conta' : 'Entrar'}
            style={[styles.cta, { backgroundColor: palette.ink }]}
          >
            {isLoading ? (
              <ActivityIndicator size="small" color={palette.bg} />
            ) : (
              <Text style={[styles.ctaText, { color: palette.bg }]}>
                {isRegister ? 'Criar conta' : 'Entrar'}
              </Text>
            )}
          </PressableScale>

          <View style={styles.footerLinks}>
            {onSwitchMode ? (
              <TouchableOpacity
                onPress={handleToggleMode}
                activeOpacity={0.75}
                style={styles.switchModeBtn}
                accessibilityRole="button"
                accessibilityLabel={
                  isRegister
                    ? 'Já tem uma conta? Entrar'
                    : 'Não tem conta? Criar conta'
                }
              >
                <Text style={[styles.switchModeText, { color: palette.ink }]}>
                  {isRegister
                    ? 'Já tem uma conta? Entrar'
                    : 'Não tem conta? Criar conta'}
                </Text>
              </TouchableOpacity>
            ) : null}

            {!isRegister && onForgotPassword ? (
              <TouchableOpacity
                testID="lg-forgot"
                onPress={handleForgotPassword}
                activeOpacity={0.75}
                style={styles.forgotWrap}
                accessibilityRole="button"
                accessibilityLabel="Esqueci minha senha"
              >
                <Text style={[styles.forgotText, { color: palette.muted }]}>
                  Esqueci minha senha
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>
      </View>
    </VitoSheet>
  )
}

const styles = StyleSheet.create({
  formWrap: {
    marginTop: 14,
  } as ViewStyle,
  inpWrap: {
    position: 'relative',
    marginBottom: 10,
  } as ViewStyle,
  input: {
    width: '100%',
    height: INPUT_HEIGHT,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 14,
    fontFamily: 'Geist_400Regular',
    fontSize: 15,
  } as TextStyle,
  eyeBtn: {
    position: 'absolute',
    right: 6,
    top: 7,
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  } as ViewStyle,
  feedbackText: {
    fontFamily: 'Geist_500Medium',
    fontSize: 12.5,
    marginBottom: 8,
  } as TextStyle,
  cta: {
    width: '100%',
    height: CTA_HEIGHT,
    borderRadius: CTA_HEIGHT / 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  } as ViewStyle,
  ctaText: {
    fontFamily: 'Geist_600SemiBold',
    fontSize: 15.5,
  } as TextStyle,
  footerLinks: {
    alignItems: 'center',
    marginTop: 12,
    gap: 6,
  } as ViewStyle,
  switchModeBtn: {
    paddingVertical: 4,
  } as ViewStyle,
  switchModeText: {
    fontFamily: 'Geist_600SemiBold',
    fontSize: 14,
  } as TextStyle,
  forgotWrap: {
    alignItems: 'center',
    paddingVertical: 4,
  } as ViewStyle,
  forgotText: {
    fontFamily: 'Geist_500Medium',
    fontSize: 13.5,
  } as TextStyle,
})
