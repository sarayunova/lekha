import test from 'tape';
import {
  fetchLatestPortableRelease,
  LEKHA_RELEASES_PAGE_URL,
  normalizeReleaseTag,
} from '../portableUpdate';

test('normalizeReleaseTag strips leading v and validates semver', (t) => {
  t.equal(normalizeReleaseTag('v1.3.0'), '1.3.0');
  t.equal(normalizeReleaseTag('1.2.0-beta.1'), '1.2.0-beta.1');
  t.equal(normalizeReleaseTag('invalid-tag'), '');
  t.end();
});

test('fetchLatestPortableRelease detects newer release and falls back safely', async (t) => {
  const updateRes = await fetchLatestPortableRelease('1.2.0', () =>
    Promise.resolve({
      ok: true,
      json: () =>
        Promise.resolve({
          tag_name: 'v1.3.0',
          html_url: 'https://github.com/sarayunova/lekha/releases/tag/v1.3.0',
          prerelease: false,
          draft: false,
        }),
    })
  );
  t.deepEqual(updateRes, {
    hasUpdate: true,
    latestVersion: '1.3.0',
    releaseUrl: 'https://github.com/sarayunova/lekha/releases/tag/v1.3.0',
  });

  const sameRes = await fetchLatestPortableRelease('1.2.0', () =>
    Promise.resolve({
      ok: true,
      json: () =>
        Promise.resolve({
          tag_name: 'v1.2.0',
          html_url: 'javascript:alert(1)',
        }),
    })
  );
  t.deepEqual(sameRes, {
    hasUpdate: false,
    latestVersion: '1.2.0',
    releaseUrl: LEKHA_RELEASES_PAGE_URL,
  });

  const networkErr = await fetchLatestPortableRelease('1.2.0', () =>
    Promise.reject(new Error('offline'))
  );
  t.equal(networkErr, null);
});
