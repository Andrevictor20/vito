import React, { useCallback } from 'react'
import {
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native'
import { DEMO_SCENES } from './demoScenes'
import { useDemoLoop, DemoLoopState } from './useDemoLoop'
import { DemoExchange } from './DemoExchange'
import { useTheme } from '../../../context/ThemeContext'
import { loginPalette } from '../utils/loginPalette'

export interface DemoStageProps {
  onAdvance: () => void
  style?: StyleProp<ViewStyle>
  state?: DemoLoopState
  advanceScene?: () => void
  reduceMotion?: boolean
}

/**
 * Palco central (.lg-stage) do Login v6:
 * - Exibe apenas 1 troca ativa posicionada na base do palco (zero histórico empilhado)
 * - Exibe exatamente 4 dots sincronizados (.lg-dots-bar) abaixo do feed
 */
export const DemoStage: React.FC<DemoStageProps> = ({
  onAdvance,
  style,
  state: externalState,
  advanceScene: externalAdvance,
  reduceMotion: externalReduceMotion,
}) => {
  const { isDark } = useTheme()
  const palette = loginPalette(isDark)
  const internalLoop = useDemoLoop()
  const state = externalState ?? internalLoop.state
  const advanceScene = externalAdvance ?? internalLoop.advanceScene
  const reduceMotion = externalReduceMotion ?? internalLoop.reduceMotion

  const currentScene = DEMO_SCENES[state.sceneIndex]

  const handlePress = useCallback(() => {
    advanceScene()
    onAdvance()
  }, [advanceScene, onAdvance])

  return (
    <View
      testID="lg-stage"
      style={[styles.stage, style]}
      accessible
      accessibilityRole="button"
      accessibilityLabel="Demonstração interativa: toque para ver o próximo exemplo"
      onStartShouldSetResponder={() => true}
      onResponderGrant={handlePress}
    >
      <View style={styles.feed}>
        <View style={styles.inner}>
          {reduceMotion ? (
            <DemoExchange
              key={`static-cur-${currentScene.id}`}
              scene={currentScene}
              phase="showing-card"
              userTyped={currentScene.userText}
              userComplete
              vitoVisible
              cardVisible
              dotsVisible={false}
              reduceMotion
            />
          ) : (
            <DemoExchange
              key={`current-${currentScene.id}`}
              scene={currentScene}
              phase={state.phase}
              userTyped={state.userTyped}
              userComplete={state.userComplete}
              vitoVisible={state.vitoVisible}
              cardVisible={state.cardVisible}
              dotsVisible={state.dotsVisible}
              reduceMotion={reduceMotion}
            />
          )}
        </View>
      </View>

      <View style={styles.dotsBar} accessibilityElementsHidden>
        {DEMO_SCENES.map((sc, idx) => {
          const isActive = idx === state.sceneIndex
          return (
            <View
              key={sc.id}
              style={[
                styles.dot,
                {
                  width: isActive ? 18 : 6,
                  backgroundColor: isActive ? palette.ink : palette.line,
                },
              ]}
            />
          )
        })}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  stage: {
    flex: 1,
    minHeight: 0,
    paddingHorizontal: 20,
    paddingTop: 4,
    paddingBottom: 6,
    justifyContent: 'flex-end',
  } as ViewStyle,
  feed: {
    flex: 1,
    minHeight: 190,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  } as ViewStyle,
  inner: {
    width: '100%',
    paddingBottom: 12,
  } as ViewStyle,
  dotsBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 8,
    marginBottom: 2,
  } as ViewStyle,
  dot: {
    height: 6,
    borderRadius: 3,
  } as ViewStyle,
})
