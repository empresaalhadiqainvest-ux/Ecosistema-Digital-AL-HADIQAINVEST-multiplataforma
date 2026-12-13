/**
 * Servicio de Enlaces Firmados y de Corta Duración (Signed Short-Lived URLs)
 * Solicita y valida firmas HMAC-SHA256 en el servidor (/api/v1/library/*) para no
 * exponer secretos en el bundle del navegador, con respaldo efímero en memoria por sesión.
 */

import { auth } from '../firebase';

export interface SignedTokenPayload {
  resourceId: string;
  userId: string;
  issuedAt: number;
  expiresAt: number;
  nonce: string;
}

export interface SignedUrlResult {
  signedUrl: string;
  token: string;
  expiresAt: Date;
  expiresInMinutes: number;
}

let ephemeralSessionKeyPromise: Promise<CryptoKey> | null = null;

function getEphemeralSessionKey(): Promise<CryptoKey> {
  if (!ephemeralSessionKeyPromise) {
    ephemeralSessionKeyPromise = window.crypto.subtle.generateKey(
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign', 'verify']
    );
  }
  return ephemeralSessionKeyPromise;
}

function generateSecureNonceHex(byteLength = 8): string {
  const bytes = new Uint8Array(byteLength);
  window.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function computeEphemeralSignature(message: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await getEphemeralSessionKey();
  const signature = await window.crypto.subtle.sign('HMAC', key, enc.encode(message));
  return Array.from(new Uint8Array(signature), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function getFirebaseBearerHeaders(): Promise<Record<string, string> | null> {
  try {
    const token = await auth.currentUser?.getIdToken();
    if (!token) return null;
    return {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    };
  } catch {
    return null;
  }
}

/**
 * Genera un enlace firmado criptográficamente válido por un tiempo determinado (por defecto 15 min)
 */
export async function generateSignedDownloadUrl(
  resourceId: string,
  userId: string,
  ttlMinutes = 15
): Promise<SignedUrlResult> {
  const headers = await getFirebaseBearerHeaders();
  if (headers) {
    try {
      const res = await fetch('/api/v1/library/signed-url', {
        method: 'POST',
        headers,
        body: JSON.stringify({ resourceId, ttlMinutes }),
      });
      if (res.ok) {
        const data = (await res.json()) as { token: string; expiresAt: string };
        const signedUrl = `${window.location.origin}/#download?resourceId=${encodeURIComponent(resourceId)}&token=${encodeURIComponent(data.token)}`;
        return {
          signedUrl,
          token: data.token,
          expiresAt: new Date(data.expiresAt),
          expiresInMinutes: ttlMinutes,
        };
      }
    } catch {
      // Fallback a clave efímera CSPRNG en memoria si la red no está disponible
    }
  }

  const now = Date.now();
  const expiresAtMs = now + ttlMinutes * 60 * 1000;
  const payload: SignedTokenPayload = {
    resourceId,
    userId,
    issuedAt: now,
    expiresAt: expiresAtMs,
    nonce: generateSecureNonceHex(8),
  };

  const encodedPayload = btoa(JSON.stringify(payload));
  const signature = await computeEphemeralSignature(encodedPayload);
  const token = `${encodedPayload}.${signature}`;
  const signedUrl = `${window.location.origin}/#download?resourceId=${encodeURIComponent(resourceId)}&token=${encodeURIComponent(token)}`;

  return {
    signedUrl,
    token,
    expiresAt: new Date(expiresAtMs),
    expiresInMinutes: ttlMinutes,
  };
}

/**
 * Valida un token firmado verificando firma, integridad, expiración y pertenencia al usuario
 */
export async function validateSignedDownloadToken(
  token: string,
  currentUserId: string
): Promise<{ valid: boolean; resourceId?: string; error?: string }> {
  if (!token || !token.includes('.')) {
    return { valid: false, error: 'Token firmado inválido o malformado.' };
  }

  const headers = await getFirebaseBearerHeaders();
  if (headers) {
    try {
      const res = await fetch('/api/v1/library/verify-url', {
        method: 'POST',
        headers,
        body: JSON.stringify({ token }),
      });
      const data = (await res.json()) as { valid?: boolean; resourceId?: string; error?: string };
      if (res.ok && data.valid) {
        return { valid: true, resourceId: data.resourceId };
      }
      if (res.status === 403 && data.error) {
        return { valid: false, error: data.error };
      }
    } catch {
      // Fallback local para tokens generados en modo offline/preview
    }
  }

  try {
    const parts = token.split('.');
    if (parts.length !== 2) {
      return { valid: false, error: 'Token firmado inválido o malformado.' };
    }

    const [encodedPayload, signature] = parts;
    const expectedSignature = await computeEphemeralSignature(encodedPayload);

    if (signature !== expectedSignature) {
      return { valid: false, error: 'Firma criptográfica inválida. El enlace ha sido manipulado.' };
    }

    const normalized = encodedPayload.replace(/-/g, '+').replace(/_/g, '/');
    const pad = 4 - (normalized.length % 4 || 4);
    const payloadJson = atob(normalized + '='.repeat(pad === 4 ? 0 : pad));
    const payload: SignedTokenPayload = JSON.parse(payloadJson);

    if (Date.now() > payload.expiresAt) {
      const expiredAgoMinutes = Math.round((Date.now() - payload.expiresAt) / 60000);
      return {
        valid: false,
        error: `El enlace firmado ha expirado hace ${expiredAgoMinutes} minuto(s). Genera un nuevo enlace desde la biblioteca.`,
      };
    }

    if (payload.userId !== currentUserId) {
      return {
        valid: false,
        error: 'Este enlace firmado pertenece a otra cuenta de alumno y es intransferible.',
      };
    }

    return { valid: true, resourceId: payload.resourceId };
  } catch {
    return { valid: false, error: 'Error procesando la firma del enlace.' };
  }
}
