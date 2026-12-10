import { ModelNameEnum } from 'models/types';
import test from 'tape';
import { closeTestFyo, getTestFyo, setupTestFyo } from 'tests/helpers';

const fyo = getTestFyo();
setupTestFyo(fyo, __filename);

test('rename updates primary record, Link fields, child tables, and DynamicLink references', async (t) => {
  const party = fyo.doc.getNewDoc(ModelNameEnum.Party, {
    name: 'Old Customer Name',
    role: 'Customer',
  });
  await party.sync();

  const item = fyo.doc.getNewDoc(ModelNameEnum.Item, {
    name: 'Old Widget',
    rate: fyo.pesa(250),
    for: 'Both',
  });
  await item.sync();

  const sinv = fyo.doc.getNewDoc(ModelNameEnum.SalesInvoice, {
    party: 'Old Customer Name',
    date: new Date('2026-06-01T00:00:00Z'),
    items: [{ item: 'Old Widget', quantity: 2, rate: fyo.pesa(250) }],
  });
  await sinv.sync();
  await sinv.submit();
  const invName = sinv.name!;

  // Rename Party
  await fyo.db.rename(
    ModelNameEnum.Party,
    'Old Customer Name',
    'New Customer Name'
  );

  // Rename Item
  await fyo.db.rename(ModelNameEnum.Item, 'Old Widget', 'New Widget');

  // Rename SalesInvoice itself (updates parent on SalesInvoiceItem and DynamicLink on AccountingLedgerEntry)
  await fyo.db.rename(ModelNameEnum.SalesInvoice, invName, 'SINV-RENAMED');

  fyo.doc.removeFromCache(ModelNameEnum.Party, 'Old Customer Name');
  fyo.doc.removeFromCache(ModelNameEnum.Item, 'Old Widget');
  fyo.doc.removeFromCache(ModelNameEnum.SalesInvoice, invName);

  const renamedParty = await fyo.doc.getDoc(
    ModelNameEnum.Party,
    'New Customer Name'
  );
  t.equal(renamedParty.name, 'New Customer Name', 'primary Party renamed');

  const renamedItem = await fyo.doc.getDoc(ModelNameEnum.Item, 'New Widget');
  t.equal(renamedItem.name, 'New Widget', 'primary Item renamed');

  const reloadedInv = await fyo.doc.getDoc(
    ModelNameEnum.SalesInvoice,
    'SINV-RENAMED'
  );
  t.equal(
    reloadedInv.party,
    'New Customer Name',
    'SalesInvoice Link to Party updated'
  );
  t.equal(
    (reloadedInv.items as { item: string; parent: string }[])[0].item,
    'New Widget',
    'SalesInvoiceItem Link to Item updated'
  );
  t.equal(
    (reloadedInv.items as { item: string; parent: string }[])[0].parent,
    'SINV-RENAMED',
    'child table parent updated'
  );

  const ledgerEntries = (await fyo.db.getAll(
    ModelNameEnum.AccountingLedgerEntry,
    {
      fields: ['name', 'party', 'referenceType', 'referenceName'],
      filters: { referenceName: 'SINV-RENAMED' },
    }
  )) as {
    name: string;
    party: string;
    referenceType: string;
    referenceName: string;
  }[];

  t.ok(ledgerEntries.length > 0, 'DynamicLink referenceName updated in GL');
  t.ok(
    ledgerEntries.every((e) => e.party === 'New Customer Name'),
    'Link party updated in GL'
  );
});

closeTestFyo(fyo, __filename);
