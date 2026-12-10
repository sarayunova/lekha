import { Fyo } from 'fyo';
import { DocValueMap } from 'fyo/core/types';
import { Money } from 'pesa';
import { Payment } from 'models/baseModels/Payment/Payment';
import { PaymentTypeEnum } from 'models/baseModels/Payment/types';
import { ModelNameEnum } from 'models/types';
import { parseCSV } from 'utils/csvParser';

export interface BankStatementColumnMap {
  date: number;
  valueDate: number;
  description: number;
  reference: number;
  debit: number;
  credit: number;
  amount: number;
  balance: number;
  drCr: number;
}

export interface BankStatementRow {
  rowIndex: number;
  date: string;
  valueDate: string;
  description: string;
  reference: string;
  debit: number;
  credit: number;
  amount: number;
  balance?: number;
  raw: string[];
}

export interface ParsedBankStatement {
  headerRowIndex: number;
  headers: string[];
  columns: BankStatementColumnMap;
  rows: BankStatementRow[];
  skippedRows: number;
}

export interface PaymentCandidate {
  name: string;
  date: string;
  party: string;
  paymentType: PaymentTypeEnum;
  account: string;
  paymentAccount: string;
  paymentMethod: string;
  referenceId: string;
  clearanceDate: string;
  amount: number;
}

export type ReconciliationStatus = 'matched' | 'cleared' | 'unmatched';
export type ReconciliationAction = 'reconcile' | 'create' | 'skip';

export interface ReconciliationCandidateScore {
  payment: PaymentCandidate;
  score: number;
  reason: string;
}

export interface ReconciliationMatch {
  row: BankStatementRow;
  status: ReconciliationStatus;
  matchedPaymentName: string | null;
  matchScore: number;
  matchReason: string;
  candidates: ReconciliationCandidateScore[];
  action: ReconciliationAction;
  createParty: string;
  createPaymentMethod: string;
}

export interface ApplyReconciliationResult {
  reconciled: number;
  created: number;
  skipped: number;
  errors: { rowIndex: number; message: string }[];
}

const MONTH_MAP: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatYmd(year: number, month: number, day: number): string {
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return '';
  }

  const normalizedYear = year < 100 ? (year >= 70 ? 1900 + year : 2000 + year) : year;
  const dt = new Date(Date.UTC(normalizedYear, month - 1, day));
  if (
    dt.getUTCFullYear() !== normalizedYear ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return '';
  }

  return `${normalizedYear}-${pad2(month)}-${pad2(day)}`;
}

export function parseBankDate(raw: string): string {
  const value = (raw ?? '').trim();
  if (!value) {
    return '';
  }

  // Strip time suffix if present (e.g. "2026-04-05 14:22:00" or ISO timestamp)
  const dateToken = value.split('T')[0].trim();

  // YYYY-MM-DD or YYYY/MM/DD
  let m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:\s.*)?$/.exec(dateToken);
  if (m) {
    return formatYmd(Number(m[1]), Number(m[2]), Number(m[3]));
  }

  // DD/MM/YYYY or DD-MM-YYYY or DD.MM.YYYY (and 2-digit year)
  m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})(?:\s.*)?$/.exec(dateToken);
  if (m) {
    return formatYmd(Number(m[3]), Number(m[2]), Number(m[1]));
  }

  // DD MMM YYYY or DD-MMM-YYYY or DD MMM YY
  m = /^(\d{1,2})[\s-]([A-Za-z]{3,9})[\s,-]+(\d{2,4})(?:\s.*)?$/.exec(
    dateToken
  );
  if (m) {
    const month = MONTH_MAP[m[2].toLowerCase()];
    if (month) {
      return formatYmd(Number(m[3]), month, Number(m[1]));
    }
  }

  // MMM DD, YYYY
  m = /^([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})(?:\s.*)?$/.exec(dateToken);
  if (m) {
    const month = MONTH_MAP[m[1].toLowerCase()];
    if (month) {
      return formatYmd(Number(m[3]), month, Number(m[2]));
    }
  }

  return '';
}

export function parseBankAmount(raw: string): number {
  let cleaned = (raw ?? '').trim();
  if (!cleaned || cleaned === '-' || cleaned === '--') {
    return 0;
  }

  let negative = false;
  if (cleaned.startsWith('(') && cleaned.endsWith(')')) {
    negative = true;
    cleaned = cleaned.slice(1, -1);
  }
  if (cleaned.endsWith('-')) {
    negative = true;
    cleaned = cleaned.slice(0, -1);
  }
  if (/^\s*-\s*/.test(cleaned)) {
    negative = true;
    cleaned = cleaned.replace(/^\s*-\s*/, '');
  }

  cleaned = cleaned
    .replace(/^(INR|RS\.?|₹|\$|€|£)\s*/i, '')
    .replace(/\s*(CR|DR)\s*$/i, (match) => {
      if (match.trim().toUpperCase() === 'DR') {
        negative = true;
      }
      return '';
    })
    .replace(/,/g, '')
    .replace(/\s+/g, '');

  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed)) {
    return 0;
  }

  const rounded = Math.round(parsed * 100) / 100;
  return negative ? -Math.abs(rounded) : rounded;
}

function normalizeHeader(h: string): string {
  return (h ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function matchHeaderScore(
  norm: string,
  patterns: { exact?: string[]; includes?: string[]; excludes?: string[] }
): boolean {
  if (!norm) {
    return false;
  }
  if (patterns.excludes?.some((e) => norm.includes(e))) {
    return false;
  }
  if (patterns.exact?.some((e) => norm === e)) {
    return true;
  }
  if (patterns.includes?.some((i) => norm.includes(i))) {
    return true;
  }
  return false;
}

export function detectColumnsFromHeader(
  headers: string[]
): BankStatementColumnMap {
  const columns: BankStatementColumnMap = {
    date: -1,
    valueDate: -1,
    description: -1,
    reference: -1,
    debit: -1,
    credit: -1,
    amount: -1,
    balance: -1,
    drCr: -1,
  };

  headers.forEach((rawHeader, idx) => {
    const h = normalizeHeader(rawHeader);
    if (!h) {
      return;
    }

    if (
      columns.valueDate === -1 &&
      matchHeaderScore(h, {
        exact: ['value date', 'value dt', 'val date'],
        includes: ['value date', 'val dt'],
      })
    ) {
      columns.valueDate = idx;
      return;
    }

    if (
      columns.date === -1 &&
      matchHeaderScore(h, {
        exact: [
          'date',
          'txn date',
          'tran date',
          'transaction date',
          'posting date',
          'post date',
        ],
        includes: ['txn date', 'tran date', 'transaction date', 'posting date'],
        excludes: ['value', 'update'],
      })
    ) {
      columns.date = idx;
      return;
    }

    if (
      columns.reference === -1 &&
      matchHeaderScore(h, {
        exact: [
          'ref',
          'ref no',
          'reference',
          'reference no',
          'cheque no',
          'chq no',
          'chq ref no',
          'utr',
          'utr no',
          'instrument no',
        ],
        includes: [
          'chq',
          'cheque',
          'ref no',
          'reference',
          'utr',
          'instrument',
        ],
      })
    ) {
      columns.reference = idx;
      return;
    }

    if (
      columns.description === -1 &&
      matchHeaderScore(h, {
        exact: [
          'description',
          'narration',
          'particulars',
          'remarks',
          'details',
          'transaction remarks',
          'memo',
        ],
        includes: ['narration', 'particular', 'description', 'remark', 'memo'],
      })
    ) {
      columns.description = idx;
      return;
    }

    if (
      columns.debit === -1 &&
      matchHeaderScore(h, {
        exact: [
          'debit',
          'dr',
          'withdrawal',
          'withdrawals',
          'withdrawal amt',
          'debit amount',
          'dr amount',
          'paid out',
        ],
        includes: ['debit', 'withdrawal', 'dr amt', 'paid out'],
      })
    ) {
      columns.debit = idx;
      return;
    }

    if (
      columns.credit === -1 &&
      matchHeaderScore(h, {
        exact: [
          'credit',
          'cr',
          'deposit',
          'deposits',
          'deposit amt',
          'credit amount',
          'cr amount',
          'paid in',
        ],
        includes: ['credit', 'deposit', 'cr amt', 'paid in'],
      })
    ) {
      columns.credit = idx;
      return;
    }

    if (
      columns.drCr === -1 &&
      matchHeaderScore(h, {
        exact: ['dr cr', 'cr dr', 'type', 'txn type', 'drcr'],
      })
    ) {
      columns.drCr = idx;
      return;
    }

    if (
      columns.balance === -1 &&
      matchHeaderScore(h, {
        exact: ['balance', 'closing balance', 'available balance', 'bal'],
        includes: ['balance', 'closing bal'],
      })
    ) {
      columns.balance = idx;
      return;
    }

    if (
      columns.amount === -1 &&
      matchHeaderScore(h, {
        exact: ['amount', 'txn amount', 'transaction amount', 'amt'],
        includes: ['amount'],
        excludes: ['debit', 'credit', 'balance', 'withdrawal', 'deposit'],
      })
    ) {
      columns.amount = idx;
    }
  });

  // Fallback if only "Value Date" or similar date header appeared
  if (columns.date === -1 && columns.valueDate !== -1) {
    columns.date = columns.valueDate;
  }

  return columns;
}

export function detectBankStatementHeader(rows: string[][]): {
  headerRowIndex: number;
  columns: BankStatementColumnMap;
} {
  const scanLimit = Math.min(rows.length, 30);
  let bestIdx = 0;
  let bestScore = -1;
  let bestColumns: BankStatementColumnMap = {
    date: -1,
    valueDate: -1,
    description: -1,
    reference: -1,
    debit: -1,
    credit: -1,
    amount: -1,
    balance: -1,
    drCr: -1,
  };

  for (let i = 0; i < scanLimit; i++) {
    const row = rows[i];
    if (!row || row.length < 3) {
      continue;
    }

    const cols = detectColumnsFromHeader(row);
    let score = 0;
    if (cols.date !== -1) score += 3;
    if (cols.description !== -1) score += 2;
    if (cols.debit !== -1 || cols.credit !== -1 || cols.amount !== -1) score += 3;
    if (cols.debit !== -1 && cols.credit !== -1) score += 1;
    if (cols.reference !== -1) score += 1;
    if (cols.balance !== -1) score += 1;

    if (score > bestScore && cols.date !== -1) {
      bestScore = score;
      bestIdx = i;
      bestColumns = cols;
    }
  }

  return { headerRowIndex: bestIdx, columns: bestColumns };
}

function extractInlineReference(description: string): string {
  const text = (description ?? '').trim();
  if (!text) {
    return '';
  }

  // Common Indian UTR / NEFT / IMPS / UPI / CHQ references embedded in narration
  const patterns = [
    /(?:UTR|IMPS|NEFT|RTGS|UPI|CHQ|REF)[/\s:-]*([A-Z0-9]{6,22})/i,
    /\b([A-Z]{4}\d{8,18})\b/,
    /\b(\d{10,16})\b/,
  ];

  for (const re of patterns) {
    const m = re.exec(text);
    if (m?.[1]) {
      return m[1];
    }
  }

  return '';
}

export function parseBankStatementCsv(
  csvText: string,
  override?: {
    headerRowIndex?: number;
    columns?: Partial<BankStatementColumnMap>;
  }
): ParsedBankStatement {
  const cleanText = (csvText ?? '').replace(/^\uFEFF/, '').trim();
  if (!cleanText) {
    return {
      headerRowIndex: 0,
      headers: [],
      columns: detectColumnsFromHeader([]),
      rows: [],
      skippedRows: 0,
    };
  }

  const rawRows = parseCSV(cleanText).filter((r) =>
    r.some((cell) => (cell ?? '').trim().length > 0)
  );
  if (!rawRows.length) {
    return {
      headerRowIndex: 0,
      headers: [],
      columns: detectColumnsFromHeader([]),
      rows: [],
      skippedRows: 0,
    };
  }

  const detected = detectBankStatementHeader(rawRows);
  const headerRowIndex = override?.headerRowIndex ?? detected.headerRowIndex;
  const headers = (rawRows[headerRowIndex] ?? []).map((h) => h.trim());
  const columns: BankStatementColumnMap = {
    ...(override?.headerRowIndex !== undefined
      ? detectColumnsFromHeader(headers)
      : detected.columns),
    ...override?.columns,
  };

  const parsedRows: BankStatementRow[] = [];
  let skippedRows = 0;

  for (let i = headerRowIndex + 1; i < rawRows.length; i++) {
    const raw = rawRows[i];
    const rawDate = columns.date >= 0 ? raw[columns.date] ?? '' : '';
    const rawValueDate =
      columns.valueDate >= 0 ? raw[columns.valueDate] ?? '' : '';

    const date = parseBankDate(rawDate) || parseBankDate(rawValueDate);
    if (!date) {
      skippedRows++;
      continue;
    }

    const valueDate = parseBankDate(rawValueDate) || date;
    const description =
      columns.description >= 0 ? (raw[columns.description] ?? '').trim() : '';
    const explicitRef =
      columns.reference >= 0 ? (raw[columns.reference] ?? '').trim() : '';
    const reference = explicitRef || extractInlineReference(description);

    let debit = 0;
    let credit = 0;

    if (columns.debit >= 0 || columns.credit >= 0) {
      debit =
        columns.debit >= 0
          ? Math.abs(parseBankAmount(raw[columns.debit] ?? ''))
          : 0;
      credit =
        columns.credit >= 0
          ? Math.abs(parseBankAmount(raw[columns.credit] ?? ''))
          : 0;
    } else if (columns.amount >= 0) {
      const amt = parseBankAmount(raw[columns.amount] ?? '');
      const drCrRaw =
        columns.drCr >= 0 ? (raw[columns.drCr] ?? '').trim().toUpperCase() : '';
      if (drCrRaw === 'DR' || drCrRaw === 'DEBIT' || drCrRaw === 'W') {
        debit = Math.abs(amt);
      } else if (drCrRaw === 'CR' || drCrRaw === 'CREDIT' || drCrRaw === 'D') {
        credit = Math.abs(amt);
      } else if (amt < 0) {
        debit = Math.abs(amt);
      } else {
        credit = amt;
      }
    }

    const netAmount = Math.round((credit - debit) * 100) / 100;
    if (Math.abs(netAmount) < 0.005) {
      skippedRows++;
      continue;
    }

    const balance =
      columns.balance >= 0 && (raw[columns.balance] ?? '').trim()
        ? parseBankAmount(raw[columns.balance] ?? '')
        : undefined;

    parsedRows.push({
      rowIndex: i + 1,
      date,
      valueDate,
      description,
      reference,
      debit,
      credit,
      amount: netAmount,
      balance,
      raw,
    });
  }

  return {
    headerRowIndex,
    headers,
    columns,
    rows: parsedRows,
    skippedRows,
  };
}

function daysBetweenYmd(a: string, b: string): number {
  const ta = Date.parse(`${a}T00:00:00Z`);
  const tb = Date.parse(`${b}T00:00:00Z`);
  if (!Number.isFinite(ta) || !Number.isFinite(tb)) {
    return 9999;
  }
  return Math.round(Math.abs(ta - tb) / 86400000);
}

function normalizeToken(s: string): string {
  return (s ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .trim();
}

export function scorePaymentCandidate(
  row: BankStatementRow,
  payment: PaymentCandidate,
  bankAccount: string
): ReconciliationCandidateScore | null {
  const rowIsReceive = row.amount > 0;
  if (rowIsReceive && payment.paymentType !== PaymentTypeEnum.Receive) {
    return null;
  }
  if (!rowIsReceive && payment.paymentType !== PaymentTypeEnum.Pay) {
    return null;
  }

  const bankLeg =
    payment.paymentType === PaymentTypeEnum.Receive
      ? payment.paymentAccount
      : payment.account;
  if (bankAccount && bankLeg && bankLeg !== bankAccount) {
    return null;
  }

  const rowAbs = Math.abs(row.amount);
  if (Math.abs(payment.amount - rowAbs) > 0.01) {
    return null;
  }

  const refNorm = normalizeToken(payment.referenceId);
  const rowRefNorm = normalizeToken(row.reference);
  const rowDescNorm = normalizeToken(row.description);
  const refMatch =
    refNorm.length >= 4 &&
    ((rowRefNorm.length >= 4 &&
      (rowRefNorm.includes(refNorm) || refNorm.includes(rowRefNorm))) ||
      rowDescNorm.includes(refNorm));

  const targetDate = row.valueDate || row.date;
  const daysDiff = daysBetweenYmd(targetDate, payment.date);
  if (daysDiff > 30 && !refMatch) {
    return null;
  }

  let score = 50;
  const reasons: string[] = ['Exact amount'];

  if (refMatch) {
    score += 35;
    reasons.push('Reference match');
  }

  const partyTokens = (payment.party ?? '')
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length >= 3);
  const descLower = (row.description ?? '').toLowerCase();
  if (partyTokens.some((tok) => descLower.includes(tok))) {
    score += 10;
    reasons.push('Party name in narration');
  }

  if (daysDiff === 0) {
    score += 15;
    reasons.push('Same date');
  } else if (daysDiff <= 2) {
    score += 12;
    reasons.push(`Within ${daysDiff}d`);
  } else if (daysDiff <= 7) {
    score += 7;
    reasons.push(`Within ${daysDiff}d`);
  } else if (daysDiff <= 15) {
    score += 3;
    reasons.push(`Within ${daysDiff}d`);
  }

  return {
    payment,
    score: Math.min(100, score),
    reason: reasons.join(' · '),
  };
}

export function matchBankStatementRows(
  rows: BankStatementRow[],
  payments: PaymentCandidate[],
  bankAccount: string,
  defaultPaymentMethod = 'Bank'
): ReconciliationMatch[] {
  const rowCandidates = rows.map((row) =>
    payments
      .map((p) => scorePaymentCandidate(row, p, bankAccount))
      .filter((x): x is ReconciliationCandidateScore => x !== null)
      .sort((a, b) => b.score - a.score)
  );

  // Greedy 1-to-1 matching ordered by highest candidate score across all rows
  const allPairs: {
    rowIdx: number;
    candIdx: number;
    score: number;
  }[] = [];
  rowCandidates.forEach((cands, rowIdx) => {
    cands.forEach((cand, candIdx) => {
      allPairs.push({ rowIdx, candIdx, score: cand.score });
    });
  });
  allPairs.sort((a, b) => b.score - a.score);

  const assignedRows = new Map<number, ReconciliationCandidateScore>();
  const usedPayments = new Set<string>();

  for (const pair of allPairs) {
    if (assignedRows.has(pair.rowIdx)) {
      continue;
    }
    const cand = rowCandidates[pair.rowIdx][pair.candIdx];
    if (usedPayments.has(cand.payment.name)) {
      continue;
    }
    assignedRows.set(pair.rowIdx, cand);
    usedPayments.add(cand.payment.name);
  }

  return rows.map((row, idx) => {
    const chosen = assignedRows.get(idx) ?? null;
    const candidates = rowCandidates[idx];

    if (chosen) {
      const alreadyCleared = !!chosen.payment.clearanceDate;
      return {
        row,
        status: alreadyCleared ? 'cleared' : 'matched',
        matchedPaymentName: chosen.payment.name,
        matchScore: chosen.score,
        matchReason: alreadyCleared
          ? `${chosen.reason} · Already cleared (${chosen.payment.clearanceDate})`
          : chosen.reason,
        candidates,
        action: alreadyCleared ? 'skip' : 'reconcile',
        createParty: '',
        createPaymentMethod: defaultPaymentMethod,
      };
    }

    return {
      row,
      status: 'unmatched',
      matchedPaymentName: null,
      matchScore: 0,
      matchReason: 'No matching payment found',
      candidates,
      action: 'skip',
      createParty: '',
      createPaymentMethod: defaultPaymentMethod,
    };
  });
}

function toYmdDate(val: unknown): string {
  if (!val) {
    return '';
  }
  if (val instanceof Date) {
    if (Number.isNaN(val.getTime())) {
      return '';
    }
    return val.toISOString().slice(0, 10);
  }
  return parseBankDate(String(val)) || String(val).slice(0, 10);
}

export async function loadPaymentCandidates(
  fyo: Fyo
): Promise<PaymentCandidate[]> {
  const rows = (await fyo.db.getAll(ModelNameEnum.Payment, {
    fields: [
      'name',
      'date',
      'party',
      'paymentType',
      'account',
      'paymentAccount',
      'paymentMethod',
      'referenceId',
      'clearanceDate',
      'amount',
    ],
    filters: { submitted: true, cancelled: false },
  })) as Record<string, unknown>[];

  return rows.map((r) => {
    const rawAmount = r.amount;
    const amount =
      typeof rawAmount === 'number'
        ? rawAmount
        : rawAmount && typeof (rawAmount as Money).float === 'number'
          ? (rawAmount as Money).float
          : Number(rawAmount ?? 0);

    return {
      name: String(r.name ?? ''),
      date: toYmdDate(r.date),
      party: String(r.party ?? ''),
      paymentType:
        (r.paymentType as PaymentTypeEnum) ?? PaymentTypeEnum.Receive,
      account: String(r.account ?? ''),
      paymentAccount: String(r.paymentAccount ?? ''),
      paymentMethod: String(r.paymentMethod ?? ''),
      referenceId: String(r.referenceId ?? ''),
      clearanceDate: toYmdDate(r.clearanceDate),
      amount,
    };
  });
}

export async function applyBankReconciliation(
  fyo: Fyo,
  bankAccount: string,
  matches: ReconciliationMatch[]
): Promise<ApplyReconciliationResult> {
  const result: ApplyReconciliationResult = {
    reconciled: 0,
    created: 0,
    skipped: 0,
    errors: [],
  };

  for (const item of matches) {
    try {
      if (item.action === 'skip') {
        result.skipped++;
        continue;
      }

      if (item.action === 'reconcile') {
        if (!item.matchedPaymentName) {
          result.skipped++;
          continue;
        }

        const paymentDoc = (await fyo.doc.getDoc(
          ModelNameEnum.Payment,
          item.matchedPaymentName
        )) as Payment;
        const updates: DocValueMap = {
          clearanceDate: new Date(`${item.row.valueDate || item.row.date}T00:00:00`),
        };
        if (item.row.reference && !paymentDoc.referenceId) {
          updates.referenceId = item.row.reference;
        }
        if (!paymentDoc.referenceDate) {
          updates.referenceDate = new Date(`${item.row.date}T00:00:00`);
        }

        await paymentDoc.setAndSync(updates);
        result.reconciled++;
        continue;
      }

      if (item.action === 'create') {
        if (!item.createParty) {
          result.errors.push({
            rowIndex: item.row.rowIndex,
            message: 'Party is required to create a Payment.',
          });
          continue;
        }

        const isReceive = item.row.amount > 0;
        const paymentType = isReceive
          ? PaymentTypeEnum.Receive
          : PaymentTypeEnum.Pay;
        const absAmount = Math.abs(item.row.amount);
        const partyDoc = await fyo.doc.getDoc(
          ModelNameEnum.Party,
          item.createParty
        );
        const partyAccount = (partyDoc?.defaultAccount as string) || '';

        const paymentDoc = fyo.doc.getNewDoc(ModelNameEnum.Payment, {
          party: item.createParty,
          date: new Date(`${item.row.date}T00:00:00`),
          paymentType,
          paymentMethod: item.createPaymentMethod || 'Bank',
          amount: fyo.pesa(absAmount),
          clearanceDate: new Date(`${item.row.valueDate || item.row.date}T00:00:00`),
          referenceId:
            item.row.reference ||
            item.row.description.slice(0, 60) ||
            `BR-${item.row.date}`,
          referenceDate: new Date(`${item.row.date}T00:00:00`),
        }) as Payment;

        await paymentDoc.runFormulas();

        if (isReceive) {
          paymentDoc.paymentAccount = bankAccount;
          if (partyAccount) {
            paymentDoc.account = partyAccount;
          }
        } else {
          paymentDoc.account = bankAccount;
          if (partyAccount) {
            paymentDoc.paymentAccount = partyAccount;
          }
        }

        await paymentDoc.sync();
        await paymentDoc.submit();
        result.created++;
      }
    } catch (err) {
      result.errors.push({
        rowIndex: item.row.rowIndex,
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return result;
}
