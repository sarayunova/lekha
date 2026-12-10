import { ipcMain, Menu, shell } from 'electron';
import { Main } from '../main';
import { IPC_MESSAGES } from '../utils/messages';
import { emitMainProcessError } from 'backend/helpers';
import config from 'utils/config';
import type { ConfigMap } from 'fyo/core/types';
import { isSafeExternalUrl } from './security';

export default function registerIpcMainMessageListeners(main: Main) {
  ipcMain.on(IPC_MESSAGES.OPEN_MENU, (event) => {
    if (event.sender === null) {
      return;
    }

    const menu = Menu.getApplicationMenu();
    if (menu === null) {
      return;
    }

    menu.popup({ window: main.mainWindow! });
  });

  ipcMain.on(IPC_MESSAGES.RELOAD_MAIN_WINDOW, () => {
    main.mainWindow!.reload();
  });

  ipcMain.on(IPC_MESSAGES.MINIMIZE_MAIN_WINDOW, () => {
    main.mainWindow!.minimize();
  });

  ipcMain.on(IPC_MESSAGES.MAXIMIZE_MAIN_WINDOW, () => {
    main.mainWindow!.isMaximized()
      ? main.mainWindow!.unmaximize()
      : main.mainWindow!.maximize();
  });

  ipcMain.on(IPC_MESSAGES.ISMAXIMIZED_MAIN_WINDOW, (event) => {
    const isMaximized = main.mainWindow?.isMaximized() ?? false;
    event.sender.send(IPC_MESSAGES.ISMAXIMIZED_RESULT, isMaximized);
  });

  ipcMain.on(IPC_MESSAGES.ISFULLSCREEN_MAIN_WINDOW, (event) => {
    const isFullscreen = main.mainWindow?.isFullScreen() ?? false;
    event.sender.send(IPC_MESSAGES.ISFULLSCREEN_RESULT, isFullscreen);
  });

  ipcMain.on(IPC_MESSAGES.CLOSE_MAIN_WINDOW, () => {
    main.mainWindow!.close();
  });

  ipcMain.on(IPC_MESSAGES.OPEN_EXTERNAL, (_, link: string) => {
    if (!isSafeExternalUrl(link)) {
      return;
    }
    shell.openExternal(link).catch((err) => emitMainProcessError(err));
  });

  ipcMain.on(IPC_MESSAGES.SHOW_ITEM_IN_FOLDER, (_, filePath: string) => {
    return shell.showItemInFolder(filePath);
  });

  ipcMain.on(IPC_MESSAGES.STORE_GET, (event, key: keyof ConfigMap) => {
    event.returnValue =
      typeof key === 'string' && key.length ? config.get(key) : undefined;
  });

  ipcMain.on(
    IPC_MESSAGES.STORE_SET,
    (event, key: keyof ConfigMap, value: ConfigMap[keyof ConfigMap]) => {
      if (typeof key === 'string' && key.length) {
        config.set(key, value);
      }
      event.returnValue = true;
    }
  );

  ipcMain.on(IPC_MESSAGES.STORE_DELETE, (event, key: keyof ConfigMap) => {
    if (typeof key === 'string' && key.length) {
      config.delete(key);
    }
    event.returnValue = true;
  });
}
