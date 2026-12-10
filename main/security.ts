import path from 'path';

const ALLOWED_EXTERNAL_PROTOCOLS = new Set(['http:', 'https:']);

/**
 * Allows opening external URLs only for safe web schemes so compromised
 * content cannot invoke file:, smb:, javascript:, or custom protocol handlers.
 */
export function isSafeExternalUrl(rawUrl: string): boolean {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return false;
  }

  try {
    const parsed = new URL(rawUrl);
    return ALLOWED_EXTERNAL_PROTOCOLS.has(parsed.protocol);
  } catch {
    return false;
  }
}

/**
 * Restricts main-window top-level navigation to the app's own loaded origin
 * (app:// in production or the active Vite dev origin during development).
 */
export function isAllowedNavigationUrl(
  targetUrl: string,
  appUrl: string
): boolean {
  if (typeof targetUrl !== 'string' || typeof appUrl !== 'string') {
    return false;
  }

  try {
    const target = new URL(targetUrl);
    const appOriginUrl = new URL(appUrl);
    if (appOriginUrl.protocol === 'app:') {
      return target.protocol === 'app:';
    }
    return target.origin === appOriginUrl.origin;
  } catch {
    return false;
  }
}

/**
 * Resolves app:// requests inside srcRoot while blocking directory traversal
 * and malformed encoded paths.
 */
export function resolveSafeAppFilePath(
  srcRoot: string,
  requestUrl: string
): { ok: true; filePath: string } | { ok: false; status: number } {
  let pathname: string;
  let host: string;
  let rawRemainder = '';
  try {
    const parsed = new URL(requestUrl);
    if (parsed.protocol !== 'app:') {
      return { ok: false, status: 403 };
    }
    rawRemainder = decodeURIComponent(requestUrl.slice('app://'.length));
    host = decodeURIComponent(parsed.host);
    pathname = decodeURIComponent(parsed.pathname);
  } catch {
    return { ok: false, status: 400 };
  }

  if (
    host.includes('\0') ||
    pathname.includes('\0') ||
    rawRemainder.includes('\0')
  ) {
    return { ok: false, status: 400 };
  }

  const segments = rawRemainder.split(/[?#]/)[0].split(/[\\/]+/);
  if (segments.includes('..')) {
    return { ok: false, status: 403 };
  }

  const normalizedRoot = path.resolve(srcRoot);
  const relativePart = pathname.replace(/^\/+/, '');
  const resolved = path.resolve(normalizedRoot, host, relativePart);

  if (
    resolved !== normalizedRoot &&
    !resolved.startsWith(normalizedRoot + path.sep)
  ) {
    return { ok: false, status: 403 };
  }

  return { ok: true, filePath: resolved };
}
