import {
  findValue,
  GatewayError,
  isRecord,
  parseBody,
  TIMEOUT_MS,
  type Balance,
  type DeliveryState,
  type SendResult,
} from './gateway-error.js';

// smsgat.com REST API v1 (client panel → Developer REST API):
//   POST /sms/send, POST /sms/validate (dry run), GET /sms/{id}/status, GET /wallet/balance
const BASE = 'https://client.smsgat.com/api/v1';

async function request(apiKey: string, path: string, init: RequestInit = {}): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(`${BASE}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    throw new GatewayError(`Could not reach smsgat.com: ${(error as Error).message}`, null, null);
  }
  const body = parseBody(await response.text());
  const flagged = isRecord(body) && (body.success === false || body.status === 'error');
  if (!response.ok || flagged) {
    const message =
      (typeof body === 'string' && body.trim() ? body.slice(0, 300) : null) ??
      findValue(body, ['message', 'error', 'error_message', 'detail']) ??
      `smsgat.com returned HTTP ${response.status}`;
    throw new GatewayError(`smsgat.com: ${message}`, response.ok ? 422 : response.status, body);
  }
  return body;
}

const payload = (input: { phone: string; senderId: string; message: string }) =>
  JSON.stringify({ recipient: input.phone, sender_id: input.senderId, message: input.message });

export async function sendSms(input: {
  apiKey: string;
  phone: string;
  senderId: string;
  message: string;
}): Promise<SendResult> {
  const raw = await request(input.apiKey, '/sms/send', { method: 'POST', body: payload(input) });
  return { messageId: findValue(raw, ['message_id', 'messageId', 'msg_id', 'id', 'uid']), raw };
}

/** Dry run: the gateway checks key, sender ID, number and text, sends nothing, charges nothing. */
export async function validateSms(input: {
  apiKey: string;
  phone: string;
  senderId: string;
  message: string;
}): Promise<{ raw: unknown }> {
  const raw = await request(input.apiKey, '/sms/validate', {
    method: 'POST',
    body: payload(input),
  });
  return { raw };
}

export async function getDeliveryStatus(
  apiKey: string,
  messageId: string,
): Promise<{ state: DeliveryState; raw: unknown }> {
  const raw = await request(apiKey, `/sms/${encodeURIComponent(messageId)}/status`);
  const value = (
    findValue(raw, ['dlr_status', 'delivery_status', 'status', 'state']) ?? ''
  ).toLowerCase();
  const state: DeliveryState = /deliver|success|complete/.test(value)
    ? 'delivered'
    : /fail|reject|undeliver|expire|error|invalid/.test(value)
      ? 'failed'
      : 'pending';
  return { state, raw };
}

export async function getBalance(apiKey: string): Promise<Balance> {
  const raw = await request(apiKey, '/wallet/balance');
  const found = findValue(raw, ['available_balance', 'total_balance', 'balance', 'amount']);
  const amount = found !== null && Number.isFinite(Number(found)) ? Number(found) : null;
  return { amount, currency: findValue(raw, ['currency']), raw };
}

/**
 * Checks a key with a dry run (the balance answers even without a key). Only a
 * 401 or INVALID_API_KEY means the key is wrong; a refused sender ID or number
 * means the key was accepted.
 */
export async function verifyApiKey(apiKey: string): Promise<void> {
  try {
    await validateSms({
      apiKey,
      phone: '01700000000',
      senderId: 'CHECK',
      message: 'Connection check',
    });
  } catch (error) {
    if (!(error instanceof GatewayError)) {
      throw error;
    }
    if (error.status === 401 || findValue(error.body, ['error', 'code']) === 'INVALID_API_KEY') {
      throw error;
    }
    if (error.status !== null && error.status < 500) {
      return;
    }
    throw error;
  }
}
