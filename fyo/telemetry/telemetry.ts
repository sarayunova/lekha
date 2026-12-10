import { Fyo } from 'fyo';
import { Noun, Verb } from './types';

/**
 * Privacy-first no-op TelemetryManager:
 * Lekha operates strictly offline without sending analytics or usage beacons.
 */
export class TelemetryManager {
  #started = false;
  fyo: Fyo;

  constructor(fyo: Fyo) {
    this.fyo = fyo;
  }

  get hasCreds() {
    return false;
  }

  get started() {
    return this.#started;
  }

  start(_isOpened?: boolean): Promise<void> {
    this.#started = true;
    return Promise.resolve();
  }

  stop() {
    this.#started = false;
  }

  log(_verb: Verb, _noun: Noun, _more?: Record<string, unknown>) {
    // Intentionally a no-op: no background telemetry leaves the user's device.
  }

  logOpened(): Promise<void> {
    // Intentionally a no-op.
    return Promise.resolve();
  }
}
