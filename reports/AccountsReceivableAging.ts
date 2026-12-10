import { t } from 'fyo';
import { ModelNameEnum } from 'models/types';
import { AgingReport, AgingSchema } from './AgingReport';

export class AccountsReceivableAging extends AgingReport {
  static title = t`Receivable Aging`;
  static reportName = 'accounts-receivable-aging';
  schemaName: AgingSchema = ModelNameEnum.SalesInvoice;
}
