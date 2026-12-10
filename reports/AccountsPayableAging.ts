import { t } from 'fyo';
import { ModelNameEnum } from 'models/types';
import { AgingReport, AgingSchema } from './AgingReport';

export class AccountsPayableAging extends AgingReport {
  static title = t`Payable Aging`;
  static reportName = 'accounts-payable-aging';
  schemaName: AgingSchema = ModelNameEnum.PurchaseInvoice;
}
