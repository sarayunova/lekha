import { ModelNameEnum } from 'models/types';
import { AccountsPayableAging } from 'reports/AccountsPayableAging';
import { AccountsReceivableAging } from 'reports/AccountsReceivableAging';
import { classifyAgingBuckets, computeAgeDays } from 'reports/AgingReport';
import test from 'tape';
import { closeTestFyo, getTestFyo, setupTestFyo } from 'tests/helpers';

test('classifyAgingBuckets & computeAgeDays distribute across standard 30-day buckets', (t) => {
  const asOn = new Date('2026-07-01T00:00:00Z');
  t.equal(computeAgeDays(new Date('2026-06-20T00:00:00Z'), asOn), 11);
  t.equal(computeAgeDays(new Date('2026-08-01T00:00:00Z'), asOn), 0);

  t.deepEqual(classifyAgingBuckets(100, 15), {
    bucket0To30: 100,
    bucket31To60: 0,
    bucket61To90: 0,
    bucket90Plus: 0,
    outstanding: 100,
  });
  t.deepEqual(classifyAgingBuckets(200, 45), {
    bucket0To30: 0,
    bucket31To60: 200,
    bucket61To90: 0,
    bucket90Plus: 0,
    outstanding: 200,
  });
  t.deepEqual(classifyAgingBuckets(300, 75), {
    bucket0To30: 0,
    bucket31To60: 0,
    bucket61To90: 300,
    bucket90Plus: 0,
    outstanding: 300,
  });
  t.deepEqual(classifyAgingBuckets(400, 120), {
    bucket0To30: 0,
    bucket31To60: 0,
    bucket61To90: 0,
    bucket90Plus: 400,
    outstanding: 400,
  });
  t.end();
});

const fyo = getTestFyo();
setupTestFyo(fyo, __filename);

test('AccountsReceivableAging & AccountsPayableAging summarize overdue invoices and buckets', async (t) => {
  const customer = fyo.doc.getNewDoc(ModelNameEnum.Party, {
    name: 'Aging Customer',
    role: 'Customer',
  });
  await customer.sync();

  const supplier = fyo.doc.getNewDoc(ModelNameEnum.Party, {
    name: 'Aging Supplier',
    role: 'Supplier',
  });
  await supplier.sync();

  const item = fyo.doc.getNewDoc(ModelNameEnum.Item, {
    name: 'Aging Widget',
    rate: fyo.pesa(100),
    for: 'Both',
  });
  await item.sync();

  // Create two submitted SalesInvoices at different ages
  const sinvRecent = fyo.doc.getNewDoc(ModelNameEnum.SalesInvoice, {
    party: 'Aging Customer',
    date: new Date('2026-06-20T00:00:00Z'),
    items: [{ item: 'Aging Widget', quantity: 2, rate: fyo.pesa(100) }],
  });
  await sinvRecent.sync();
  await sinvRecent.submit();

  const sinvOld = fyo.doc.getNewDoc(ModelNameEnum.SalesInvoice, {
    party: 'Aging Customer',
    date: new Date('2026-04-15T00:00:00Z'),
    items: [{ item: 'Aging Widget', quantity: 5, rate: fyo.pesa(100) }],
  });
  await sinvOld.sync();
  await sinvOld.submit();

  // Draft invoice should be ignored
  const sinvDraft = fyo.doc.getNewDoc(ModelNameEnum.SalesInvoice, {
    party: 'Aging Customer',
    date: new Date('2026-06-25T00:00:00Z'),
    items: [{ item: 'Aging Widget', quantity: 1, rate: fyo.pesa(100) }],
  });
  await sinvDraft.sync();

  // PurchaseInvoice for AccountsPayableAging
  const pinv = fyo.doc.getNewDoc(ModelNameEnum.PurchaseInvoice, {
    party: 'Aging Supplier',
    date: new Date('2026-05-01T00:00:00Z'),
    items: [{ item: 'Aging Widget', quantity: 3, rate: fyo.pesa(100) }],
  });
  await pinv.sync();
  await pinv.submit();

  const ar = new AccountsReceivableAging(fyo);
  await ar.initialize();
  await ar.set('asOnDate', '2026-07-01');

  t.equal(ar.reportData.length, 3, '2 submitted invoices + 1 total row');
  t.equal(ar.reportData[0].cells[7].rawValue, 500, 'April invoice in 61-90 bucket');
  t.equal(ar.reportData[1].cells[5].rawValue, 200, 'June invoice in 0-30 bucket');
  t.equal(ar.reportData[2].cells[9].rawValue, 700, 'total outstanding 700');

  await ar.set('summaryByParty', true);
  t.equal(ar.reportData.length, 2, '1 aggregated party row + 1 total row');
  t.equal(ar.reportData[0].cells[1].rawValue, 200, 'party 0-30 total');
  t.equal(ar.reportData[0].cells[3].rawValue, 500, 'party 61-90 total');
  t.equal(ar.reportData[0].cells[5].rawValue, 700, 'party outstanding total');

  const ap = new AccountsPayableAging(fyo);
  await ap.initialize();
  await ap.set('asOnDate', '2026-07-01');
  t.equal(ap.reportData.length, 2, '1 purchase invoice + 1 total row');
  t.equal(ap.reportData[0].cells[7].rawValue, 300, 'May purchase invoice in 61-90 bucket');
});

closeTestFyo(fyo, __filename);
