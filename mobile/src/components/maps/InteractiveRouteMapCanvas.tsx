import React from 'react';
import { StyleSheet } from 'react-native';
import { WebView } from 'react-native-webview';

export interface InteractiveRouteMapCanvasProps {
  html: string;
  height: number;
}

export const InteractiveRouteMapCanvas: React.FC<InteractiveRouteMapCanvasProps> = ({
  html,
  height,
}) => (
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

const styles = StyleSheet.create({
  webview: {
    width: '100%',
    backgroundColor: 'transparent',
  },
});
