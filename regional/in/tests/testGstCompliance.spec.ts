import test from 'tape';
import {
  buildEInvoicePayload,
  buildEWayBillPayload,
  isValidGstin,
  parseGstTaxRate,
  resolveStateCode,
} from 'regional/in/gstCompliance';

const VALID_SELLER = {
  gstin: '27AAAAA0000A1Z5',
  legalName: 'Acme Software Pvt Ltd',
  addressLine1: '101 MG Road',
  city: 'Mumbai',
  state: 'Maharashtra',
  postalCode: '400001',
};

const VALID_INTERSTATE_BUYER = {
  gstin: '29BBBBB1111B1Z6',
  legalName: 'Bangalore Retail Co',
  addressLine1: '42 Indiranagar',
  city: 'Bengaluru',
  state: 'Karnataka',
  postalCode: '560038',
};

test('isValidGstin & resolveStateCode work across GSTIN and state names', (t) => {
  t.equal(isValidGstin('27AAAAA0000A1Z5'), true);
  t.equal(isValidGstin('27aaaaa0000a1z5'), true);
  t.equal(isValidGstin('INVALID'), false);

  t.equal(resolveStateCode({ gstin: '29BBBBB1111B1Z6' }), '29');
  t.equal(resolveStateCode({ state: 'Maharashtra' }), '27');
  t.equal(resolveStateCode({ pos: 'Delhi' }), '07');
  t.equal(parseGstTaxRate('GST-18').rate, 18);
  t.equal(parseGstTaxRate('IGST-12').isIgstTemplate, true);
  t.end();
});

test('buildEInvoicePayload generates valid NIC v1.1 JSON for inter-state B2B & credit note', (t) => {
  const res = buildEInvoicePayload([
    {
      docNo: 'SINV-2026-0001',
      date: '2026-10-15T10:30:00.000Z',
      grandTotal: 11800,
      netTotal: 10000,
      seller: VALID_SELLER,
      buyer: VALID_INTERSTATE_BUYER,
      items: [
        {
          item: 'Printer Toner',
          hsnCode: '84439990',
          qty: 10,
          unit: 'Unit',
          rate: 1000,
          amount: 10000,
          tax: 'IGST-18',
        },
      ],
      vehicleNo: 'mh01ab1234',
      transDistance: 980,
      transMode: '1',
    },
  ]);

  t.equal(res.errors.length, 0, 'no validation errors');
  t.ok(res.payload);
  const inv = res.payload![0];
  t.equal(inv.Version, '1.1');
  t.equal(inv.DocDtls.Typ, 'INV');
  t.equal(inv.DocDtls.Dt, '15/10/2026');
  t.equal(inv.SellerDtls.Stcd, '27');
  t.equal(inv.BuyerDtls.Stcd, '29');
  t.equal(inv.ItemList[0].HsnCd, '84439990');
  t.equal(inv.ItemList[0].IgstAmt, 1800);
  t.equal(inv.ItemList[0].CgstAmt, 0);
  t.equal(inv.ValDtls.IgstVal, 1800);
  t.equal(inv.ValDtls.TotInvVal, 11800);
  t.equal(inv.EwbDtls?.VehNo, 'MH01AB1234');
  t.equal(inv.EwbDtls?.Distance, 980);

  const crn = buildEInvoicePayload([
    {
      docNo: 'CRN-2026-0001',
      date: '2026-10-16',
      isReturn: true,
      grandTotal: -1180,
      netTotal: -1000,
      seller: VALID_SELLER,
      buyer: VALID_SELLER,
      items: [
        {
          item: 'Printer Toner',
          hsnCode: '8443',
          qty: -1,
          rate: 1000,
          amount: -1000,
          tax: 'GST-18',
        },
      ],
    },
  ]);
  t.equal(crn.errors.length, 0);
  t.equal(crn.payload![0].DocDtls.Typ, 'CRN');
  t.equal(crn.payload![0].ValDtls.CgstVal, 90);
  t.equal(crn.payload![0].ValDtls.SgstVal, 90);
  t.end();
});

test('buildEWayBillPayload supports URP unregistered buyer and rejects missing HSN/PIN', (t) => {
  const ok = buildEWayBillPayload([
    {
      docNo: 'SINV-100',
      date: '2026-10-20',
      grandTotal: 59000,
      netTotal: 50000,
      seller: VALID_SELLER,
      buyer: {
        legalName: 'Walk-in Buyer',
        addressLine1: '12 Main St',
        city: 'Pune',
        state: 'Maharashtra',
        postalCode: '411001',
      },
      items: [
        {
          item: 'Office Desk',
          hsnCode: '9403',
          qty: 5,
          rate: 10000,
          amount: 50000,
          tax: 'GST-18',
        },
      ],
      transDistance: 150,
      vehicleNo: 'MH12CD5678',
    },
  ]);

  t.equal(ok.errors.length, 0);
  const bill = ok.payload!.billLists[0];
  t.equal(ok.payload!.version, '1.0.082022');
  t.equal(bill.toGstin, 'URP');
  t.equal(bill.fromStateCode, 27);
  t.equal(bill.toStateCode, 27);
  t.equal(bill.cgstValue, 4500);
  t.equal(bill.sgstValue, 4500);
  t.equal(bill.transDistance, '150');

  const bad = buildEInvoicePayload([
    {
      docNo: 'SINV-BAD',
      date: '2026-10-20',
      grandTotal: 100,
      netTotal: 100,
      seller: { legalName: 'No Gstin' },
      buyer: { legalName: 'No Pin' },
      items: [{ item: 'Widget', hsnCode: '', qty: 1, rate: 100, amount: 100 }],
    },
  ]);
  t.ok(bad.errors.length >= 4, 'reports missing GSTIN, PIN, address, and HSN');
  t.end();
});
