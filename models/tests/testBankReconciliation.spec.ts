import test from 'tape';
import { closeTestFyo, getTestFyo, setupTestFyo } from 'tests/helpers';
import {
  applyBankReconciliation,
  loadPaymentCandidates,
  matchBankStatementRows,
  parseBankAmount,
  parseBankDate,
  parseBankStatementCsv,
  PaymentCandidate,
} from 'models/bankReconciliation';
import { PaymentTypeEnum } from 'models/baseModels/Payment/types';
import { ModelNameEnum } from 'models/types';
import { Payment } from 'models/baseModels/Payment/Payment';

test('parseBankDate normalizes common Indian & ISO bank date formats', (t) => {
  t.equal(parseBankDate('2026-04-05'), '2026-04-05', 'ISO date');
  t.equal(parseBankDate('05/04/2026'), '2026-04-05', 'DD/MM/YYYY');
  t.equal(parseBankDate('05-04-2026'), '2026-04-05', 'DD-MM-YYYY');
  t.equal(parseBankDate('05 Apr 2026'), '2026-04-05', 'DD MMM YYYY');
  t.equal(parseBankDate('05-Apr-26'), '2026-04-05', 'DD-MMM-YY');
  t.equal(parseBankDate('not-a-date'), '', 'invalid date returns empty');
  t.end();
});

test('parseBankAmount handles commas, currency symbols, Dr/Cr and parentheses', (t) => {
  t.equal(parseBankAmount('1,25,000.50'), 125000.5, 'Indian commas');
  t.equal(parseBankAmount('₹ 2,400.00'), 2400, 'Rupee symbol');
  t.equal(parseBankAmount('(450.25)'), -450.25, 'parentheses negative');
  t.equal(parseBankAmount('750.00 Dr'), -750, 'trailing Dr suffix');
  t.equal(parseBankAmount('750.00 Cr'), 750, 'trailing Cr suffix');
  t.equal(parseBankAmount('-'), 0, 'dash parses as 0');
  t.end();
});

test('parseBankStatementCsv handles preamble metadata rows and Debit/Credit columns', (t) => {
  const csv = [
    'Account Holder,Sharma Traders',
    'Account Number,001122334455',
    '',
    'Txn Date,Value Date,Narration,Chq/Ref No,Debit,Credit,Balance',
    '05/04/2026,05/04/2026,NEFT CR-HDFC000123-ACME CORP,UTR99887766,,11800.00,111800.00',
    '07-Apr-2026,07-Apr-2026,IMPS/DR/SUPPLIER B,REF445566,5900.00,,105900.00',
    '08/04/2026,08/04/2026,ZERO ROW,,0,0,105900.00',
  ].join('\n');

  const parsed = parseBankStatementCsv(csv);
  t.equal(parsed.headerRowIndex, 2, 'detects header row after bank metadata');
  t.equal(parsed.rows.length, 2, 'parses 2 non-zero statement rows');
  t.equal(parsed.rows[0].amount, 11800, 'credit parsed as positive amount');
  t.equal(parsed.rows[0].reference, 'UTR99887766', 'reference column extracted');
  t.equal(parsed.rows[1].amount, -5900, 'debit parsed as negative amount');
  t.equal(parsed.rows[1].date, '2026-04-07', 'value/txn date normalized');
  t.end();
});

test('parseBankStatementCsv handles single Amount + Dr/Cr column & inline UTR', (t) => {
  const csv = [
    'Transaction Date,Particulars,Amount,Dr/Cr',
    '2026-05-01,UPI/987654321012/Payment from Patel,2500.00,CR',
    '2026-05-02,RTGS/UTR8877665544/Vendor Settlement,1200.50,DR',
  ].join('\n');

  const parsed = parseBankStatementCsv(csv);
  t.equal(parsed.rows.length, 2, 'parses single-amount rows');
  t.equal(parsed.rows[0].amount, 2500, 'CR mapped positive');
  t.equal(
    parsed.rows[0].reference,
    '987654321012',
    'extracts inline UPI reference'
  );
  t.equal(parsed.rows[1].amount, -1200.5, 'DR mapped negative');
  t.end();
});

test('matchBankStatementRows matches 1-to-1 by amount, direction, reference, and date', (t) => {
  const parsed = parseBankStatementCsv(
    [
      'Date,Narration,Ref No,Debit,Credit',
      '05/04/2026,NEFT from Acme,UTR112233,,1000',
      '06/04/2026,Transfer to Beta,CHQ5566,500,',
      '09/04/2026,Bank Charges,,250,',
    ].join('\n')
  );

  const candidates: PaymentCandidate[] = [
    {
      name: 'PAY-001',
      date: '2026-04-05',
      party: 'Acme Corp',
      paymentType: PaymentTypeEnum.Receive,
      account: 'Debtors',
      paymentAccount: 'HDFC Bank',
      paymentMethod: 'Bank',
      referenceId: 'UTR112233',
      clearanceDate: '',
      amount: 1000,
    },
    {
      name: 'PAY-002',
      date: '2026-04-07',
      party: 'Beta Traders',
      paymentType: PaymentTypeEnum.Pay,
      account: 'HDFC Bank',
      paymentAccount: 'Creditors',
      paymentMethod: 'Bank',
      referenceId: '',
      clearanceDate: '2026-04-07',
      amount: 500,
    },
  ];

  const matches = matchBankStatementRows(parsed.rows, candidates, 'HDFC Bank');
  t.equal(matches[0].status, 'matched', 'first row matched');
  t.equal(matches[0].matchedPaymentName, 'PAY-001', 'matched PAY-001');
  t.equal(matches[0].action, 'reconcile', 'defaults to reconcile');

  t.equal(matches[1].status, 'cleared', 'second row marked already cleared');
  t.equal(matches[1].action, 'skip', 'already cleared defaults to skip');

  t.equal(matches[2].status, 'unmatched', 'third row unmatched');
  t.equal(matches[2].action, 'skip', 'unmatched defaults to skip until configured');
  t.end();
});

const fyo = getTestFyo();
setupTestFyo(fyo, __filename);

test('applyBankReconciliation reconciles existing Payment and creates new Payment in Fyo', async (t) => {
  const bankAccount = 'HDFC Current';
  const bankAccDoc = fyo.doc.getNewDoc(ModelNameEnum.Account, {
    name: bankAccount,
    accountType: 'Bank',
    rootType: 'Asset',
    parentAccount: 'Bank Accounts',
  });
  await bankAccDoc.sync();

  const transferMethod = fyo.doc.getNewDoc(ModelNameEnum.PaymentMethod, {
    name: 'Bank Transfer',
    type: 'Transfer',
    account: bankAccount,
  });
  await transferMethod.sync();

  const customer = fyo.doc.getNewDoc(ModelNameEnum.Party, {
    name: 'Customer One',
    role: 'Customer',
  });
  await customer.sync();

  const supplier = fyo.doc.getNewDoc(ModelNameEnum.Party, {
    name: 'Vendor One',
    role: 'Supplier',
  });
  await supplier.sync();

  const existingPay = fyo.doc.getNewDoc(ModelNameEnum.Payment, {
    party: 'Customer One',
    date: new Date('2026-04-05T00:00:00'),
    paymentType: PaymentTypeEnum.Receive,
    paymentMethod: 'Bank Transfer',
    amount: fyo.pesa(1500),
  }) as Payment;
  await existingPay.runFormulas();
  existingPay.paymentAccount = bankAccount;
  await existingPay.sync();
  await existingPay.submit();

  const parsed = parseBankStatementCsv(
    [
      'Date,Narration,Ref,Debit,Credit',
      '05/04/2026,NEFT Customer One,UTR777001,,1500',
      '08/04/2026,Paid Vendor One,UTR888002,800,',
    ].join('\n')
  );

  const candidates = await loadPaymentCandidates(fyo);
  const matches = matchBankStatementRows(
    parsed.rows,
    candidates,
    bankAccount,
    'Bank'
  );

  t.equal(matches[0].status, 'matched', 'existing payment matched');
  t.equal(
    matches[0].matchedPaymentName,
    existingPay.name,
    'matched existing payment name'
  );

  matches[1].action = 'create';
  matches[1].createParty = 'Vendor One';
  matches[1].createPaymentMethod = 'Bank';

  const applyResult = await applyBankReconciliation(fyo, bankAccount, matches);
  t.deepEqual(applyResult.errors, [], 'no errors during reconciliation');
  t.equal(applyResult.reconciled, 1, 'reconciled 1 payment');
  t.equal(applyResult.created, 1, 'created 1 payment');

  const refreshed = (await fyo.doc.getDoc(
    ModelNameEnum.Payment,
    existingPay.name!
  )) as Payment;
  t.equal(
    refreshed.referenceId,
    'UTR777001',
    'updated referenceId on reconciled payment'
  );
  t.ok(refreshed.clearanceDate, 'set clearanceDate on reconciled payment');

  const allPayments = await loadPaymentCandidates(fyo);
  const createdPay = allPayments.find((p) => p.referenceId === 'UTR888002');
  t.ok(createdPay, 'created payment persisted and submitted');
  t.equal(
    createdPay?.paymentType,
    PaymentTypeEnum.Pay,
    'debit created Pay payment'
  );
  t.equal(
    createdPay?.account,
    bankAccount,
    'debit payment credited bankAccount'
  );
  t.equal(createdPay?.amount, 800, 'created payment amount matches');
});

closeTestFyo(fyo, __filename);
