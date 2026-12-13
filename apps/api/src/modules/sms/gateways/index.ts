import type { SmsProvider } from '@bag-erp/shared';
import * as alpha from './alpha.js';
import * as automas from './automas.js';
import * as bulksmsbd from './bulksmsbd.js';
import type { Balance, DeliveryState } from './gateway-error.js';
import * as smsgat from './smsgat.js';

export { GatewayError, truncateJson } from './gateway-error.js';

export interface DispatchResult {
  /** Only checked by the gateway (test mode), not sent. */
  validated: boolean;
  messageId: string | null;
  raw: unknown;
}

/**
 * One way to send, whichever gateway is chosen. In test mode smsgat checks the
 * message with a dry run; the others have none, so only their key is checked.
 */
export async function dispatch(
  provider: SmsProvider,
  input: { apiKey: string; phone: string; senderId: string; message: string; check: boolean },
): Promise<DispatchResult> {
  if (input.check) {
    if (provider === 'smsgat') {
      const { raw } = await smsgat.validateSms(input);
      return { validated: true, messageId: null, raw };
    }
    const balance = await getBalance(provider, input.apiKey);
    return { validated: true, messageId: null, raw: { testMode: true, balance: balance.amount } };
  }
  const client = { smsgat, alpha, automas, bulksmsbd }[provider];
  const { messageId, raw } = await client.sendSms(input);
  return { validated: false, messageId, raw };
}

export function getBalance(provider: SmsProvider, apiKey: string): Promise<Balance> {
  return { smsgat, alpha, automas, bulksmsbd }[provider].getBalance(apiKey);
}

/** Checks a key without sending anything. Throws GatewayError; status 401 is a wrong key. */
export async function verifyApiKey(provider: SmsProvider, apiKey: string): Promise<void> {
  if (provider === 'smsgat') {
    await smsgat.verifyApiKey(apiKey);
    return;
  }
  await getBalance(provider, apiKey);
}

export function getDeliveryStatus(
  provider: 'smsgat' | 'alpha',
  apiKey: string,
  messageId: string,
): Promise<{ state: DeliveryState; raw: unknown }> {
  return provider === 'alpha'
    ? alpha.getDeliveryStatus(apiKey, messageId)
    : smsgat.getDeliveryStatus(apiKey, messageId);
}
