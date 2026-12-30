import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import ts from 'typescript';

const SRC_ROOT = path.resolve(import.meta.dirname, '..');
const liveDictationPath = path.join(SRC_ROOT, 'features/chat/services/liveDictation.ts');
const chatMediaApiPath = path.join(SRC_ROOT, 'features/chat/services/chatMediaApi.ts');
const controllerPath = path.join(SRC_ROOT, 'features/chat/hooks/useChatScreenController.ts');
const voiceBarPath = path.join(SRC_ROOT, 'features/chat/components/ChatInlineVoiceBar.tsx');

const liveDictationSrc = fs.readFileSync(liveDictationPath, 'utf8');
const chatMediaApiSrc = fs.readFileSync(chatMediaApiPath, 'utf8');
const controllerSrc = fs.readFileSync(controllerPath, 'utf8');
const voiceBarSrc = fs.readFileSync(voiceBarPath, 'utf8');

function extractResolveRecordedAudioMeta(): (
  audioUri: string,
  fallbackName?: string
) => { mime: string; filename: string } {
  const match = liveDictationSrc.match(
    /export function resolveRecordedAudioMeta\([\s\S]*?\n\}/
  );
  assert.ok(match, 'resolveRecordedAudioMeta must be exported from liveDictation.ts');
  const jsSource = ts.transpileModule(match[0].replace(/^export\s+/, ''), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  }).outputText;
  // eslint-disable-next-line no-new-func
  return new Function(`${jsSource}\nreturn resolveRecordedAudioMeta;`)();
}

describe('chatAudioRecording (Lote A)', () => {
  it('resolveRecordedAudioMeta resolves webm, wav, mp3, m4a and fallback', () => {
    const resolve = extractResolveRecordedAudioMeta();

    assert.deepEqual(resolve('data:audio/webm;base64,AAA'), {
      mime: 'audio/webm',
      filename: 'audio.webm',
    });
    assert.deepEqual(resolve('file:///tmp/rec.webm', 'voz.webm'), {
      mime: 'audio/webm',
      filename: 'voz.webm',
    });
    assert.deepEqual(resolve('file:///tmp/rec.wav'), {
      mime: 'audio/wav',
      filename: 'audio.wav',
    });
    assert.deepEqual(resolve('file:///tmp/rec.mp3'), {
      mime: 'audio/mpeg',
      filename: 'audio.mp3',
    });
    assert.deepEqual(resolve('file:///tmp/rec.m4a'), {
      mime: 'audio/m4a',
      filename: 'audio.m4a',
    });
    assert.deepEqual(resolve('file:///tmp/unknown', 'custom.aac'), {
      mime: 'audio/m4a',
      filename: 'custom.aac',
    });
  });

  it('liveDictation uses SafeAudioRecorder on native and MediaRecorder on web', () => {
    const startCaptureStart = liveDictationSrc.indexOf('export async function startComposerVoiceCapture');
    const textDictationStart = liveDictationSrc.indexOf('export async function startComposerTextDictation');
    assert.ok(startCaptureStart > -1, 'startComposerVoiceCapture must exist');
    assert.ok(textDictationStart > startCaptureStart, 'startComposerTextDictation must be separated');

    const voiceCaptureBody = liveDictationSrc.slice(startCaptureStart, textDictationStart);
    assert.match(voiceCaptureBody, /getUserMedia\(\{\s*audio:\s*true\s*\}\)/);
    assert.match(voiceCaptureBody, /new MediaRecorder\(/);
    assert.match(voiceCaptureBody, /ondataavailable/);
    assert.match(voiceCaptureBody, /requestData\(\)/);
    assert.match(voiceCaptureBody, /stopMediaStreamTracks/);
    assert.match(voiceCaptureBody, /SafeAudioRecorder\.isAudioSupported\(\)/);
    assert.match(voiceCaptureBody, /SafeAudioRecorder\.startRecording\(\)/);
    assert.match(voiceCaptureBody, /SafeAudioRecorder\.stopRecording\(\)/);
    assert.doesNotMatch(voiceCaptureBody, /startChatDictationSession\(/);
  });

  it('chatMediaApi resolves audio mime/filename and converts data/blob URLs on web', () => {
    assert.match(chatMediaApiSrc, /resolveRecordedAudioMeta\(\s*audioUri,\s*filename\s*\)/);
    assert.match(chatMediaApiSrc, /fetch\(audioUri\)\.then\(\(r\) => r\.blob\(\)\)/);
  });

  it('useChatScreenController protects against double-tap and sends recorded audio directly', () => {
    assert.match(controllerSrc, /stoppingVoiceRef/);
    assert.match(controllerSrc, /await sendAudio\(result\.audioUri\)/);
    assert.match(controllerSrc, /finally\s*\{\s*setIsRecording\(false\);\s*stoppingVoiceRef\.current = false;/);
  });

  it('ChatInlineVoiceBar defaults to audio mode with Gravando áudio... and Enviar label', () => {
    assert.match(voiceBarSrc, /mode\?:\s*'audio'\s*\|\s*'dictation'/);
    assert.match(voiceBarSrc, /mode = 'audio'/);
    assert.match(voiceBarSrc, /Gravando áudio\.\.\./);
    assert.match(voiceBarSrc, /Enviar/);
  });
});
