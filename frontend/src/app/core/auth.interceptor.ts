import { HttpInterceptorFn, HttpResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { map } from 'rxjs';
import { AuthService } from './auth.service';
import { environment } from '../../environments/environment';

function resolveUploadUrls(value: unknown, baseUrl: string): unknown {
  if (typeof value === 'string') {
    return value.startsWith('/uploads/') ? `${baseUrl}${value}` : value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => resolveUploadUrls(item, baseUrl));
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = resolveUploadUrls(v, baseUrl);
    }
    return out;
  }
  return value;
}

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const token = auth.token();
  const sessionId = auth.getSessionId();

  const headers: Record<string, string> = {
    'x-session-id': sessionId,
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  // En apps nativas (Android/iOS Capacitor) usar siempre environment.apiBaseUrl.
  // En web en producción (mismo origen detrás de Nginx) usar rutas relativas para que funcione tanto con dominio como con IP.
  const isNative = Boolean((globalThis as any)?.Capacitor?.isNativePlatform?.());
  const rawBase = (environment.apiBaseUrl || '').replace(/\/$/, '');
  const baseUrl = isNative || !environment.production ? rawBase : '';
  const url =
    baseUrl && req.url.startsWith('/') && !req.url.startsWith('//')
      ? `${baseUrl}${req.url}`
      : req.url;

  return next(req.clone({ url, setHeaders: headers })).pipe(
    map((event) => {
      if (baseUrl && event instanceof HttpResponse && event.body) {
        return event.clone({ body: resolveUploadUrls(event.body, baseUrl) });
      }
      return event;
    })
  );
};
