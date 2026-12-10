import { Fyo } from 'fyo';
import { Doc } from 'fyo/model/doc';
import { Action } from 'fyo/model/types';
import { SalesInvoice } from 'models/baseModels/SalesInvoice/SalesInvoice';
import { ModelNameEnum } from 'models/types';
import {
  buildEInvoicePayload,
  buildEWayBillPayload,
  GstInvoiceInput,
  GstInvoiceItemInput,
  GstPartyDetailsInput,
} from 'regional/in/gstCompliance';
import { BaseGSTR } from 'reports/GoodsAndServiceTax/BaseGSTR';
import { saveExportData } from 'reports/commonExporter';
import { showDialog, showToast } from 'src/utils/interactive';
import { getSavePath } from 'src/utils/ui';

async function loadAddressDetails(
  fyo: Fyo,
  addressName?: string
): Promise<Partial<GstPartyDetailsInput>> {
  if (!addressName) {
    return {};
  }
  const addr = await fyo.doc.getDoc(ModelNameEnum.Address, addressName);
  return {
    addressLine1: addr.addressLine1 as string | undefined,
    addressLine2: addr.addressLine2 as string | undefined,
    city: addr.city as string | undefined,
    state: addr.state as string | undefined,
    pos: addr.pos as string | undefined,
    postalCode: addr.postalCode as string | undefined,
    phone: addr.phone as string | undefined,
    email: addr.emailAddress as string | undefined,
  };
}

export async function salesInvoiceToGstInput(
  doc: SalesInvoice
): Promise<GstInvoiceInput> {
  const fyo = doc.fyo;
  await doc.load();

  const accountingSettings = fyo.singles.AccountingSettings;
  const printSettings = fyo.singles.PrintSettings;

  const sellerAddr = await loadAddressDetails(
    fyo,
    printSettings?.address
  );
  const seller: GstPartyDetailsInput = {
    gstin: accountingSettings?.gstin as string | undefined,
    legalName:
      printSettings?.companyName ||
      (accountingSettings?.companyName as string | undefined),
    phone: printSettings?.phone,
    email: printSettings?.email,
    ...sellerAddr,
  };

  const partyName = doc.party;
  const partyDoc = partyName
    ? await fyo.doc.getDoc(ModelNameEnum.Party, partyName)
    : undefined;
  const buyerAddr = await loadAddressDetails(
    fyo,
    partyDoc?.address as string | undefined
  );
  const buyer: GstPartyDetailsInput = {
    gstin: partyDoc?.gstin as string | undefined,
    legalName: partyName,
    phone: partyDoc?.phone as string | undefined,
    email: partyDoc?.email as string | undefined,
    ...buyerAddr,
  };

  const items: GstInvoiceItemInput[] = [];
  for (const row of doc.items ?? []) {
    let hsnCode = (row.get('hsnCode') as string | number | undefined) ?? '';
    if (!hsnCode && row.item) {
      const itemDoc = await fyo.doc.getDoc(ModelNameEnum.Item, row.item);
      hsnCode = (itemDoc.get('hsnCode') as string | number | undefined) ?? '';
    }
    items.push({
      item: row.item ?? '',
      description: row.description,
      hsnCode,
      qty: row.quantity ?? row.qty ?? 1,
      unit: row.unit,
      rate: row.rate?.float ?? 0,
      amount: row.amount?.float ?? 0,
      tax: row.tax,
    });
  }

  return {
    docNo: doc.name ?? '',
    date: String(doc.date ?? ''),
    isReturn: Boolean(doc.isReturn),
    grandTotal: doc.grandTotal?.float ?? 0,
    netTotal: doc.netTotal?.float ?? 0,
    discount: doc.getTotalDiscount?.().float ?? 0,
    seller,
    buyer,
    items,
    transMode: (doc.get('transMode') as '1' | '2' | '3' | '4') ?? '1',
    transDistance: (doc.get('transDistance') as number | undefined) ?? 0,
    transporterId: doc.get('transporterId') as string | undefined,
    transporterName: doc.get('transporterName') as string | undefined,
    transDocNo: doc.get('transDocNo') as string | undefined,
    transDocDate: doc.get('transDocDate') as string | undefined,
    vehicleNo: doc.get('vehicleNo') as string | undefined,
  };
}

export async function exportGstComplianceJson(
  fyo: Fyo,
  invoices: SalesInvoice[],
  kind: 'einvoice' | 'ewaybill',
  defaultBaseName: string
): Promise<boolean> {
  if (!invoices.length) {
    await showDialog({
      title: fyo.t`Nothing to Export`,
      detail: fyo.t`No submitted Sales Invoices found for export.`,
      type: 'info',
    });
    return false;
  }

  const inputs: GstInvoiceInput[] = [];
  for (const inv of invoices) {
    inputs.push(await salesInvoiceToGstInput(inv));
  }

  const result =
    kind === 'einvoice'
      ? buildEInvoicePayload(inputs)
      : buildEWayBillPayload(inputs);

  if (result.errors.length || !result.payload) {
    await showDialog({
      title: fyo.t`Missing GST Compliance Details`,
      detail: result.errors.slice(0, 8).join('\n'),
      type: 'error',
    });
    return false;
  }

  const { filePath, canceled } = await getSavePath(defaultBaseName, 'json');
  if (canceled || !filePath) {
    return false;
  }

  await saveExportData(JSON.stringify(result.payload, null, 2), filePath);
  showToast({
    type: 'success',
    message:
      kind === 'einvoice'
        ? fyo.t`e-Invoice JSON exported`
        : fyo.t`e-Way Bill JSON exported`,
  });
  return true;
}

export function getGSTRComplianceExportActions(report: BaseGSTR): Action[] {
  if (report.gstrType !== 'GSTR-1') {
    return [];
  }

  return [
    {
      group: report.fyo.t`Export`,
      label: report.fyo.t`e-Invoice JSON`,
      action: async () => {
        const names = (report.gstrRows ?? []).map((r) => r.invNo);
        const docs: SalesInvoice[] = [];
        for (const name of names) {
          const doc = (await report.fyo.doc.getDoc(
            ModelNameEnum.SalesInvoice,
            name
          )) as SalesInvoice;
          docs.push(doc);
        }
        await exportGstComplianceJson(
          report.fyo,
          docs,
          'einvoice',
          `${report.reportName}-einvoice`
        );
      },
    },
    {
      group: report.fyo.t`Export`,
      label: report.fyo.t`e-Way Bill JSON`,
      action: async () => {
        const names = (report.gstrRows ?? []).map((r) => r.invNo);
        const docs: SalesInvoice[] = [];
        for (const name of names) {
          const doc = (await report.fyo.doc.getDoc(
            ModelNameEnum.SalesInvoice,
            name
          )) as SalesInvoice;
          docs.push(doc);
        }
        await exportGstComplianceJson(
          report.fyo,
          docs,
          'ewaybill',
          `${report.reportName}-ewaybill`
        );
      },
    },
  ];
}

export async function exportSingleInvoiceCompliance(
  doc: Doc,
  kind: 'einvoice' | 'ewaybill'
): Promise<boolean> {
  const sinv = doc as SalesInvoice;
  const suffix = kind === 'einvoice' ? 'einvoice' : 'ewaybill';
  return await exportGstComplianceJson(
    doc.fyo,
    [sinv],
    kind,
    `${doc.name ?? 'SalesInvoice'}-${suffix}`
  );
}
