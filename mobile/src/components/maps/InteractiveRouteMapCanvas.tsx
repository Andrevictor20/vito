import React from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { WebView } from 'react-native-webview';

export interface InteractiveRouteMapCanvasProps {
  html: string;
  height: number;
}

export const InteractiveRouteMapCanvas: React.FC<InteractiveRouteMapCanvasProps> = ({
  html,
  height,
}) => {
  if (Platform.OS === 'web') {
    return (
      <View style={[styles.webview, { height, overflow: 'hidden' }]}>
        {React.createElement('iframe', {
          srcDoc: html,
          title: 'Mapa da rota',
          sandbox: 'allow-scripts allow-same-origin',
          style: {
            width: '100%',
            height: '100%',
            border: 'none',
            display: 'block',
          },
        })}
      </View>
    );
  }
  return (
    <WebView
      originWhitelist={['*']}
      source={{ html }}
      style={[styles.webview, { height }]}
      javaScriptEnabled
      domStorageEnabled
      nestedScrollEnabled
      scrollEnabled={false}
      showsHorizontalScrollIndicator={false}
      showsVerticalScrollIndicator={false}
    />
  );
};

const styles = StyleSheet.create({
  webview: {
    width: '100%',
    backgroundColor: 'transparent',
  },
});
