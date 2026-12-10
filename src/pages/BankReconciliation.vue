<template>
  <div class="flex flex-col overflow-hidden w-full">
    <PageHeader :title="t`Bank Reconciliation`">
      <Button
        :title="t`Select CSV Statement`"
        :disabled="applying"
        @click="selectFile"
      >
        {{ fileName ? t`Change CSV` : t`Select CSV` }}
      </Button>
      <Button
        v-if="parsed && !applying"
        :title="t`Re-match Statement`"
        @click="rematch"
      >
        {{ t`Re-match` }}
      </Button>
      <Button
        v-if="matches.length && actionableCount > 0"
        :title="t`Apply Reconciliation`"
        type="primary"
        :disabled="applying || !bankAccount"
        @click="applyReconciliation"
      >
        {{
          applying
            ? t`Applying...`
            : t`Apply (${actionableCount})`
        }}
      </Button>
      <Button v-if="parsed" @click="resetState">
        {{ t`Clear` }}
      </Button>
    </PageHeader>

    <div
      class="
        flex flex-col
        gap-4
        p-4
        text-base
        overflow-auto
        custom-scroll custom-scroll-thumb1
        dark:text-gray-200
      "
    >
      <!-- Account & Statement Controls -->
      <div
        class="
          flex flex-wrap items-end gap-4
          p-3
          rounded-md
          border
          dark:border-gray-800
          bg-gray-50
          dark:bg-gray-900
        "
      >
        <div class="flex flex-col gap-1 min-w-52">
          <label class="text-xs font-medium text-gray-600 dark:text-gray-400">
            {{ t`Bank Account` }}
          </label>
          <select
            v-model="bankAccount"
            class="
              px-2.5 py-1.5 text-sm rounded border bg-white dark:bg-gray-850
              dark:border-gray-700 focus:outline-none
            "
            @change="rematch"
          >
            <option value="" disabled>{{ t`Select Bank Account` }}</option>
            <option v-for="acc in bankAccounts" :key="acc" :value="acc">
              {{ acc }}
            </option>
          </select>
        </div>

        <div class="flex flex-col gap-1 min-w-44">
          <label class="text-xs font-medium text-gray-600 dark:text-gray-400">
            {{ t`Default Payment Method` }}
          </label>
          <select
            v-model="defaultPaymentMethod"
            class="
              px-2.5 py-1.5 text-sm rounded border bg-white dark:bg-gray-850
              dark:border-gray-700 focus:outline-none
            "
          >
            <option v-for="pm in paymentMethods" :key="pm" :value="pm">
              {{ pm }}
            </option>
          </select>
        </div>

        <div v-if="fileName" class="flex flex-col gap-1">
          <span class="text-xs font-medium text-gray-600 dark:text-gray-400">
            {{ t`Loaded File` }}
          </span>
          <span class="text-sm font-medium">{{ fileName }}</span>
        </div>

        <div v-if="parsed" class="ms-auto flex items-center gap-2">
          <button
            v-for="tab in statusTabs"
            :key="tab.key"
            type="button"
            class="px-2.5 py-1 text-xs rounded border transition-colors"
            :class="
              statusFilter === tab.key
                ? 'bg-gray-900 text-white border-gray-900 dark:bg-gray-100 dark:text-gray-900'
                : 'bg-white dark:bg-gray-850 dark:border-gray-700 text-gray-700 dark:text-gray-300'
            "
            @click="statusFilter = tab.key"
          >
            {{ tab.label }} ({{ tab.count }})
          </button>
        </div>
      </div>

      <!-- Empty State -->
      <div
        v-if="!parsed"
        class="
          max-w-2xl flex flex-col gap-2 p-4 rounded-md border border-dashed
          dark:border-gray-800
        "
      >
        <p class="font-semibold">
          {{ t`Import a Bank Statement CSV to Reconcile Payments` }}
        </p>
        <p class="text-sm text-gray-600 dark:text-gray-400">
          {{
            t`Supports CSV exports from Indian and international banks (HDFC, ICICI, SBI, Axis, Kotak, etc.) with Date, Narration/Particulars, Cheque/UTR Reference, Debit/Credit, or Amount + Dr/Cr columns.`
          }}
        </p>
        <p class="text-sm text-gray-600 dark:text-gray-400">
          {{
            t`Matched transactions automatically update Payment clearance dates and UTR references. Unmatched credits or debits can be booked directly as new submitted Payments by choosing a Party.`
          }}
        </p>
      </div>

      <!-- Result Banner -->
      <div
        v-if="applyResult"
        class="
          p-3 rounded-md border
          border-green-200 dark:border-green-900
          bg-green-50 dark:bg-gray-900
          flex flex-col gap-1
        "
      >
        <p class="font-semibold text-sm text-green-800 dark:text-green-300">
          {{
            t`Reconciliation Complete: ${applyResult.reconciled} reconciled, ${applyResult.created} created, ${applyResult.skipped} skipped.`
          }}
        </p>
        <ul
          v-if="applyResult.errors.length"
          class="list-disc ps-5 text-xs text-red-600 dark:text-red-400"
        >
          <li v-for="(err, idx) in applyResult.errors" :key="idx">
            {{ t`Row ${err.rowIndex}: ${err.message}` }}
          </li>
        </ul>
      </div>

      <!-- Summary Strip -->
      <div v-if="parsed" class="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div class="p-2.5 rounded border dark:border-gray-800">
          <div class="text-xs text-gray-500">{{ t`Rows Parsed` }}</div>
          <div class="text-base font-semibold">{{ matches.length }}</div>
        </div>
        <div class="p-2.5 rounded border dark:border-gray-800">
          <div class="text-xs text-gray-500">{{ t`Total Deposits` }}</div>
          <div class="text-base font-semibold text-green-600">
            {{ formatAmount(totals.credits) }}
          </div>
        </div>
        <div class="p-2.5 rounded border dark:border-gray-800">
          <div class="text-xs text-gray-500">{{ t`Total Withdrawals` }}</div>
          <div class="text-base font-semibold text-red-600">
            {{ formatAmount(totals.debits) }}
          </div>
        </div>
        <div class="p-2.5 rounded border dark:border-gray-800">
          <div class="text-xs text-gray-500">{{ t`Matched / Cleared` }}</div>
          <div class="text-base font-semibold">
            {{ counts.matched }} / {{ counts.cleared }}
          </div>
        </div>
        <div class="p-2.5 rounded border dark:border-gray-800">
          <div class="text-xs text-gray-500">{{ t`To Apply` }}</div>
          <div class="text-base font-semibold">{{ actionableCount }}</div>
        </div>
      </div>

      <!-- Optional Column Mapping Override -->
      <div v-if="parsed && parsed.headers.length" class="flex flex-col gap-2">
        <button
          type="button"
          class="self-start text-xs text-gray-600 dark:text-gray-400 underline"
          @click="showColumnMapping = !showColumnMapping"
        >
          {{
            showColumnMapping
              ? t`Hide CSV Column Mapping`
              : t`Adjust CSV Column Mapping`
          }}
        </button>

        <div
          v-if="showColumnMapping"
          class="
            grid grid-cols-2 sm:grid-cols-4 gap-3 p-3 rounded border
            dark:border-gray-800 bg-gray-50 dark:bg-gray-900
          "
        >
          <div
            v-for="field in mappingFields"
            :key="field.key"
            class="flex flex-col gap-1"
          >
            <label class="text-xs text-gray-600 dark:text-gray-400">
              {{ field.label }}
            </label>
            <select
              v-model.number="columnOverrides[field.key]"
              class="
                px-2 py-1 text-xs rounded border bg-white dark:bg-gray-850
                dark:border-gray-700
              "
              @change="reparseWithMapping"
            >
              <option :value="-1">{{ t`(None)` }}</option>
              <option
                v-for="(hdr, idx) in parsed.headers"
                :key="idx"
                :value="idx"
              >
                {{ idx + 1 }}: {{ hdr || t`Column ${idx + 1}` }}
              </option>
            </select>
          </div>
        </div>
      </div>

      <!-- Transactions Table -->
      <div
        v-if="parsed"
        class="border rounded-md dark:border-gray-800 overflow-auto"
      >
        <table class="w-full text-sm text-start border-collapse">
          <thead
            class="
              bg-gray-50 dark:bg-gray-900 border-b dark:border-gray-800
              text-xs text-gray-600 dark:text-gray-400
            "
          >
            <tr>
              <th class="p-2.5 text-start font-medium">{{ t`Date` }}</th>
              <th class="p-2.5 text-start font-medium">
                {{ t`Narration & Reference` }}
              </th>
              <th class="p-2.5 text-end font-medium">{{ t`Debit` }}</th>
              <th class="p-2.5 text-end font-medium">{{ t`Credit` }}</th>
              <th class="p-2.5 text-start font-medium">{{ t`Status` }}</th>
              <th class="p-2.5 text-start font-medium">
                {{ t`Action & Accounting Target` }}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="item in filteredMatches"
              :key="item.row.rowIndex"
              class="border-b dark:border-gray-800 align-top"
            >
              <td class="p-2.5 whitespace-nowrap text-xs">
                <div>{{ item.row.date }}</div>
                <div
                  v-if="item.row.valueDate !== item.row.date"
                  class="text-gray-500"
                >
                  {{ t`Val:` }} {{ item.row.valueDate }}
                </div>
              </td>

              <td class="p-2.5 max-w-xs">
                <div class="text-xs break-words">
                  {{ item.row.description || '-' }}
                </div>
                <div v-if="item.row.reference" class="text-xs text-gray-500">
                  {{ t`Ref:` }} {{ item.row.reference }}
                </div>
              </td>

              <td class="p-2.5 text-end whitespace-nowrap text-xs text-red-600">
                {{ item.row.debit > 0 ? formatAmount(item.row.debit) : '-' }}
              </td>

              <td class="p-2.5 text-end whitespace-nowrap text-xs text-green-600">
                {{ item.row.credit > 0 ? formatAmount(item.row.credit) : '-' }}
              </td>

              <td class="p-2.5 whitespace-nowrap">
                <span
                  class="inline-block px-2 py-0.5 text-xs rounded-full font-medium"
                  :class="statusBadgeClass(item.status)"
                >
                  {{ statusLabel(item.status) }}
                </span>
                <div class="text-xs text-gray-500 mt-1 max-w-44 break-words">
                  {{ item.matchReason }}
                </div>
              </td>

              <td class="p-2.5 min-w-64">
                <div class="flex flex-col gap-1.5">
                  <select
                    v-model="item.action"
                    class="
                      px-2 py-1 text-xs rounded border bg-white dark:bg-gray-850
                      dark:border-gray-700
                    "
                  >
                    <option
                      value="reconcile"
                      :disabled="!item.candidates.length"
                    >
                      {{ t`Reconcile Payment` }}
                    </option>
                    <option value="create">
                      {{
                        item.row.amount > 0
                          ? t`Create Receive Payment`
                          : t`Create Pay Payment`
                      }}
                    </option>
                    <option value="skip">{{ t`Skip` }}</option>
                  </select>

                  <select
                    v-if="item.action === 'reconcile'"
                    v-model="item.matchedPaymentName"
                    class="
                      px-2 py-1 text-xs rounded border bg-white dark:bg-gray-850
                      dark:border-gray-700
                    "
                  >
                    <option
                      v-for="cand in item.candidates"
                      :key="cand.payment.name"
                      :value="cand.payment.name"
                    >
                      {{ cand.payment.name }} · {{ cand.payment.party }} ({{
                        cand.payment.date
                      }}) [{{ cand.score }}%]
                    </option>
                  </select>

                  <div
                    v-if="item.action === 'create'"
                    class="flex flex-wrap gap-1.5"
                  >
                    <select
                      v-model="item.createParty"
                      class="
                        flex-1 min-w-36 px-2 py-1 text-xs rounded border
                        bg-white dark:bg-gray-850 dark:border-gray-700
                      "
                    >
                      <option value="">{{ t`Select Party...` }}</option>
                      <option
                        v-for="party in parties"
                        :key="party"
                        :value="party"
                      >
                        {{ party }}
                      </option>
                    </select>
                    <select
                      v-model="item.createPaymentMethod"
                      class="
                        px-2 py-1 text-xs rounded border bg-white
                        dark:bg-gray-850 dark:border-gray-700
                      "
                    >
                      <option
                        v-for="pm in paymentMethods"
                        :key="pm"
                        :value="pm"
                      >
                        {{ pm }}
                      </option>
                    </select>
                  </div>
                </div>
              </td>
            </tr>
            <tr v-if="!filteredMatches.length">
              <td
                colspan="6"
                class="p-6 text-center text-sm text-gray-500 dark:text-gray-400"
              >
                {{ t`No transactions match the current filter.` }}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>

<script lang="ts">
import {
  applyBankReconciliation,
  ApplyReconciliationResult,
  BankStatementColumnMap,
  loadPaymentCandidates,
  matchBankStatementRows,
  parseBankStatementCsv,
  ParsedBankStatement,
  PaymentCandidate,
  ReconciliationMatch,
  ReconciliationStatus,
} from 'models/bankReconciliation';
import { ModelNameEnum } from 'models/types';
import Button from 'src/components/Button.vue';
import PageHeader from 'src/components/PageHeader.vue';
import { fyo } from 'src/initFyo';
import { showToast } from 'src/utils/interactive';
import { defineComponent } from 'vue';

type StatusFilter = 'all' | ReconciliationStatus;

export default defineComponent({
  name: 'BankReconciliation',
  components: { PageHeader, Button },
  data() {
    return {
      bankAccounts: [] as string[],
      paymentMethods: [] as string[],
      parties: [] as string[],
      bankAccount: '',
      defaultPaymentMethod: 'Bank',
      fileName: '',
      rawCsv: '',
      parsed: null as ParsedBankStatement | null,
      payments: [] as PaymentCandidate[],
      matches: [] as ReconciliationMatch[],
      statusFilter: 'all' as StatusFilter,
      showColumnMapping: false,
      columnOverrides: {
        date: -1,
        valueDate: -1,
        description: -1,
        reference: -1,
        debit: -1,
        credit: -1,
        amount: -1,
        balance: -1,
        drCr: -1,
      } as BankStatementColumnMap,
      applying: false,
      applyResult: null as ApplyReconciliationResult | null,
    };
  },
  computed: {
    mappingFields(): { key: keyof BankStatementColumnMap; label: string }[] {
      return [
        { key: 'date', label: this.t`Date` },
        { key: 'valueDate', label: this.t`Value Date` },
        { key: 'description', label: this.t`Narration` },
        { key: 'reference', label: this.t`Ref / Cheque / UTR` },
        { key: 'debit', label: this.t`Debit / Withdrawal` },
        { key: 'credit', label: this.t`Credit / Deposit` },
        { key: 'amount', label: this.t`Amount (Single Col)` },
        { key: 'drCr', label: this.t`Dr / Cr Indicator` },
      ];
    },
    counts(): Record<StatusFilter, number> {
      const matched = this.matches.filter((m) => m.status === 'matched').length;
      const cleared = this.matches.filter((m) => m.status === 'cleared').length;
      const unmatched = this.matches.filter(
        (m) => m.status === 'unmatched'
      ).length;
      return {
        all: this.matches.length,
        matched,
        unmatched,
        cleared,
      };
    },
    statusTabs(): { key: StatusFilter; label: string; count: number }[] {
      return [
        { key: 'all', label: this.t`All`, count: this.counts.all },
        { key: 'matched', label: this.t`Matched`, count: this.counts.matched },
        {
          key: 'unmatched',
          label: this.t`Unmatched`,
          count: this.counts.unmatched,
        },
        { key: 'cleared', label: this.t`Cleared`, count: this.counts.cleared },
      ];
    },
    filteredMatches(): ReconciliationMatch[] {
      if (this.statusFilter === 'all') {
        return this.matches;
      }
      return this.matches.filter((m) => m.status === this.statusFilter);
    },
    totals(): { credits: number; debits: number } {
      return this.matches.reduce(
        (acc, m) => {
          acc.credits += m.row.credit;
          acc.debits += m.row.debit;
          return acc;
        },
        { credits: 0, debits: 0 }
      );
    },
    actionableCount(): number {
      return this.matches.filter((m) => {
        if (m.action === 'reconcile') {
          return !!m.matchedPaymentName;
        }
        if (m.action === 'create') {
          return !!m.createParty;
        }
        return false;
      }).length;
    },
  },
  async mounted() {
    await this.loadMasters();
  },
  methods: {
    async loadMasters() {
      const accRows = (await fyo.db.getAll(ModelNameEnum.Account, {
        fields: ['name', 'accountType'],
        filters: { isGroup: false, accountType: ['in', ['Bank', 'Cash']] },
      })) as { name: string; accountType: string }[];

      const bankOnly = accRows.filter((a) => a.accountType === 'Bank');
      this.bankAccounts = (bankOnly.length ? bankOnly : accRows).map(
        (a) => a.name
      );
      if (!this.bankAccount && this.bankAccounts.length) {
        this.bankAccount = this.bankAccounts[0];
      }

      const pmRows = (await fyo.db.getAll(ModelNameEnum.PaymentMethod, {
        fields: ['name'],
      })) as { name: string }[];
      this.paymentMethods = pmRows.map((p) => p.name);
      if (
        !this.paymentMethods.includes(this.defaultPaymentMethod) &&
        this.paymentMethods.length
      ) {
        this.defaultPaymentMethod = this.paymentMethods[0];
      }

      const partyRows = (await fyo.db.getAll(ModelNameEnum.Party, {
        fields: ['name'],
      })) as { name: string }[];
      this.parties = partyRows.map((p) => p.name);

      this.payments = await loadPaymentCandidates(fyo);
    },
    async selectFile() {
      const { success, canceled, data, name } = await ipc.selectFile({
        title: this.t`Select Bank Statement CSV`,
        filters: [{ name: 'CSV', extensions: ['csv', 'txt'] }],
      });

      if (canceled || !success || !data) {
        return;
      }

      try {
        this.rawCsv = new TextDecoder('utf-8').decode(new Uint8Array(data));
        this.fileName = name ?? 'statement.csv';
        this.applyResult = null;
        this.parsed = parseBankStatementCsv(this.rawCsv);
        this.columnOverrides = { ...this.parsed.columns };
        await this.rematch();
      } catch (err) {
        showToast({
          type: 'error',
          message: this.t`Could not parse statement: ${
            err instanceof Error ? err.message : String(err)
          }`,
        });
      }
    },
    reparseWithMapping() {
      if (!this.rawCsv || !this.parsed) {
        return;
      }
      this.parsed = parseBankStatementCsv(this.rawCsv, {
        headerRowIndex: this.parsed.headerRowIndex,
        columns: { ...this.columnOverrides },
      });
      this.matches = matchBankStatementRows(
        this.parsed.rows,
        this.payments,
        this.bankAccount,
        this.defaultPaymentMethod
      );
    },
    async rematch() {
      if (!this.parsed) {
        return;
      }
      this.payments = await loadPaymentCandidates(fyo);
      this.matches = matchBankStatementRows(
        this.parsed.rows,
        this.payments,
        this.bankAccount,
        this.defaultPaymentMethod
      );
    },
    async applyReconciliation() {
      if (!this.bankAccount || this.applying) {
        return;
      }

      this.applying = true;
      try {
        this.applyResult = await applyBankReconciliation(
          fyo,
          this.bankAccount,
          this.matches
        );
        showToast({
          type: this.applyResult.errors.length ? 'warning' : 'success',
          message: this.t`Reconciled ${this.applyResult.reconciled}, created ${this.applyResult.created} payments.`,
        });
        await this.rematch();
      } finally {
        this.applying = false;
      }
    },
    resetState() {
      this.fileName = '';
      this.rawCsv = '';
      this.parsed = null;
      this.matches = [];
      this.applyResult = null;
      this.statusFilter = 'all';
      this.showColumnMapping = false;
    },
    formatAmount(amount: number): string {
      return fyo.format(fyo.pesa(amount), 'Currency');
    },
    statusLabel(status: ReconciliationStatus): string {
      if (status === 'matched') return this.t`Matched`;
      if (status === 'cleared') return this.t`Cleared`;
      return this.t`Unmatched`;
    },
    statusBadgeClass(status: ReconciliationStatus): string {
      if (status === 'matched') {
        return 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200';
      }
      if (status === 'cleared') {
        return 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200';
      }
      return 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200';
    },
  },
});
</script>
