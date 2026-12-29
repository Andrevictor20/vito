export interface User {
  id: string;
  name: string;
  email: string;
  phone?: string;
  avatar_url?: string;
  ai_autonomy_mode?: 'assisted' | 'proactive';
  created_at?: string;
}

export interface AuthTokens {
  access_token: string;
  refresh_token?: string;
  session_id?: string;
  user: User;
}

export interface SessionDevice {
  id: string;
  device_name: string;
  ip_address: string;
  last_used_at: string;
  created_at: string;
  is_current: boolean;
}
