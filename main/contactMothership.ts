import { app } from 'electron';
import type { Main } from 'main';
import { Creds } from 'utils/types';
import { rendererLog } from './helpers';

const emptyCreds: Creds = { errorLogUrl: '', telemetryUrl: '', tokenString: '' };

export function getUrlAndTokenString(): Creds {
  return { ...emptyCreds };
}

export function sendError(body: string, main: Main): Promise<void> {
  if (!app.isPackaged) {
    rendererLog(main, 'local error captured:', body);
  }
  return Promise.resolve();
}
