import path from 'path';
import test from 'tape';
import {
  isAllowedNavigationUrl,
  isSafeExternalUrl,
  resolveSafeAppFilePath,
} from '../security';

test('isSafeExternalUrl permits only http and https URLs', (t) => {
  t.equal(isSafeExternalUrl('https://github.com/sarayunova/lekha'), true);
  t.equal(isSafeExternalUrl('http://localhost:8000'), true);
  t.equal(isSafeExternalUrl('file:///C:/Windows/System32/calc.exe'), false);
  t.equal(isSafeExternalUrl('javascript:alert(1)'), false);
  t.equal(isSafeExternalUrl('ms-msdt:/id'), false);
  t.equal(isSafeExternalUrl(''), false);
  t.equal(isSafeExternalUrl('not a url'), false);
  t.end();
});

test('isAllowedNavigationUrl locks navigation to app origin', (t) => {
  t.equal(
    isAllowedNavigationUrl('app://./index.html#/list/SalesInvoice', 'app://./index.html'),
    true,
    'allows app:// internal navigation in prod'
  );
  t.equal(
    isAllowedNavigationUrl('https://evil.example', 'app://./index.html'),
    false,
    'blocks external navigation from app://'
  );
  t.equal(
    isAllowedNavigationUrl('file:///etc/passwd', 'app://./index.html'),
    false,
    'blocks file:// navigation from app://'
  );
  t.equal(
    isAllowedNavigationUrl('http://0.0.0.0:6969/#/pos', 'http://0.0.0.0:6969/'),
    true,
    'allows same dev origin'
  );
  t.equal(
    isAllowedNavigationUrl('http://evil.com:6969/', 'http://0.0.0.0:6969/'),
    false,
    'blocks cross-origin navigation in dev'
  );
  t.end();
});

test('resolveSafeAppFilePath prevents path traversal outside srcRoot', (t) => {
  const srcRoot = path.resolve('dist_electron', 'build', 'src');

  const okRes = resolveSafeAppFilePath(srcRoot, 'app://./assets/index.js');
  t.equal(okRes.ok, true, 'resolves valid asset path');
  if (okRes.ok) {
    t.ok(
      okRes.filePath.startsWith(srcRoot + path.sep),
      'resolved path remains inside srcRoot'
    );
  }

  const traversalRes = resolveSafeAppFilePath(
    srcRoot,
    'app://./../../main.js'
  );
  t.deepEqual(
    traversalRes,
    { ok: false, status: 403 },
    'blocks parent directory traversal'
  );

  const encodedTraversalRes = resolveSafeAppFilePath(
    srcRoot,
    'app://./%2e%2e/%2e%2e/package.json'
  );
  t.deepEqual(
    encodedTraversalRes,
    { ok: false, status: 403 },
    'blocks percent-encoded directory traversal'
  );

  const malformedRes = resolveSafeAppFilePath(srcRoot, 'app://./%E0%A4%A');
  t.deepEqual(
    malformedRes,
    { ok: false, status: 400 },
    'rejects malformed URI sequences'
  );
  t.end();
});
