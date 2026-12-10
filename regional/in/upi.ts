import { qrSvgDataUri } from 'utils/qr';

export interface UpiPaymentParams {
  pa: string;
  pn?: string;
  am?: number;
  cu?: string;
  tr?: string;
  tn?: string;
}

const UPI_VPA_REGEX = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z0-9.-]{2,64}$/;

export function isValidUpiId(upiId?: string | null): boolean {
  if (!upiId) {
    return false;
  }
  const trimmed = upiId.trim();
  if (!UPI_VPA_REGEX.test(trimmed)) {
    return false;
  }
  return !trimmed.endsWith('.') && !trimmed.includes('..');
}

export function buildUpiPaymentUri(params: UpiPaymentParams): string {
  const pa = params.pa.trim();
  if (!isValidUpiId(pa)) {
    throw new Error(`Invalid UPI ID: ${params.pa}`);
  }

  const queryParts: string[] = [`pa=${encodeURIComponent(pa)}`];
  const pn = params.pn?.trim();
  if (pn) {
    queryParts.push(`pn=${encodeURIComponent(pn)}`);
  }
  const tr = params.tr?.trim();
  if (tr) {
    queryParts.push(`tr=${encodeURIComponent(tr)}`);
  }
  const tn = params.tn?.trim();
  if (tn) {
    queryParts.push(`tn=${encodeURIComponent(tn)}`);
  }
  if (
    typeof params.am === 'number' &&
    Number.isFinite(params.am) &&
    params.am > 0
  ) {
    queryParts.push(`am=${params.am.toFixed(2)}`);
  }
  queryParts.push(`cu=${encodeURIComponent(params.cu?.trim() || 'INR')}`);

  return `upi://pay?${queryParts.join('&')}`;
}

export function buildUpiQrDataUri(
  params: UpiPaymentParams,
  sizePx = 140
): { uri: string; qrDataUri: string } {
  const uri = buildUpiPaymentUri(params);
  return {
    uri,
    qrDataUri: qrSvgDataUri(uri, sizePx),
  };
}
