import { isSafeExternalUrl } from './security';

export async function sendAPIRequest(
  endpoint: string,
  options: RequestInit | undefined
) {
  if (!isSafeExternalUrl(endpoint)) {
    throw new Error('Blocked unsafe API URL protocol');
  }

  return (await fetch(endpoint, options)).json() as unknown as {
    [key: string]: string | number | boolean;
  }[];
}
