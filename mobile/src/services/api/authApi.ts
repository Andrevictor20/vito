import { ApiClient } from './client';
import { User, AuthResponse, UserSession } from '../../types';
import { getMobileDeviceName } from '../../utils/device/platformInfo';
import { fileUriToBase64 } from './fileUtils';

const MAX_AVATAR_BYTES = 1024 * 1024;

function base64ToBytes(rawBase64: string): Uint8Array {
  const clean = rawBase64.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
  if (!clean) return new Uint8Array(0);
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const lookup = new Uint8Array(128).fill(255);
  for (let i = 0; i < chars.length; i++) lookup[chars.charCodeAt(i)] = i;
  const trimmed = clean.replace(/=+$/, '');
  const outLen = Math.floor((trimmed.length * 3) / 4);
  const out = new Uint8Array(outLen);
  let pos = 0;
  for (let i = 0; i < trimmed.length; i += 4) {
    const a = lookup[trimmed.charCodeAt(i)] ?? 0;
    const b = lookup[trimmed.charCodeAt(i + 1)] ?? 0;
    const c = i + 2 < trimmed.length ? (lookup[trimmed.charCodeAt(i + 2)] ?? 0) : 0;
    const d = i + 3 < trimmed.length ? (lookup[trimmed.charCodeAt(i + 3)] ?? 0) : 0;
    const triple = (a << 18) | (b << 12) | (c << 6) | d;
    if (pos < outLen) out[pos++] = (triple >> 16) & 0xff;
    if (pos < outLen) out[pos++] = (triple >> 8) & 0xff;
    if (pos < outLen) out[pos++] = triple & 0xff;
  }
  return out;
}

function detectImageMime(bytes: Uint8Array): string {
  if (bytes.length >= 4 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return 'image/png';
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  return 'image/jpeg';
}

export class AuthApi {
  constructor(private client: ApiClient) {}

  async login(email: string, password: string, deviceName?: string): Promise<AuthResponse> {
    const resolvedDevice = deviceName || getMobileDeviceName();
    const res = await this.client.request<AuthResponse>('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password, device_name: resolvedDevice }),
    });
    if (typeof (this.client as any).setAuthTokens === 'function') {
      await (this.client as any).setAuthTokens(res.access_token || res.token, res.refresh_token, res.session_id);
    } else {
      await this.client.setToken(res.access_token || res.token);
    }
    return res;
  }

  async register(name: string, email: string, password: string, deviceName?: string): Promise<AuthResponse> {
    const resolvedDevice = deviceName || getMobileDeviceName();
    const res = await this.client.request<AuthResponse>('/api/v1/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name, email, password, device_name: resolvedDevice }),
    });
    if (typeof (this.client as any).setAuthTokens === 'function') {
      await (this.client as any).setAuthTokens(res.access_token || res.token, res.refresh_token, res.session_id);
    } else {
      await this.client.setToken(res.access_token || res.token);
    }
    return res;
  }

  async getMe(): Promise<{ user: User }> {
    const data = await this.client.request<any>('/api/v1/auth/me');
    const user = data?.user || data;
    if (data?.access_token || data?.token) {
      await (this.client as any).setAuthTokens?.(
        data.access_token || data.token,
        data.refresh_token || this.client.getRefreshToken?.(),
        data.session_id || this.client.getSessionId?.()
      );
    }
    return { user };
  }

  async getSessions(): Promise<{ sessions: UserSession[]; current_session_id: string }> {
    const data = await this.client.request<any>('/api/v1/auth/sessions', { method: 'GET' });
    return {
      sessions: Array.isArray(data?.sessions) ? data.sessions : [],
      current_session_id: data?.current_session_id || this.client.getSessionId?.() || '',
    };
  }

  async revokeSession(sessionId: string): Promise<{ status: string }> {
    return this.client.request<{ status: string }>(`/api/v1/auth/sessions/${encodeURIComponent(sessionId)}`, {
      method: 'DELETE',
    });
  }

  async revokeOtherSessions(): Promise<{ status: string }> {
    return this.client.request<{ status: string }>('/api/v1/auth/sessions/others', {
      method: 'DELETE',
    });
  }

  async logoutSession(): Promise<{ status: string }> {
    const refreshToken = this.client.getRefreshToken?.() || undefined;
    return this.client.request<{ status: string }>('/api/v1/auth/logout', {
      method: 'POST',
      body: JSON.stringify({ refresh_token: refreshToken }),
    });
  }

  async uploadAvatar(uri: string): Promise<{ avatar_url: string }> {
    const baseUrl = this.client.getBaseUrl().replace(/\/$/, '');
    const token = this.client.getToken();
    const headers: Record<string, string> = {};
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const base64 = await fileUriToBase64(uri);
    const bytes = base64ToBytes(base64);
    if (bytes.length === 0) {
      throw new Error('Não foi possível ler a imagem selecionada.');
    }
    if (bytes.length > MAX_AVATAR_BYTES) {
      throw new Error('A imagem é maior que 1 MB. Escolha uma foto menor.');
    }

    headers['Content-Type'] = detectImageMime(bytes);
    const response = await fetch(`${baseUrl}/api/v1/auth/avatar`, {
      method: 'POST',
      headers,
      body: bytes.buffer as ArrayBuffer,
    });

    if (!response.ok) {
      let msg = 'Erro ao enviar foto de perfil';
      try {
        const errData = (await response.json()) as { error?: string; message?: string };
        msg = errData.error || errData.message || msg;
      } catch {
        // noop
      }
      throw new Error(msg);
    }

    return (await response.json()) as { avatar_url: string };
  }

  async deleteAvatar(): Promise<void> {
    await this.client.request<void>('/api/v1/auth/avatar', {
      method: 'DELETE',
    });
  }
}
