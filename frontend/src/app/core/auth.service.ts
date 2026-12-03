import { Injectable, signal, computed } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { tap } from 'rxjs/operators';
import { Observable } from 'rxjs';
import { RememberedGoogleAccount, User } from './models';

const TOKEN_KEY = 'publicstore_token';
const USER_KEY = 'publicstore_user';
const SESSION_KEY = 'publicstore_session_id';
const REMEMBERED_GOOGLE_KEY = 'publicstore_remembered_google';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private _user = signal<User | null>(this.loadStoredUser());
  private _token = signal<string | null>(localStorage.getItem(TOKEN_KEY));
  private _rememberedGoogle = signal<RememberedGoogleAccount | null>(this.loadRememberedGoogle());

  authModalOpen = signal<boolean>(false);
  authModalMode = signal<'login' | 'register'>('login');
  profileModalOpen = signal<boolean>(false);

  user = computed(() => this._user());
  token = computed(() => this._token());
  isLoggedIn = computed(() => Boolean(this._token() && this._user()));
  rememberedGoogle = computed(() => this._rememberedGoogle());

  constructor(private http: HttpClient) {
    if (!localStorage.getItem(SESSION_KEY)) {
      localStorage.setItem(SESSION_KEY, 'sess-' + Math.random().toString(36).slice(2, 12));
    }
    const storedUser = this._user();
    if (storedUser?.auth_provider === 'google') {
      this.rememberGoogleAccount(storedUser);
    }
    if (this._token()) {
      this.refreshMe().subscribe({ error: () => this.logout() });
    }
  }

  getSessionId(): string {
    return localStorage.getItem(SESSION_KEY) || 'sess-anon';
  }

  private loadStoredUser(): User | null {
    try {
      const raw = localStorage.getItem(USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  private loadRememberedGoogle(): RememberedGoogleAccount | null {
    try {
      const raw = localStorage.getItem(REMEMBERED_GOOGLE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed?.email && parsed?.name) {
        return {
          name: String(parsed.name),
          email: String(parsed.email),
          avatar_url: parsed.avatar_url ? String(parsed.avatar_url) : undefined,
        };
      }
      return null;
    } catch {
      return null;
    }
  }

  rememberGoogleAccount(user: { name: string; email: string; avatar_url?: string }) {
    if (!user?.email || !user?.name) return;
    const entry: RememberedGoogleAccount = {
      name: user.name,
      email: user.email,
      avatar_url: user.avatar_url,
    };
    localStorage.setItem(REMEMBERED_GOOGLE_KEY, JSON.stringify(entry));
    this._rememberedGoogle.set(entry);
  }

  forgetRememberedGoogle() {
    localStorage.removeItem(REMEMBERED_GOOGLE_KEY);
    this._rememberedGoogle.set(null);
  }

  private persist(token: string, user: User) {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
    this._token.set(token);
    this._user.set(user);
    if (user.auth_provider === 'google') {
      this.rememberGoogleAccount(user);
    }
  }

  login(email: string, password: string): Observable<{ token: string; user: User }> {
    return this.http
      .post<{ token: string; user: User }>('/api/auth/login', { email, password })
      .pipe(tap((res) => this.persist(res.token, res.user)));
  }

  register(payload: {
    name: string;
    email: string;
    password: string;
    city: string;
    lat: number;
    lng: number;
  }): Observable<{ token: string; user: User }> {
    return this.http
      .post<{ token: string; user: User }>('/api/auth/register', payload)
      .pipe(tap((res) => this.persist(res.token, res.user)));
  }

  socialLogin(
    payload: {
      provider: 'google' | 'facebook' | 'microsoft';
      email: string;
      name: string;
      city: string;
      lat: number;
      lng: number;
    },
    rememberGoogle = true
  ): Observable<{ token: string; user: User; is_new: boolean }> {
    return this.http
      .post<{ token: string; user: User; is_new: boolean }>('/api/auth/social', payload)
      .pipe(
        tap((res) => {
          localStorage.setItem(TOKEN_KEY, res.token);
          localStorage.setItem(USER_KEY, JSON.stringify(res.user));
          this._token.set(res.token);
          this._user.set(res.user);
          if (payload.provider === 'google') {
            if (rememberGoogle) {
              this.rememberGoogleAccount(res.user);
            } else {
              this.forgetRememberedGoogle();
            }
          }
        })
      );
  }

  quickLoginRememberedGoogle(
    city: string,
    lat: number,
    lng: number
  ): Observable<{ token: string; user: User; is_new: boolean }> | null {
    const acc = this._rememberedGoogle();
    if (!acc) return null;
    return this.socialLogin(
      {
        provider: 'google',
        email: acc.email,
        name: acc.name,
        city,
        lat,
        lng,
      },
      true
    );
  }

  getOAuthConfig(): Observable<{
    google: { enabled: boolean; client_id: string | null };
    microsoft: { enabled: boolean; client_id: string | null };
    facebook: { enabled: boolean; app_id: string | null };
    mail_live: boolean;
  }> {
    return this.http.get<any>('/api/auth/oauth-config');
  }

  oauthGoogle(id_token: string): Observable<{ token: string; user: User; is_new: boolean }> {
    return this.http
      .post<{ token: string; user: User; is_new: boolean }>('/api/auth/oauth/google', { id_token })
      .pipe(
        tap((res) => {
          this.persist(res.token, res.user);
          this.rememberGoogleAccount(res.user);
        })
      );
  }

  oauthMicrosoft(access_token: string): Observable<{ token: string; user: User; is_new: boolean }> {
    return this.http
      .post<{ token: string; user: User; is_new: boolean }>('/api/auth/oauth/microsoft', { access_token })
      .pipe(tap((res) => this.persist(res.token, res.user)));
  }

  oauthFacebook(access_token: string): Observable<{ token: string; user: User; is_new: boolean }> {
    return this.http
      .post<{ token: string; user: User; is_new: boolean }>('/api/auth/oauth/facebook', { access_token })
      .pipe(tap((res) => this.persist(res.token, res.user)));
  }

  requestPasswordReset(email: string): Observable<{
    ok: boolean;
    message: string;
    mail_provider: string;
    dev_code?: string;
  }> {
    return this.http.post<any>('/api/auth/forgot-password', { email });
  }

  resetPassword(payload: {
    email: string;
    code: string;
    new_password: string;
  }): Observable<{ ok: boolean; message: string }> {
    return this.http.post<{ ok: boolean; message: string }>('/api/auth/reset-password', payload);
  }

  refreshMe(): Observable<{ user: User }> {
    return this.http.get<{ user: User }>('/api/auth/me').pipe(
      tap((res) => {
        localStorage.setItem(USER_KEY, JSON.stringify(res.user));
        this._user.set(res.user);
        if (res.user.auth_provider === 'google') {
          this.rememberGoogleAccount(res.user);
        }
      })
    );
  }

  updateProfile(
    payload:
      | FormData
      | {
          name?: string;
          email?: string;
          phone?: string;
          address?: string;
          city?: string;
          bio?: string;
          remove_avatar?: boolean;
        }
  ): Observable<{ user: User; token?: string }> {
    const prevEmail = this._user()?.email?.toLowerCase();
    return this.http.put<{ user: User; token?: string }>('/api/auth/me', payload).pipe(
      tap((res) => {
        const merged = { ...(this._user() || {}), ...res.user } as User;
        localStorage.setItem(USER_KEY, JSON.stringify(merged));
        this._user.set(merged);
        if (res.token) {
          localStorage.setItem(TOKEN_KEY, res.token);
          this._token.set(res.token);
        }
        const remembered = this._rememberedGoogle();
        if (
          merged.auth_provider === 'google' ||
          (remembered && prevEmail && remembered.email.toLowerCase() === prevEmail)
        ) {
          this.rememberGoogleAccount(merged);
        }
      })
    );
  }

  updateWalletBalance(newBalance: number) {
    const curr = this._user();
    if (!curr) return;
    const updated = { ...curr, wallet_balance: newBalance };
    localStorage.setItem(USER_KEY, JSON.stringify(updated));
    this._user.set(updated);
  }

  logout() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    this._token.set(null);
    this._user.set(null);
    this.profileModalOpen.set(false);
    // Conservamos REMEMBERED_GOOGLE_KEY para que al volver a entrar no tenga que capturar su cuenta de Google de nuevo
  }

  deleteMyAccount(): Observable<{ ok: boolean; message: string }> {
    return this.http.delete<{ ok: boolean; message: string }>('/api/auth/me').pipe(
      tap(() => {
        this.forgetRememberedGoogle();
        this.logout();
      })
    );
  }

  openAuthModal(mode: 'login' | 'register' = 'login') {
    this.authModalMode.set(mode);
    this.authModalOpen.set(true);
  }

  closeAuthModal() {
    this.authModalOpen.set(false);
  }

  openProfileModal() {
    this.profileModalOpen.set(true);
  }

  closeProfileModal() {
    this.profileModalOpen.set(false);
  }
}
