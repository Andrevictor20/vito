import { ApiClient } from './client';
import { User, AuthResponse, UserSession } from '../../types';
import { getMobileDeviceName } from '../../utils/device/platformInfo';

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

    const isDataOrBlob =
      uri.startsWith('data:') || uri.startsWith('blob:') || uri.startsWith('http://') || uri.startsWith('https://');

    let response: Response;
    if (isDataOrBlob) {
      const imgResp = await fetch(uri);
      const blob = await imgResp.blob();
      headers['Content-Type'] = blob.type || 'image/jpeg';
      response = await fetch(`${baseUrl}/api/v1/auth/avatar`, {
        method: 'POST',
        headers,
        body: blob,
      });
    } else {
      const formData = new FormData();
      formData.append('avatar', {
        uri,
        name: 'avatar.jpg',
        type: 'image/jpeg',
      } as unknown as Blob);
      response = await fetch(`${baseUrl}/api/v1/auth/avatar`, {
        method: 'POST',
        headers,
        body: formData,
      });
    }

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
