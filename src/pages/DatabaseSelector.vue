<template>
  <div
    class="
      flex-1 flex
      justify-center
      items-center
      bg-gradient-to-br
      from-blue-50
      via-white
      to-pink-50
      dark:from-gray-900 dark:via-gray-890 dark:to-gray-900
    "
    :class="{
      'pointer-events-none': loadingDatabase,
      'window-drag': platform !== 'Windows',
    }"
  >
    <div
      class="
        w-full w-form
        shadow-lg
        rounded-xl
        border
        dark:border-gray-800
        relative
        bg-white
        dark:bg-gray-875
      "
      style="height: 700px"
    >
      <!-- Welcome to Lekha -->
      <div
        class="
          px-6
          py-6
          flex
          items-center
          gap-4
          rounded-t-xl
          bg-gradient-to-r
          from-blue-50
          to-white
          dark:from-gray-850 dark:to-gray-875
        "
      >
        <img
          src="../assets/img/lekha-icon.png"
          alt=""
          class="w-12 h-12 rounded-xl shadow-md flex-shrink-0"
        />
        <div>
          <h1 class="text-3xl font-semibold select-none dark:text-gray-25">
            {{ t`Welcome to Lekha` }}
          </h1>
          <p class="text-gray-600 dark:text-gray-400 text-base select-none">
            {{
              t`Create a new company or select an existing one from your computer`
            }}
          </p>
        </div>
      </div>

      <hr class="dark:border-gray-800" />

      <!-- New File (Blue Icon) -->
      <div
        data-testid="create-new-file"
        class="
          mx-3
          my-1
          px-3
          rounded-lg
          h-row-largest
          flex flex-row
          items-center
          gap-4
          p-2
        "
        :class="
          creatingDemo
            ? ''
            : 'hover:bg-gray-50 dark:hover:bg-gray-890 cursor-pointer'
        "
        @click="newDatabase"
      >
        <div
          class="
            w-10
            h-10
            rounded-xl
            bg-blue-600
            shadow-button
            relative
            flex-center
          "
        >
          <feather-icon
            name="plus"
            class="text-white dark:text-gray-900 w-5 h-5"
          />
        </div>

        <div>
          <p class="font-medium dark:text-gray-200">
            {{ t`New Company` }}
          </p>
          <p class="text-sm text-gray-600 dark:text-gray-400">
            {{ t`Create a new company and store it on your computer` }}
          </p>
        </div>
        <feather-icon
          name="chevron-right"
          class="
            ms-auto
            w-4
            h-4
            text-gray-400
            dark:text-gray-500
            rtl-rotate-180
          "
        />
      </div>

      <!-- Existing File (Green Icon) -->
      <div
        class="
          mx-3
          my-1
          px-3
          rounded-lg
          h-row-largest
          flex flex-row
          items-center
          gap-4
          p-2
        "
        :class="
          creatingDemo
            ? ''
            : 'hover:bg-gray-50 dark:hover:bg-gray-890 cursor-pointer'
        "
        @click="existingDatabase"
      >
        <div
          class="
            w-10
            h-10
            rounded-xl
            bg-green-600
            shadow-button
            relative
            flex-center
          "
        >
          <feather-icon
            name="upload"
            class="w-4 h-4 text-white dark:text-gray-900"
          />
        </div>
        <div>
          <p class="font-medium dark:text-gray-200">
            {{ t`Existing Company` }}
          </p>
          <p class="text-sm text-gray-600 dark:text-gray-400">
            {{ t`Load an existing company from your computer` }}
          </p>
        </div>
        <feather-icon
          name="chevron-right"
          class="
            ms-auto
            w-4
            h-4
            text-gray-400
            dark:text-gray-500
            rtl-rotate-180
          "
        />
      </div>

      <!-- Create Demo (Pink Icon) -->
      <div
        v-if="!files?.length"
        class="
          mx-3
          my-1
          px-3
          rounded-lg
          h-row-largest
          flex flex-row
          items-center
          gap-4
          p-2
        "
        :class="
          creatingDemo
            ? ''
            : 'hover:bg-gray-50 dark:hover:bg-gray-890 cursor-pointer'
        "
        @click="createDemo"
      >
        <div
          class="
            w-10
            h-10
            rounded-xl
            bg-pink-600
            shadow-button
            relative
            flex-center
          "
        >
          <feather-icon name="monitor" class="w-4 h-4 text-white" />
        </div>
        <div>
          <p class="font-medium dark:text-gray-200">
            {{ t`Create Demo` }}
          </p>
          <p class="text-sm text-gray-600 dark:text-gray-400">
            {{ t`Create a demo company to try out Lekha` }}
          </p>
        </div>
        <feather-icon
          name="chevron-right"
          class="
            ms-auto
            w-4
            h-4
            text-gray-400
            dark:text-gray-500
            rtl-rotate-180
          "
        />
      </div>
      <hr class="dark:border-gray-800" />

      <!-- File List -->
      <div class="overflow-y-auto" style="max-height: 340px">
        <div
          v-for="(file, i) in files"
          :key="file.dbPath"
          class="h-row-largest px-4 flex gap-4 items-center"
          :class="
            creatingDemo
              ? ''
              : 'hover:bg-gray-50 dark:hover:bg-gray-890 cursor-pointer'
          "
          :title="t`${file.companyName} stored at ${file.dbPath}`"
          @click="selectFile(file)"
        >
          <div
            class="
              w-8
              h-8
              rounded-full
              flex
              justify-center
              items-center
              bg-gray-200
              dark:bg-gray-800
              text-gray-500
              font-semibold
              flex-shrink-0
              text-base
            "
          >
            {{ i + 1 }}
          </div>
          <div class="w-full">
            <div class="flex justify-between overflow-x-auto items-baseline">
              <h2 class="font-medium dark:text-gray-200">
                {{ file.companyName }}
              </h2>
              <p
                class="
                  whitespace-nowrap
                  text-sm text-gray-600
                  dark:text-gray-400
                "
              >
                {{ formatDate(file.modified) }}
              </p>
            </div>
            <p
              class="
                text-sm text-gray-600
                dark:text-gray-400
                overflow-x-auto
                no-scrollbar
                whitespace-nowrap
              "
            >
              {{ truncate(file.dbPath) }}
            </p>
          </div>
          <button
            class="
              ms-auto
              p-2
              hover:bg-blue-100
              dark:hover:bg-blue-900 dark:hover:bg-opacity-40
              rounded-full
              w-8
              h-8
              text-gray-600
              dark:text-gray-400
              hover:text-blue-600
              dark:hover:text-blue-300
            "
            :title="t`Backups & Restore`"
            @click.stop="() => openBackupsModal(file)"
          >
            <feather-icon name="archive" class="w-4 h-4" />
          </button>
          <button
            class="
              p-2
              hover:bg-red-200
              dark:hover:bg-red-900 dark:hover:bg-opacity-40
              rounded-full
              w-8
              h-8
              text-gray-600
              dark:text-gray-400
              hover:text-red-400
              dark:hover:text-red-200
            "
            :title="t`Delete Company`"
            @click.stop="() => deleteDb(i)"
          >
            <feather-icon name="x" class="w-4 h-4" />
          </button>
        </div>
      </div>
      <hr v-if="files?.length" class="dark:border-gray-800" />

      <!-- Language Selector -->
      <div
        class="
          w-full
          flex
          justify-between
          items-center
          absolute
          p-4
          text-gray-900
          dark:text-gray-100
        "
        style="top: 100%; transform: translateY(-100%)"
      >
        <LanguageSelector v-show="!creatingDemo" class="text-sm w-28" />
        <button
          v-if="files?.length"
          class="
            text-sm
            bg-gray-100
            dark:bg-gray-890
            hover:bg-gray-200
            dark:hover:bg-gray-900
            rounded
            px-4
            py-1.5
            w-auto
            h-8
            no-scrollbar
            overflow-x-auto
            whitespace-nowrap
          "
          :disabled="creatingDemo"
          @click="createDemo"
        >
          {{ creatingDemo ? t`Please Wait` : t`Create Demo` }}
        </button>
      </div>
    </div>
    <Loading
      v-if="creatingDemo"
      :open="creatingDemo"
      :show-x="false"
      :full-width="true"
      :percent="creationPercent"
      :message="creationMessage"
    />

    <!-- Base Count Selection when Dev -->
    <Modal :open-modal="openModal" @closemodal="openModal = false">
      <div class="p-4 text-gray-900 dark:text-gray-100 w-form">
        <h2 class="text-xl font-semibold select-none">Set Base Count</h2>
        <p class="text-base mt-2">
          Base Count is a lower bound on the number of entries made when
          creating the dummy instance.
        </p>
        <div class="flex my-12 justify-center items-baseline gap-4 text-base">
          <label for="basecount" class="text-gray-600 dark:text-gray-400"
            >Base Count</label
          >
          <input
            v-model="baseCount"
            type="number"
            name="basecount"
            class="
              bg-gray-100
              dark:bg-gray-875
              focus:bg-gray-200
              dark:focus:bg-gray-890
              rounded-md
              px-2
              py-1
              outline-none
            "
          />
        </div>
        <div class="flex justify-between">
          <Button @click="openModal = false">Cancel</Button>
          <Button
            type="primary"
            @click="
              () => {
                openModal = false;
                startDummyInstanceSetup();
              }
            "
            >Create</Button
          >
        </div>
      </div>
    </Modal>

    <!-- Backups & Restore Modal -->
    <Modal :open-modal="backupsModalOpen" @closemodal="backupsModalOpen = false">
      <div class="p-4 text-gray-900 dark:text-gray-100 w-form flex flex-col gap-3">
        <div class="flex items-center justify-between gap-2">
          <div>
            <h2 class="text-lg font-semibold select-none">
              {{ t`Backups — ${backupTargetFile?.companyName ?? ''}` }}
            </h2>
            <p class="text-xs text-gray-500 truncate max-w-xs">
              {{ backupTargetFile?.dbPath }}
            </p>
          </div>
          <Button
            type="primary"
            :disabled="backupBusy"
            @click="createManualBackup"
          >
            {{ backupBusy ? t`Working...` : t`Create Backup` }}
          </Button>
        </div>

        <div
          class="
            border
            dark:border-gray-800
            rounded-md
            max-h-64
            overflow-y-auto
            divide-y
            dark:divide-gray-800
          "
        >
          <div
            v-if="!backupsList.length"
            class="p-6 text-center text-sm text-gray-500 dark:text-gray-400"
          >
            {{ t`No backups found yet for this company.` }}
          </div>
          <div
            v-for="b in backupsList"
            :key="b.filePath"
            class="p-2.5 flex items-center justify-between gap-3 text-sm"
          >
            <div class="min-w-0">
              <div class="font-medium truncate">{{ b.name }}</div>
              <div class="text-xs text-gray-500">
                {{ formatDate(b.modified) }} · {{ formatBytes(b.size) }}
              </div>
            </div>
            <Button :disabled="backupBusy" @click="confirmRestoreBackup(b)">
              {{ t`Restore` }}
            </Button>
          </div>
        </div>

        <div class="flex justify-end">
          <Button @click="backupsModalOpen = false">{{ t`Close` }}</Button>
        </div>
      </div>
    </Modal>
  </div>
</template>
<script lang="ts">
import { setupDummyInstance } from 'dummy';
import { t } from 'fyo';
import { Verb } from 'fyo/telemetry/types';
import { DateTime } from 'luxon';
import Button from 'src/components/Button.vue';
import LanguageSelector from 'src/components/Controls/LanguageSelector.vue';
import FeatherIcon from 'src/components/FeatherIcon.vue';
import Loading from 'src/components/Loading.vue';
import Modal from 'src/components/Modal.vue';
import { fyo } from 'src/initFyo';
import { showDialog, showToast } from 'src/utils/interactive';
import { updateConfigFiles } from 'src/utils/misc';
import { deleteDb, getSavePath, getSelectedFilePath } from 'src/utils/ui';
import type { ConfigFilesWithModified, DbBackupEntry } from 'utils/types';
import { defineComponent } from 'vue';

export default defineComponent({
  name: 'DatabaseSelector',
  components: {
    LanguageSelector,
    Loading,
    FeatherIcon,
    Modal,
    Button,
  },
  emits: ['file-selected', 'new-database'],
  data() {
    return {
      openModal: false,
      baseCount: 100,
      creationMessage: '',
      creationPercent: 0,
      creatingDemo: false,
      loadingDatabase: false,
      files: [],
      backupsModalOpen: false,
      backupTargetFile: null,
      backupsList: [],
      backupBusy: false,
    } as {
      openModal: boolean;
      baseCount: number;
      creationMessage: string;
      creationPercent: number;
      creatingDemo: boolean;
      loadingDatabase: boolean;
      files: ConfigFilesWithModified[];
      backupsModalOpen: boolean;
      backupTargetFile: ConfigFilesWithModified | null;
      backupsList: DbBackupEntry[];
      backupBusy: boolean;
    };
  },
  async mounted() {
    await this.setFiles();

    if (fyo.store.isDevelopment) {
      // @ts-ignore
      window.ds = this;
    }
  },
  methods: {
    truncate(value: string) {
      if (value.length < 72) {
        return value;
      }

      return '...' + value.slice(value.length - 72);
    },
    formatDate(isoDate: string) {
      return DateTime.fromISO(isoDate).toRelative();
    },
    formatBytes(bytes: number) {
      if (bytes < 1024) return `${bytes} B`;
      if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
      return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
    },
    async openBackupsModal(file: ConfigFilesWithModified) {
      this.backupTargetFile = file;
      this.backupsModalOpen = true;
      await this.refreshBackups();
    },
    async refreshBackups() {
      if (!this.backupTargetFile) {
        this.backupsList = [];
        return;
      }
      const res = await ipc.db.listBackups(this.backupTargetFile.dbPath);
      this.backupsList = res.data ?? [];
    },
    async createManualBackup() {
      if (!this.backupTargetFile || this.backupBusy) {
        return;
      }
      this.backupBusy = true;
      try {
        const res = await ipc.db.createBackup(this.backupTargetFile.dbPath);
        if (res.error) {
          showToast({ type: 'error', message: res.error.message });
          return;
        }
        showToast({ type: 'success', message: this.t`Backup created.` });
        await this.refreshBackups();
      } finally {
        this.backupBusy = false;
      }
    },
    async confirmRestoreBackup(backup: DbBackupEntry) {
      if (!this.backupTargetFile) {
        return;
      }
      const target = this.backupTargetFile;
      await showDialog({
        title: this.t`Restore ${target.companyName}?`,
        detail: this.t`A safety snapshot will be created before restoring from ${backup.name}.`,
        type: 'warning',
        buttons: [
          {
            label: this.t`Restore`,
            isPrimary: true,
            action: async () => {
              this.backupBusy = true;
              try {
                const res = await ipc.db.restoreBackup(
                  target.dbPath,
                  backup.filePath
                );
                if (res.error) {
                  showToast({ type: 'error', message: res.error.message });
                  return;
                }
                showToast({
                  type: 'success',
                  message: this.t`Database restored from ${backup.name}.`,
                });
                await this.setFiles();
                await this.refreshBackups();
              } finally {
                this.backupBusy = false;
              }
            },
          },
          {
            label: this.t`Cancel`,
            isEscape: true,
            action: () => null,
          },
        ],
      });
    },
    async deleteDb(i: number) {
      const file = this.files[i];
      const setFiles = this.setFiles.bind(this);

      await showDialog({
        title: t`Delete ${file.companyName}?`,
        detail: t`Database file: ${file.dbPath}`,
        type: 'warning',
        buttons: [
          {
            label: this.t`Yes`,
            async action() {
              await deleteDb(file.dbPath);
              await setFiles();
            },
            isPrimary: true,
          },
          {
            label: this.t`No`,
            action() {
              return null;
            },
            isEscape: true,
          },
        ],
      });
    },
    async createDemo() {
      if (!fyo.store.isDevelopment) {
        await this.startDummyInstanceSetup();
      } else {
        this.openModal = true;
      }
    },
    async startDummyInstanceSetup() {
      const { filePath, canceled } = await getSavePath('demo', 'db');
      if (canceled || !filePath) {
        return;
      }

      this.creatingDemo = true;
      await setupDummyInstance(
        filePath,
        fyo,
        1,
        this.baseCount,
        (message, percent) => {
          this.creationMessage = message;
          this.creationPercent = percent;
        }
      );

      updateConfigFiles(fyo);
      await fyo.purgeCache();
      await this.setFiles();
      this.fyo.telemetry.log(Verb.Created, 'dummy-instance');
      this.creatingDemo = false;
      this.$emit('file-selected', filePath);
    },
    async setFiles() {
      const dbList = await ipc.getDbList();
      this.files = dbList?.sort(
        (a, b) => Date.parse(b.modified) - Date.parse(a.modified)
      );
    },
    newDatabase() {
      if (this.creatingDemo) {
        return;
      }

      this.$emit('new-database');
    },
    async existingDatabase() {
      if (this.creatingDemo) {
        return;
      }

      const filePath = (await getSelectedFilePath())?.filePaths?.[0];
      this.emitFileSelected(filePath);
    },
    selectFile(file: ConfigFilesWithModified) {
      if (this.creatingDemo) {
        return;
      }

      this.emitFileSelected(file.dbPath);
    },
    emitFileSelected(filePath: string) {
      if (!filePath) {
        return;
      }

      this.$emit('file-selected', filePath);
    },
  },
});
</script>
