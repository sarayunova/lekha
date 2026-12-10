import { app, dialog, shell } from 'electron';
import { autoUpdater, UpdateInfo } from 'electron-updater';
import { Main } from '../main';
import { fetchLatestPortableRelease } from './portableUpdate';
import { isSafeExternalUrl } from './security';

export async function checkPortableReleaseUpdate(): Promise<void> {
  const currentVersion = app.getVersion();
  const result = await fetchLatestPortableRelease(currentVersion);
  if (!result || !result.hasUpdate) {
    return;
  }

  const option = await dialog.showMessageBox({
    type: 'info',
    title: 'Update Available',
    message: `Lekha v${result.latestVersion} is available (installed: v${currentVersion}). Open the download page?`,
    buttons: ['Download', 'Later'],
    defaultId: 0,
    cancelId: 1,
  });

  if (option.response === 0 && isSafeExternalUrl(result.releaseUrl)) {
    await shell.openExternal(result.releaseUrl);
  }
}

export default function registerAutoUpdaterListeners(main: Main) {
  autoUpdater.autoDownload = false;
  autoUpdater.allowPrerelease = false;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on('error', (error) => {
    if (!main.checkedForUpdate) {
      main.checkedForUpdate = true;
    }

    // Update checks run silently, failing to reach GitHub or a release
    // without update metadata shouldn't interrupt the user.
    console.error('auto update failed:', error);
  });

  // eslint-disable-next-line @typescript-eslint/no-misused-promises
  autoUpdater.on('update-available', async (info: UpdateInfo) => {
    const currentVersion = app.getVersion();
    const nextVersion = info.version;
    const isCurrentBeta = currentVersion.includes('beta');
    const isNextBeta = nextVersion.includes('beta');

    let downloadUpdate = true;
    if (!isCurrentBeta && isNextBeta) {
      const option = await dialog.showMessageBox({
        type: 'info',
        title: 'Update Available',
        message: `Download version ${nextVersion}?`,
        buttons: ['Yes', 'No'],
      });

      downloadUpdate = option.response === 0;
    }

    if (!downloadUpdate) {
      return;
    }

    await autoUpdater.downloadUpdate();
  });

  // eslint-disable-next-line @typescript-eslint/no-misused-promises
  autoUpdater.on('update-downloaded', async () => {
    const option = await dialog.showMessageBox({
      type: 'info',
      title: 'Update Downloaded',
      message: 'Restart Lekha to install update?',
      buttons: ['Yes', 'No'],
    });

    if (option.response === 1) {
      return;
    }

    autoUpdater.quitAndInstall();
  });
}
