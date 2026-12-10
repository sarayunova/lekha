import { DateTime } from 'luxon';
import { codeStateMap } from 'regional/in';
import { invertMap } from 'utils';

const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const PIN_REGEX = /^[1-9][0-9]{5}$/;

export interface GstPartyDetailsInput {
  gstin?: string;
  legalName?: string;
  tradeName?: string;
  addressLine1?: string;
  addressLine2?: string;
  city?: string;
  state?: string;
  pos?: string;
  postalCode?: string;
  phone?: string;
  email?: string;
}

export interface GstInvoiceItemInput {
  item: string;
  description?: string;
  hsnCode?: string | number;
  qty: number;
  unit?: string;
  rate: number;
  amount: number;
  discount?: number;
  tax?: string;
  isService?: boolean;
}

export interface GstInvoiceInput {
  docNo: string;
  date: string;
  isReturn?: boolean;
  reverseCharge?: boolean;
  grandTotal: number;
  netTotal: number;
  discount?: number;
  roundOff?: number;
  seller: GstPartyDetailsInput;
  buyer: GstPartyDetailsInput;
  items: GstInvoiceItemInput[];
  transMode?: '1' | '2' | '3' | '4';
  transDistance?: number;
  transporterId?: string;
  transporterName?: string;
  transDocNo?: string;
  transDocDate?: string;
  vehicleNo?: string;
}

export interface ValidationResult<T> {
  payload?: T;
  errors: string[];
}

export interface EInvoiceItem {
  SlNo: string;
  PrdDesc: string;
  IsServc: 'Y' | 'N';
  HsnCd: string;
  Qty: number;
  FreeQty: number;
  Unit: string;
  UnitPrice: number;
  TotAmt: number;
  Discount: number;
  AssAmt: number;
  GstRt: number;
  IgstAmt: number;
  CgstAmt: number;
  SgstAmt: number;
  CesRt: number;
  CesAmt: number;
  CesNonAdvlAmt: number;
  StateCesRt: number;
  StateCesAmt: number;
  StateCesNonAdvlAmt: number;
  OthChrg: number;
  TotItemVal: number;
}

export interface EInvoiceDocument {
  Version: '1.1';
  TranDtls: {
    TaxSch: 'GST';
    SupTyp: 'B2B' | 'SEZWP' | 'SEZWOP' | 'EXPWP' | 'EXPWOP' | 'DEXP';
    RegRev: 'Y' | 'N';
    IgstOnIntra: 'N';
  };
  DocDtls: {
    Typ: 'INV' | 'CRN';
    No: string;
    Dt: string;
  };
  SellerDtls: {
    Gstin: string;
    LglNm: string;
    TrdNm?: string;
    Addr1: string;
    Addr2?: string;
    Loc: string;
    Pin: number;
    Stcd: string;
    Ph?: string;
    Em?: string;
  };
  BuyerDtls: {
    Gstin: string;
    LglNm: string;
    TrdNm?: string;
    Pos: string;
    Addr1: string;
    Addr2?: string;
    Loc: string;
    Pin: number;
    Stcd: string;
    Ph?: string;
    Em?: string;
  };
  ItemList: EInvoiceItem[];
  ValDtls: {
    AssVal: number;
    CgstVal: number;
    SgstVal: number;
    IgstVal: number;
    CesVal: number;
    StCesVal: number;
    Discount: number;
    OthChrg: number;
    RndOffAmt: number;
    TotInvVal: number;
  };
  EwbDtls?: {
    TransId?: string;
    TransName?: string;
    Distance: number;
    TransDocNo?: string;
    TransDocDt?: string;
    VehNo?: string;
    VehType?: 'R';
    TransMode?: '1' | '2' | '3' | '4';
  };
}

export interface EWayBillItem {
  productName: string;
  productDesc: string;
  hsnCode: number;
  quantity: number;
  qtyUnit: string;
  cgstRate: number;
  sgstRate: number;
  igstRate: number;
  cessRate: number;
  cessNonAdvol: number;
  taxableAmount: number;
}

export interface EWayBillDocument {
  supplyType: 'O';
  subSupplyType: '1';
  docType: 'INV' | 'CRN';
  docNo: string;
  docDate: string;
  fromGstin: string;
  fromTrdName: string;
  fromAddr1: string;
  fromAddr2?: string;
  fromPlace: string;
  fromPincode: number;
  fromStateCode: number;
  actFromStateCode: number;
  toGstin: string;
  toTrdName: string;
  toAddr1: string;
  toAddr2?: string;
  toPlace: string;
  toPincode: number;
  toStateCode: number;
  actToStateCode: number;
  transactionType: 1;
  totalValue: number;
  cgstValue: number;
  sgstValue: number;
  igstValue: number;
  cessValue: number;
  cessNonAdvolValue: number;
  totInvValue: number;
  transporterId?: string;
  transporterName?: string;
  transDocNo?: string;
  transDocDate?: string;
  transMode: '1' | '2' | '3' | '4';
  transDistance: string;
  vehicleNo?: string;
  vehicleType?: 'R';
  itemList: EWayBillItem[];
}

export interface EWayBillBulkPayload {
  version: '1.0.082022';
  billLists: EWayBillDocument[];
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export function isValidGstin(gstin?: string | null): boolean {
  if (!gstin) {
    return false;
  }
  return GSTIN_REGEX.test(gstin.trim().toUpperCase());
}

export function resolveStateCode(party: GstPartyDetailsInput): string {
  const gstin = party.gstin?.trim().toUpperCase() ?? '';
  if (gstin.length >= 2 && codeStateMap[gstin.substring(0, 2)]) {
    return gstin.substring(0, 2);
  }
  const stateCodeMap = invertMap(codeStateMap);
  const pos = party.pos?.trim() ?? '';
  if (pos && stateCodeMap[pos]) {
    return stateCodeMap[pos];
  }
  if (pos.length === 2 && codeStateMap[pos]) {
    return pos;
  }
  const state = party.state?.trim() ?? '';
  if (state && stateCodeMap[state]) {
    return stateCodeMap[state];
  }
  return '';
}

export function parseGstTaxRate(tax?: string | null): {
  rate: number;
  isIgstTemplate: boolean;
} {
  if (!tax) {
    return { rate: 0, isIgstTemplate: false };
  }
  const normalized = tax.trim().toUpperCase();
  const match = /(I?GST)[^0-9]*([0-9]+(?:\.[0-9]+)?)/.exec(normalized);
  if (!match) {
    return { rate: 0, isIgstTemplate: false };
  }
  return {
    rate: Number(match[2]),
    isIgstTemplate: match[1] === 'IGST',
  };
}

function formatNicDate(isoOrDate: string): string {
  const parsed = DateTime.fromISO(isoOrDate);
  if (parsed.isValid) {
    return parsed.toFormat('dd/MM/yyyy');
  }
  const jsDate = new Date(isoOrDate);
  if (!Number.isNaN(jsDate.getTime())) {
    return DateTime.fromJSDate(jsDate).toFormat('dd/MM/yyyy');
  }
  return '';
}

function mapUqcUnit(unit?: string): string {
  const u = (unit ?? '').trim().toUpperCase();
  if (!u || u === 'UNIT' || u === 'NOS' || u === 'NO') {
    return 'NOS';
  }
  if (u === 'KG' || u === 'KGS') {
    return 'KGS';
  }
  if (u === 'G' || u === 'GM' || u === 'GMS') {
    return 'GMS';
  }
  if (u === 'L' || u === 'LTR' || u === 'LITRE') {
    return 'LTR';
  }
  if (u === 'M' || u === 'MTR' || u === 'METER') {
    return 'MTR';
  }
  if (u === 'BOX' || u === 'BOXES') {
    return 'BOX';
  }
  if (u === 'PCS' || u === 'PC') {
    return 'PCS';
  }
  return u.slice(0, 8);
}

function validatePartyForCompliance(
  role: 'Seller' | 'Buyer',
  party: GstPartyDetailsInput,
  requireGstin: boolean
): { errors: string[]; stcd: string; pin: number } {
  const errors: string[] = [];
  const gstin = party.gstin?.trim().toUpperCase() ?? '';
  if (requireGstin && !isValidGstin(gstin)) {
    errors.push(`${role} GSTIN is missing or invalid (${gstin || 'empty'}).`);
  }
  if (!party.legalName?.trim()) {
    errors.push(`${role} legal/company name is required.`);
  }
  if (!party.addressLine1?.trim()) {
    errors.push(`${role} address line 1 is required.`);
  }
  if (!party.city?.trim()) {
    errors.push(`${role} city/location is required.`);
  }
  const pinStr = party.postalCode?.trim() ?? '';
  if (!PIN_REGEX.test(pinStr)) {
    errors.push(`${role} 6-digit PIN code is missing or invalid.`);
  }
  const stcd = resolveStateCode(party);
  if (!stcd) {
    errors.push(`${role} state / GST state code could not be resolved.`);
  }
  return { errors, stcd, pin: Number(pinStr || 0) };
}

export function buildEInvoicePayload(
  invoices: GstInvoiceInput[]
): ValidationResult<EInvoiceDocument[]> {
  const errors: string[] = [];
  const payload: EInvoiceDocument[] = [];

  for (const inv of invoices) {
    const invPrefix = inv.docNo ? `[${inv.docNo}] ` : '';
    const sellerVal = validatePartyForCompliance('Seller', inv.seller, true);
    const buyerVal = validatePartyForCompliance('Buyer', inv.buyer, true);
    errors.push(
      ...sellerVal.errors.map((e) => `${invPrefix}${e}`),
      ...buyerVal.errors.map((e) => `${invPrefix}${e}`)
    );

    const docDt = formatNicDate(inv.date);
    if (!inv.docNo?.trim() || !docDt) {
      errors.push(`${invPrefix}Valid invoice number and date are required.`);
    }
    if (!inv.items.length) {
      errors.push(`${invPrefix}Invoice must have at least one item.`);
    }

    const pos = resolveStateCode({
      gstin: inv.buyer.gstin,
      pos: inv.buyer.pos,
      state: inv.buyer.state,
    });
    const isInterState =
      sellerVal.stcd !== '' && pos !== '' && sellerVal.stcd !== pos;

    let totalAss = 0;
    let totalCgst = 0;
    let totalSgst = 0;
    let totalIgst = 0;
    let totalItemDiscount = 0;

    const itemList: EInvoiceItem[] = inv.items.map((item, idx) => {
      const hsn = String(item.hsnCode ?? '').trim();
      if (!/^\d{4,8}$/.test(hsn)) {
        errors.push(
          `${invPrefix}Item "${item.item}" requires a 4-8 digit HSN/SAC code (got "${hsn || 'empty'}").`
        );
      }
      const { rate, isIgstTemplate } = parseGstTaxRate(item.tax);
      const inter = isInterState || isIgstTemplate;
      const qty = Math.abs(item.qty || 1);
      const disc = round2(Math.abs(item.discount ?? 0));
      const totAmt = round2(Math.abs(item.amount) + disc);
      const assAmt = round2(Math.abs(item.amount));

      const igstAmt = inter ? round2((assAmt * rate) / 100) : 0;
      const cgstAmt = inter ? 0 : round2((assAmt * (rate / 2)) / 100);
      const sgstAmt = inter ? 0 : round2((assAmt * (rate / 2)) / 100);
      const totItemVal = round2(assAmt + igstAmt + cgstAmt + sgstAmt);

      totalAss = round2(totalAss + assAmt);
      totalCgst = round2(totalCgst + cgstAmt);
      totalSgst = round2(totalSgst + sgstAmt);
      totalIgst = round2(totalIgst + igstAmt);
      totalItemDiscount = round2(totalItemDiscount + disc);

      return {
        SlNo: String(idx + 1),
        PrdDesc: (item.description?.trim() || item.item).slice(0, 300),
        IsServc: item.isService ? 'Y' : 'N',
        HsnCd: hsn,
        Qty: round2(qty),
        FreeQty: 0,
        Unit: mapUqcUnit(item.unit),
        UnitPrice: round2(Math.abs(item.rate)),
        TotAmt: totAmt,
        Discount: disc,
        AssAmt: assAmt,
        GstRt: rate,
        IgstAmt: igstAmt,
        CgstAmt: cgstAmt,
        SgstAmt: sgstAmt,
        CesRt: 0,
        CesAmt: 0,
        CesNonAdvlAmt: 0,
        StateCesRt: 0,
        StateCesAmt: 0,
        StateCesNonAdvlAmt: 0,
        OthChrg: 0,
        TotItemVal: totItemVal,
      };
    });

    const invDiscount = round2(Math.abs(inv.discount ?? 0));
    const calcTotal = round2(
      totalAss + totalCgst + totalSgst + totalIgst - invDiscount
    );
    const totInvVal = round2(Math.abs(inv.grandTotal || calcTotal));
    const rndOffAmt = round2(totInvVal - calcTotal);

    const doc: EInvoiceDocument = {
      Version: '1.1',
      TranDtls: {
        TaxSch: 'GST',
        SupTyp: 'B2B',
        RegRev: inv.reverseCharge ? 'Y' : 'N',
        IgstOnIntra: 'N',
      },
      DocDtls: {
        Typ: inv.isReturn ? 'CRN' : 'INV',
        No: inv.docNo.trim(),
        Dt: docDt,
      },
      SellerDtls: {
        Gstin: (inv.seller.gstin ?? '').trim().toUpperCase(),
        LglNm: (inv.seller.legalName ?? '').trim(),
        ...(inv.seller.tradeName?.trim()
          ? { TrdNm: inv.seller.tradeName.trim() }
          : {}),
        Addr1: (inv.seller.addressLine1 ?? '').trim(),
        ...(inv.seller.addressLine2?.trim()
          ? { Addr2: inv.seller.addressLine2.trim() }
          : {}),
        Loc: (inv.seller.city ?? '').trim(),
        Pin: sellerVal.pin,
        Stcd: sellerVal.stcd,
        ...(inv.seller.phone?.trim() ? { Ph: inv.seller.phone.trim() } : {}),
        ...(inv.seller.email?.trim() ? { Em: inv.seller.email.trim() } : {}),
      },
      BuyerDtls: {
        Gstin: (inv.buyer.gstin ?? '').trim().toUpperCase(),
        LglNm: (inv.buyer.legalName ?? '').trim(),
        ...(inv.buyer.tradeName?.trim()
          ? { TrdNm: inv.buyer.tradeName.trim() }
          : {}),
        Pos: pos || buyerVal.stcd,
        Addr1: (inv.buyer.addressLine1 ?? '').trim(),
        ...(inv.buyer.addressLine2?.trim()
          ? { Addr2: inv.buyer.addressLine2.trim() }
          : {}),
        Loc: (inv.buyer.city ?? '').trim(),
        Pin: buyerVal.pin,
        Stcd: buyerVal.stcd,
        ...(inv.buyer.phone?.trim() ? { Ph: inv.buyer.phone.trim() } : {}),
        ...(inv.buyer.email?.trim() ? { Em: inv.buyer.email.trim() } : {}),
      },
      ItemList: itemList,
      ValDtls: {
        AssVal: totalAss,
        CgstVal: totalCgst,
        SgstVal: totalSgst,
        IgstVal: totalIgst,
        CesVal: 0,
        StCesVal: 0,
        Discount: round2(invDiscount + totalItemDiscount),
        OthChrg: 0,
        RndOffAmt: rndOffAmt,
        TotInvVal: totInvVal,
      },
    };

    if (
      inv.vehicleNo?.trim() ||
      inv.transporterId?.trim() ||
      (inv.transDistance ?? 0) > 0
    ) {
      doc.EwbDtls = {
        Distance: Math.max(0, Math.round(inv.transDistance ?? 0)),
        ...(inv.transporterId?.trim()
          ? { TransId: inv.transporterId.trim().toUpperCase() }
          : {}),
        ...(inv.transporterName?.trim()
          ? { TransName: inv.transporterName.trim() }
          : {}),
        ...(inv.transDocNo?.trim()
          ? { TransDocNo: inv.transDocNo.trim() }
          : {}),
        ...(inv.transDocDate?.trim()
          ? { TransDocDt: formatNicDate(inv.transDocDate) }
          : {}),
        ...(inv.vehicleNo?.trim()
          ? { VehNo: inv.vehicleNo.trim().toUpperCase(), VehType: 'R' }
          : {}),
        TransMode: inv.transMode ?? '1',
      };
    }

    payload.push(doc);
  }

  return errors.length ? { errors } : { payload, errors: [] };
}

export function buildEWayBillPayload(
  invoices: GstInvoiceInput[]
): ValidationResult<EWayBillBulkPayload> {
  const errors: string[] = [];
  const billLists: EWayBillDocument[] = [];

  for (const inv of invoices) {
    const invPrefix = inv.docNo ? `[${inv.docNo}] ` : '';
    const sellerVal = validatePartyForCompliance('Seller', inv.seller, true);
    const buyerVal = validatePartyForCompliance('Buyer', inv.buyer, false);
    errors.push(
      ...sellerVal.errors.map((e) => `${invPrefix}${e}`),
      ...buyerVal.errors.map((e) => `${invPrefix}${e}`)
    );

    const docDt = formatNicDate(inv.date);
    if (!inv.docNo?.trim() || !docDt) {
      errors.push(`${invPrefix}Valid invoice number and date are required.`);
    }
    if (!inv.items.length) {
      errors.push(`${invPrefix}Invoice must have at least one item.`);
    }

    const toGstin = isValidGstin(inv.buyer.gstin)
      ? inv.buyer.gstin!.trim().toUpperCase()
      : 'URP';
    const isInterState =
      sellerVal.stcd !== '' &&
      buyerVal.stcd !== '' &&
      sellerVal.stcd !== buyerVal.stcd;

    let totalValue = 0;
    let cgstValue = 0;
    let sgstValue = 0;
    let igstValue = 0;

    const itemList: EWayBillItem[] = inv.items.map((item) => {
      const hsnStr = String(item.hsnCode ?? '').trim();
      if (!/^\d{4,8}$/.test(hsnStr)) {
        errors.push(
          `${invPrefix}Item "${item.item}" requires a 4-8 digit HSN code (got "${hsnStr || 'empty'}").`
        );
      }
      const { rate, isIgstTemplate } = parseGstTaxRate(item.tax);
      const inter = isInterState || isIgstTemplate;
      const taxable = round2(Math.abs(item.amount));

      const cgstRate = inter ? 0 : round2(rate / 2);
      const sgstRate = inter ? 0 : round2(rate / 2);
      const igstRate = inter ? rate : 0;

      totalValue = round2(totalValue + taxable);
      cgstValue = round2(cgstValue + (taxable * cgstRate) / 100);
      sgstValue = round2(sgstValue + (taxable * sgstRate) / 100);
      igstValue = round2(igstValue + (taxable * igstRate) / 100);

      return {
        productName: item.item.slice(0, 100),
        productDesc: (item.description?.trim() || item.item).slice(0, 100),
        hsnCode: Number(hsnStr || 0),
        quantity: round2(Math.abs(item.qty || 1)),
        qtyUnit: mapUqcUnit(item.unit),
        cgstRate,
        sgstRate,
        igstRate,
        cessRate: 0,
        cessNonAdvol: 0,
        taxableAmount: taxable,
      };
    });

    const bill: EWayBillDocument = {
      supplyType: 'O',
      subSupplyType: '1',
      docType: inv.isReturn ? 'CRN' : 'INV',
      docNo: (inv.docNo ?? '').trim(),
      docDate: docDt,
      fromGstin: (inv.seller.gstin ?? '').trim().toUpperCase(),
      fromTrdName: (inv.seller.legalName ?? '').trim(),
      fromAddr1: (inv.seller.addressLine1 ?? '').trim(),
      ...(inv.seller.addressLine2?.trim()
        ? { fromAddr2: inv.seller.addressLine2.trim() }
        : {}),
      fromPlace: (inv.seller.city ?? '').trim(),
      fromPincode: sellerVal.pin,
      fromStateCode: Number(sellerVal.stcd || 0),
      actFromStateCode: Number(sellerVal.stcd || 0),
      toGstin,
      toTrdName: (inv.buyer.legalName ?? '').trim(),
      toAddr1: (inv.buyer.addressLine1 ?? '').trim(),
      ...(inv.buyer.addressLine2?.trim()
        ? { toAddr2: inv.buyer.addressLine2.trim() }
        : {}),
      toPlace: (inv.buyer.city ?? '').trim(),
      toPincode: buyerVal.pin,
      toStateCode: Number(buyerVal.stcd || 0),
      actToStateCode: Number(buyerVal.stcd || 0),
      transactionType: 1,
      totalValue,
      cgstValue,
      sgstValue,
      igstValue,
      cessValue: 0,
      cessNonAdvolValue: 0,
      totInvValue: round2(
        Math.abs(inv.grandTotal || totalValue + cgstValue + sgstValue + igstValue)
      ),
      transMode: inv.transMode ?? '1',
      transDistance: String(Math.max(0, Math.round(inv.transDistance ?? 0))),
      ...(inv.transporterId?.trim()
        ? { transporterId: inv.transporterId.trim().toUpperCase() }
        : {}),
      ...(inv.transporterName?.trim()
        ? { transporterName: inv.transporterName.trim() }
        : {}),
      ...(inv.transDocNo?.trim()
        ? { transDocNo: inv.transDocNo.trim() }
        : {}),
      ...(inv.transDocDate?.trim()
        ? { transDocDate: formatNicDate(inv.transDocDate) }
        : {}),
      ...(inv.vehicleNo?.trim()
        ? {
            vehicleNo: inv.vehicleNo.trim().toUpperCase(),
            vehicleType: 'R',
          }
        : {}),
      itemList,
    };

    billLists.push(bill);
  }

  return errors.length
    ? { errors }
    : {
        payload: {
          version: '1.0.082022',
          billLists,
        },
        errors: [],
      };
}
