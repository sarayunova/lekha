import { Version } from 'utils/version';
import { isSafeExternalUrl } from './security';

export const LEKHA_RELEASES_PAGE_URL =
  'https://github.com/sarayunova/lekha/releases/latest';
export const LEKHA_RELEASES_API_URL =
  'https://api.github.com/repos/sarayunova/lekha/releases/latest';

export interface PortableUpdateCheckResult {
  hasUpdate: boolean;
  latestVersion: string;
  releaseUrl: string;
}

export type ReleaseFetcher = (
  url: string,
  init?: RequestInit
) => Promise<{ ok: boolean; json: () => Promise<unknown> }>;

export function normalizeReleaseTag(tag: string): string {
  const cleaned = (tag ?? '').trim().replace(/^v/i, '');
  if (!/^\d+\.\d+\.\d+(?:-beta\.\d+)?$/i.test(cleaned)) {
    return '';
  }
  return cleaned;
}

export async function fetchLatestPortableRelease(
  currentVersion: string,
  fetcher: ReleaseFetcher = (url, init) => fetch(url, init)
): Promise<PortableUpdateCheckResult | null> {
  const current = normalizeReleaseTag(currentVersion);
  if (!current) {
    return null;
  }

  try {
    const res = await fetcher(LEKHA_RELEASES_API_URL, {
      headers: {
        Accept: 'application/vnd.github+json',
        'User-Agent': `Lekha/${current}`,
      },
    });
    if (!res.ok) {
      return null;
    }

    const data = (await res.json()) as {
      tag_name?: string;
      html_url?: string;
      prerelease?: boolean;
      draft?: boolean;
    };

    if (data.draft || (data.prerelease && !current.includes('beta'))) {
      return {
        hasUpdate: false,
        latestVersion: current,
        releaseUrl: LEKHA_RELEASES_PAGE_URL,
      };
    }

    const latestVersion = normalizeReleaseTag(data.tag_name ?? '');
    if (!latestVersion) {
      return null;
    }

    const candidateUrl = data.html_url ?? LEKHA_RELEASES_PAGE_URL;
    const releaseUrl = isSafeExternalUrl(candidateUrl)
      ? candidateUrl
      : LEKHA_RELEASES_PAGE_URL;

    return {
      hasUpdate: Version.gt(latestVersion, current),
      latestVersion,
      releaseUrl,
    };
  } catch {
    return null;
  }
}
