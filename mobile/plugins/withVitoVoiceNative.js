const fs = require('fs');
const path = require('path');
const {
  withAndroidManifest,
  withDangerousMod,
  withMainApplication,
} = require('@expo/config-plugins');

function copyDirRecursive(src, dest) {
  if (!fs.existsSync(src)) return;
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function withVitoVoiceNative(config) {
  config = withDangerousMod(config, [
    'android',
    async (mod) => {
      const projectRoot = mod.modRequest.projectRoot;
      const platformRoot = mod.modRequest.platformProjectRoot;
      const pluginAssets = path.join(projectRoot, 'plugins', 'android-voice');

      copyDirRecursive(
        path.join(pluginAssets, 'java'),
        path.join(platformRoot, 'app', 'src', 'main', 'java')
      );
      copyDirRecursive(
        path.join(pluginAssets, 'res'),
        path.join(platformRoot, 'app', 'src', 'main', 'res')
      );
      return mod;
    },
  ]);

  config = withMainApplication(config, (mod) => {
    const pkgCall = 'add(com.andrevmp.vito.bridge.VitoVoicePackage())';
    if (!mod.modResults.contents.includes('VitoVoicePackage')) {
      mod.modResults.contents = mod.modResults.contents.replace(
        /PackageList\(this\)\.packages\.apply\s*\{/,
        (match) => `${match}\n              ${pkgCall}`
      );
    }
    return mod;
  });

  config = withAndroidManifest(config, (mod) => {
    const app = mod.modResults.manifest.application?.[0];
    if (!app) return mod;

    app.service = app.service || [];
    app.activity = app.activity || [];

    const hasService = (name) =>
      app.service.some((s) => s.$?.['android:name'] === name);
    const hasActivity = (name) =>
      app.activity.some((a) => a.$?.['android:name'] === name);

    if (!hasService('.assistant.VitoRecognitionService')) {
      app.service.push({
        $: {
          'android:name': '.assistant.VitoRecognitionService',
          'android:label': 'Reconhecimento de Voz Vito',
          'android:permission': 'android.permission.BIND_RECOGNITION_SERVICE',
          'android:exported': 'true',
        },
        'meta-data': [
          {
            $: {
              'android:name': 'android.speech',
              'android:resource': '@xml/vito_recognition_service',
            },
          },
        ],
        'intent-filter': [
          {
            action: [{ $: { 'android:name': 'android.speech.RecognitionService' } }],
            category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }],
          },
        ],
      });
    }

    if (!hasService('.assistant.VitoVoiceInteractionService')) {
      app.service.push({
        $: {
          'android:name': '.assistant.VitoVoiceInteractionService',
          'android:label': 'Vito AI',
          'android:permission': 'android.permission.BIND_VOICE_INTERACTION',
          'android:exported': 'true',
        },
        'meta-data': [
          {
            $: {
              'android:name': 'android.voice_interaction',
              'android:resource': '@xml/vito_interaction_service',
            },
          },
        ],
        'intent-filter': [
          {
            action: [{ $: { 'android:name': 'android.service.voice.VoiceInteractionService' } }],
          },
        ],
      });
    }

    if (!hasService('.assistant.VitoVoiceInteractionSessionService')) {
      app.service.push({
        $: {
          'android:name': '.assistant.VitoVoiceInteractionSessionService',
          'android:permission': 'android.permission.BIND_VOICE_INTERACTION',
          'android:exported': 'true',
        },
      });
    }

    if (!hasActivity('.VitoOverlayActivity')) {
      app.activity.push({
        $: {
          'android:name': '.VitoOverlayActivity',
          'android:configChanges':
            'keyboard|keyboardHidden|orientation|screenSize|screenLayout|uiMode|smallestScreenSize|assetsPaths',
          'android:windowSoftInputMode': 'adjustPan',
          'android:theme': '@style/Theme.App.Translucent',
          'android:excludeFromRecents': 'true',
          'android:launchMode': 'singleTask',
          'android:taskAffinity': 'com.andrevmp.vito.overlay',
          'android:exported': 'true',
        },
        'intent-filter': [
          {
            action: [
              { $: { 'android:name': 'android.intent.action.ASSIST' } },
              { $: { 'android:name': 'android.intent.action.VOICE_COMMAND' } },
              { $: { 'android:name': 'android.speech.action.WEB_SEARCH' } },
            ],
            category: [{ $: { 'android:name': 'android.intent.category.DEFAULT' } }],
          },
        ],
      });
    }

    return mod;
  });

  return config;
}

module.exports = withVitoVoiceNative;
