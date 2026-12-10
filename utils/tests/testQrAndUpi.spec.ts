import test from 'tape';
import { encodeQrMatrix, qrSvg, qrSvgDataUri } from 'utils/qr';
import {
  buildUpiPaymentUri,
  buildUpiQrDataUri,
  isValidUpiId,
} from 'regional/in/upi';

function hasFinderAt(matrix: boolean[][], top: number, left: number): boolean {
  for (let r = 0; r < 7; r++) {
    for (let c = 0; c < 7; c++) {
      const border = r === 0 || r === 6 || c === 0 || c === 6;
      const inner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
      const expected = border || inner;
      if (matrix[top + r][left + c] !== expected) {
        return false;
      }
    }
  }
  return true;
}

test('isValidUpiId validates NPCI VPA format', (t) => {
  t.equal(isValidUpiId('lekha.store@okaxis'), true);
  t.equal(isValidUpiId('9876543210@ybl'), true);
  t.equal(isValidUpiId('  shop@upi  '), true);
  t.equal(isValidUpiId(''), false);
  t.equal(isValidUpiId('invalid-vpa'), false);
  t.equal(isValidUpiId('a@b'), false);
  t.equal(isValidUpiId('bad..id@bank'), false);
  t.end();
});

test('buildUpiPaymentUri formats standard UPI URI cleanly', (t) => {
  const uri = buildUpiPaymentUri({
    pa: 'acmecorp@icici',
    pn: 'Acme Traders',
    tr: 'SINV-0001',
    tn: 'Invoice SINV-0001',
    am: 1450.5,
  });

  t.equal(
    uri,
    'upi://pay?pa=acmecorp%40icici&pn=Acme%20Traders&tr=SINV-0001&tn=Invoice%20SINV-0001&am=1450.50&cu=INR'
  );

  const openAmountUri = buildUpiPaymentUri({
    pa: 'acmecorp@icici',
    am: 0,
  });
  t.equal(openAmountUri, 'upi://pay?pa=acmecorp%40icici&cu=INR');

  t.throws(() => buildUpiPaymentUri({ pa: 'invalid' }), /Invalid UPI ID/);
  t.end();
});

test('encodeQrMatrix creates valid finder patterns, timing, and SVG output', (t) => {
  const shortMatrix = encodeQrMatrix('HELLO');
  t.equal(shortMatrix.length, 21);
  t.equal(hasFinderAt(shortMatrix, 0, 0), true);
  t.equal(hasFinderAt(shortMatrix, 0, 14), true);
  t.equal(hasFinderAt(shortMatrix, 14, 0), true);
  t.equal(shortMatrix[13][8], true, 'dark module set');

  const { uri, qrDataUri } = buildUpiQrDataUri({
    pa: 'acmecorp@icici',
    pn: 'Acme Traders Pvt Ltd',
    tr: 'SINV-2026-0042',
    tn: 'Invoice SINV-2026-0042',
    am: 11800,
  });
  t.ok(uri.startsWith('upi://pay?'));
  t.ok(qrDataUri.startsWith('data:image/svg+xml;charset=utf-8,'));

  const longMatrix = encodeQrMatrix(uri);
  t.ok(longMatrix.length >= 37, 'selects higher QR version for UPI URI');
  t.equal(hasFinderAt(longMatrix, 0, 0), true);
  t.equal(hasFinderAt(longMatrix, 0, longMatrix.length - 7), true);
  t.equal(hasFinderAt(longMatrix, longMatrix.length - 7, 0), true);

  const svg = qrSvg(uri, 128, 2);
  t.ok(svg.includes('width="128"'));
  t.ok(svg.includes('<path d="M'));

  t.throws(() => encodeQrMatrix(''), /empty QR payload/);
  t.throws(() => encodeQrMatrix('A'.repeat(240)), /too long/);
  t.end();
});
