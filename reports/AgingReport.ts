import { Fyo, t } from 'fyo';
import { Action } from 'fyo/model/types';
import { DateTime } from 'luxon';
import { ModelNameEnum } from 'models/types';
import { Money } from 'pesa';
import { Field } from 'schemas/types';
import { QueryFilter } from 'utils/db/types';
import getCommonExportActions from './commonExporter';
import { Report } from './Report';
import { ColumnField, ReportCell, ReportData, ReportRow } from './types';

export type AgingSchema =
  | ModelNameEnum.SalesInvoice
  | ModelNameEnum.PurchaseInvoice;

export interface AgingBucketAmounts {
  bucket0To30: number;
  bucket31To60: number;
  bucket61To90: number;
  bucket90Plus: number;
  outstanding: number;
}

export interface RawAgingEntry extends AgingBucketAmounts {
  name: string;
  party: string;
  date: Date;
  ageDays: number;
  invoicedAmount: number;
}

function toFloat(val: unknown): number {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : 0;
  }
  if (val && typeof (val as Money).float === 'number') {
    return (val as Money).float;
  }
  const num = Number(val ?? 0);
  return Number.isFinite(num) ? num : 0;
}

function toDate(val: unknown): Date | null {
  if (val instanceof Date) {
    return Number.isNaN(val.getTime()) ? null : val;
  }
  if (!val) {
    return null;
  }
  const parsed = new Date(String(val));
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function classifyAgingBuckets(
  outstanding: number,
  ageDays: number
): AgingBucketAmounts {
  const result: AgingBucketAmounts = {
    bucket0To30: 0,
    bucket31To60: 0,
    bucket61To90: 0,
    bucket90Plus: 0,
    outstanding,
  };

  if (ageDays <= 30) {
    result.bucket0To30 = outstanding;
  } else if (ageDays <= 60) {
    result.bucket31To60 = outstanding;
  } else if (ageDays <= 90) {
    result.bucket61To90 = outstanding;
  } else {
    result.bucket90Plus = outstanding;
  }

  return result;
}

export function computeAgeDays(invoiceDate: Date, asOnDate: Date): number {
  const invDay = Date.UTC(
    invoiceDate.getUTCFullYear(),
    invoiceDate.getUTCMonth(),
    invoiceDate.getUTCDate()
  );
  const refDay = Date.UTC(
    asOnDate.getUTCFullYear(),
    asOnDate.getUTCMonth(),
    asOnDate.getUTCDate()
  );
  return Math.max(0, Math.floor((refDay - invDay) / 86400000));
}

export abstract class AgingReport extends Report {
  abstract schemaName: AgingSchema;

  asOnDate?: string;
  party?: string;
  summaryByParty = false;
  loading = false;

  constructor(fyo: Fyo) {
    super(fyo);
  }

  setDefaultFilters() {
    if (!this.asOnDate) {
      this.asOnDate = DateTime.now().toISODate();
    }
  }

  getActions(): Action[] {
    return getCommonExportActions(this);
  }

  getFilters(): Field[] {
    return [
      {
        fieldtype: 'Date',
        fieldname: 'asOnDate',
        label: t`As On Date`,
        placeholder: t`As On Date`,
      },
      {
        fieldtype: 'Link',
        target: 'Party',
        fieldname: 'party',
        label: t`Party`,
        placeholder: t`Party`,
      },
      {
        fieldtype: 'Check',
        fieldname: 'summaryByParty',
        label: t`Summary By Party`,
      },
    ] as Field[];
  }

  getColumns(): ColumnField[] {
    const cols: ColumnField[] = [];
    if (!this.summaryByParty) {
      cols.push({
        label: t`Invoice`,
        fieldtype: 'Link',
        fieldname: 'name',
        width: 1.2,
      });
    }

    cols.push({
      label: t`Party`,
      fieldtype: 'Link',
      fieldname: 'party',
      width: 1.4,
    });

    if (!this.summaryByParty) {
      cols.push(
        {
          label: t`Date`,
          fieldtype: 'Date',
          fieldname: 'date',
          width: 1,
        },
        {
          label: t`Age (Days)`,
          fieldtype: 'Int',
          fieldname: 'ageDays',
          align: 'right',
          width: 0.8,
        },
        {
          label: t`Invoiced`,
          fieldtype: 'Currency',
          fieldname: 'invoicedAmount',
          align: 'right',
          width: 1.15,
        }
      );
    }

    cols.push(
      {
        label: t`0-30 Days`,
        fieldtype: 'Currency',
        fieldname: 'bucket0To30',
        align: 'right',
        width: 1.15,
      },
      {
        label: t`31-60 Days`,
        fieldtype: 'Currency',
        fieldname: 'bucket31To60',
        align: 'right',
        width: 1.15,
      },
      {
        label: t`61-90 Days`,
        fieldtype: 'Currency',
        fieldname: 'bucket61To90',
        align: 'right',
        width: 1.15,
      },
      {
        label: t`90+ Days`,
        fieldtype: 'Currency',
        fieldname: 'bucket90Plus',
        align: 'right',
        width: 1.15,
      },
      {
        label: t`Outstanding`,
        fieldtype: 'Currency',
        fieldname: 'outstanding',
        align: 'right',
        width: 1.25,
      }
    );

    return cols;
  }

  async setReportData() {
    this.loading = true;
    try {
      const asOn = toDate(this.asOnDate) ?? new Date();
      const filters: QueryFilter = {
        submitted: true,
        cancelled: false,
      };
      if (this.party) {
        filters.party = this.party;
      }

      const docs = (await this.fyo.db.getAll(this.schemaName, {
        fields: ['name', 'party', 'date', 'grandTotal', 'outstandingAmount'],
        filters,
        orderBy: 'date',
        order: 'asc',
      })) as Record<string, unknown>[];

      const entries: RawAgingEntry[] = [];
      for (const d of docs) {
        const outstanding = toFloat(d.outstandingAmount);
        if (Math.abs(outstanding) < 0.005) {
          continue;
        }
        const docDate = toDate(d.date);
        if (!docDate || docDate.getTime() > asOn.getTime() + 86399999) {
          continue;
        }

        const ageDays = computeAgeDays(docDate, asOn);
        const buckets = classifyAgingBuckets(outstanding, ageDays);
        entries.push({
          name: String(d.name ?? ''),
          party: String(d.party ?? ''),
          date: docDate,
          ageDays,
          invoicedAmount: toFloat(d.grandTotal),
          ...buckets,
        });
      }

      this.reportData = this._buildReportRows(entries);
    } finally {
      this.loading = false;
    }
  }

  _buildReportRows(entries: RawAgingEntry[]): ReportData {
    if (!entries.length) {
      return [];
    }

    const currencyCell = (amount: number, bold = false): ReportCell => ({
      rawValue: amount,
      value: this.fyo.format(this.fyo.pesa(amount), 'Currency'),
      bold,
    });

    const totals: AgingBucketAmounts & { invoicedAmount: number } = {
      invoicedAmount: 0,
      bucket0To30: 0,
      bucket31To60: 0,
      bucket61To90: 0,
      bucket90Plus: 0,
      outstanding: 0,
    };

    for (const e of entries) {
      totals.invoicedAmount += e.invoicedAmount;
      totals.bucket0To30 += e.bucket0To30;
      totals.bucket31To60 += e.bucket31To60;
      totals.bucket61To90 += e.bucket61To90;
      totals.bucket90Plus += e.bucket90Plus;
      totals.outstanding += e.outstanding;
    }

    const rows: ReportRow[] = [];

    if (this.summaryByParty) {
      const partyMap = new Map<string, AgingBucketAmounts>();
      for (const e of entries) {
        const cur = partyMap.get(e.party) ?? {
          bucket0To30: 0,
          bucket31To60: 0,
          bucket61To90: 0,
          bucket90Plus: 0,
          outstanding: 0,
        };
        cur.bucket0To30 += e.bucket0To30;
        cur.bucket31To60 += e.bucket31To60;
        cur.bucket61To90 += e.bucket61To90;
        cur.bucket90Plus += e.bucket90Plus;
        cur.outstanding += e.outstanding;
        partyMap.set(e.party, cur);
      }

      for (const [party, agg] of partyMap.entries()) {
        rows.push({
          cells: [
            { rawValue: party, value: party },
            currencyCell(agg.bucket0To30),
            currencyCell(agg.bucket31To60),
            currencyCell(agg.bucket61To90),
            currencyCell(agg.bucket90Plus),
            currencyCell(agg.outstanding),
          ],
        });
      }

      rows.push({
        cells: [
          { rawValue: 'Total', value: t`Total`, bold: true },
          currencyCell(totals.bucket0To30, true),
          currencyCell(totals.bucket31To60, true),
          currencyCell(totals.bucket61To90, true),
          currencyCell(totals.bucket90Plus, true),
          currencyCell(totals.outstanding, true),
        ],
      });
      return rows;
    }

    for (const e of entries) {
      rows.push({
        cells: [
          { rawValue: e.name, value: e.name },
          { rawValue: e.party, value: e.party },
          {
            rawValue: e.date.toISOString(),
            value: this.fyo.format(e.date, 'Date'),
          },
          { rawValue: e.ageDays, value: String(e.ageDays) },
          currencyCell(e.invoicedAmount),
          currencyCell(e.bucket0To30),
          currencyCell(e.bucket31To60),
          currencyCell(e.bucket61To90),
          currencyCell(e.bucket90Plus),
          currencyCell(e.outstanding),
        ],
      });
    }

    rows.push({
      cells: [
        { rawValue: 'Total', value: t`Total`, bold: true },
        { rawValue: '', value: '' },
        { rawValue: '', value: '' },
        { rawValue: '', value: '' },
        currencyCell(totals.invoicedAmount, true),
        currencyCell(totals.bucket0To30, true),
        currencyCell(totals.bucket31To60, true),
        currencyCell(totals.bucket61To90, true),
        currencyCell(totals.bucket90Plus, true),
        currencyCell(totals.outstanding, true),
      ],
    });

    return rows;
  }
}
