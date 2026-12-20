import { Alert, Platform } from 'react-native';

export const MAX_CHAT_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

export interface ChatFileAttachment {
  uri: string;
  name: string;
  mime: string;
  size?: number;
  base64?: string;
  kind: 'image' | 'file';
}

interface DocumentPickerAssetLike {
  uri: string;
  name?: string;
  mimeType?: string;
  size?: number;
}

interface DocumentPickerModuleLike {
  getDocumentAsync: (options: {
    type?: string | string[];
    copyToCacheDirectory?: boolean;
    multiple?: boolean;
  }) => Promise<{ canceled: boolean; assets?: DocumentPickerAssetLike[] }>;
}

let DocumentPickerModule: DocumentPickerModuleLike | null = null;
try {
  // Carregamento defensivo para compatibilidade OTA em APKs antigos sem o módulo nativo
  DocumentPickerModule = require('expo-document-picker') as DocumentPickerModuleLike;
} catch {
  DocumentPickerModule = null;
}

async function readUriAsBase64(uri: string): Promise<string | undefined> {
  try {
    const response = await fetch(uri);
    const blob = await response.blob();
    return await new Promise<string | undefined>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        const res = typeof reader.result === 'string' ? reader.result : '';
        const commaIdx = res.indexOf(',');
        resolve(commaIdx >= 0 ? res.slice(commaIdx + 1) : res || undefined);
      };
      reader.onerror = () => resolve(undefined);
      reader.readAsDataURL(blob);
    });
  } catch {
    return undefined;
  }
}

function inferKindFromMime(mime: string, name: string): 'image' | 'file' {
  const m = mime.toLowerCase();
  if (m.startsWith('image/')) return 'image';
  const lower = name.toLowerCase();
  if (/\.(png|jpe?g|webp|gif|heic)$/.test(lower)) return 'image';
  return 'file';
}

function inferMimeFromName(name: string, rawMime?: string): string {
  if (rawMime && rawMime !== 'application/octet-stream') return rawMime;
  const lower = name.toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.csv')) return 'text/csv';
  if (lower.endsWith('.txt')) return 'text/plain';
  if (lower.endsWith('.md')) return 'text/markdown';
  if (lower.endsWith('.json')) return 'application/json';
  if (lower.endsWith('.docx')) {
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  }
  if (lower.endsWith('.doc')) return 'application/msword';
  if (lower.endsWith('.xlsx')) {
    return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  }
  if (lower.endsWith('.xls')) return 'application/vnd.ms-excel';
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  return rawMime || 'application/octet-stream';
}

async function pickFileOnWeb(): Promise<ChatFileAttachment | null> {
  if (typeof document === 'undefined') return null;
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.pdf,.csv,.txt,.md,.json,.doc,.docx,.xls,.xlsx,image/*';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) {
        resolve(null);
        return;
      }
      if (file.size > MAX_CHAT_FILE_BYTES) {
        Alert.alert('Arquivo muito grande', 'O limite para envio no chat é de 10 MB.');
        resolve(null);
        return;
      }
      const uri = URL.createObjectURL(file);
      const mime = inferMimeFromName(file.name, file.type);
      const base64 = await readUriAsBase64(uri);
      resolve({
        uri,
        name: file.name,
        mime,
        size: file.size,
        base64,
        kind: inferKindFromMime(mime, file.name),
      });
    };
    input.click();
  });
}

export async function pickChatFileAttachment(): Promise<ChatFileAttachment | null> {
  if (Platform.OS === 'web' && !DocumentPickerModule) {
    return pickFileOnWeb();
  }
  if (!DocumentPickerModule) {
    Alert.alert(
      'Envio de arquivos',
      'Atualize o aplicativo para a versão mais recente para anexar documentos.'
    );
    return null;
  }

  try {
    const result = await DocumentPickerModule.getDocumentAsync({
      type: '*/*',
      copyToCacheDirectory: true,
      multiple: false,
    });
    if (result.canceled || !result.assets || result.assets.length === 0) {
      return null;
    }
    const asset = result.assets[0];
    if (typeof asset.size === 'number' && asset.size > MAX_CHAT_FILE_BYTES) {
      Alert.alert('Arquivo muito grande', 'O limite para envio no chat é de 10 MB.');
      return null;
    }
    const name = asset.name || 'documento';
    const mime = inferMimeFromName(name, asset.mimeType);
    const base64 = await readUriAsBase64(asset.uri);
    return {
      uri: asset.uri,
      name,
      mime,
      size: asset.size,
      base64,
      kind: inferKindFromMime(mime, name),
    };
  } catch {
    Alert.alert('Erro', 'Não foi possível selecionar o arquivo.');
    return null;
  }
}
