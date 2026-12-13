import {
  GatewayError,
  isRecord,
  scalar,
  parseBody,
  TIMEOUT_MS,
  type Balance,
  type DeliveryState,
  type SendResult,
} from './gateway-error.js';

// Alpha SMS (sms.net.bd): POST /sendsms, /report/request/{id}/, /user/balance/.
// A form body keeps the key out of URLs and access logs. `error` 0 is success.
const BASE = 'https://api.sms.net.bd';

/** Alpha's own error codes that will not succeed on a retry. */
const PERMANENT = new Set([400, 403, 404, 405, 410, 411, 412, 413, 414, 415, 416, 417, 420]);

async function request(apiKey: string, path: string, params: Record<string, string> = {}) {
  let response: Response;
  try {
    response = await fetch(`${BASE}${path}`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ api_key: apiKey, ...params }).toString(),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    throw new GatewayError(`Could not reach Alpha SMS: ${(error as Error).message}`, null, null);
  }
  const body = parseBody(await response.text());
  if (!response.ok) {
    throw new GatewayError(`Alpha SMS returned HTTP ${response.status}`, response.status, body);
  }
  const code = isRecord(body) ? Number(body.error) : Number.NaN;
  if (!Number.isFinite(code)) {
    throw new GatewayError('Alpha SMS sent an answer that could not be read', 502, body);
  }
  if (code !== 0) {
    const message =
      isRecord(body) && typeof body.msg === 'string' && body.msg ? body.msg : `Error ${code}`;
    // 405 "Authorization required" is how Alpha answers a wrong key.
    const status = code === 405 ? 401 : PERMANENT.has(code) ? 422 : 503;
    throw new GatewayError(`Alpha SMS: ${message}`, status, body);
  }
  const data = isRecord(body) && isRecord(body.data) ? body.data : {};
  return { body, data };
}

export async function sendSms(input: {
  apiKey: string;
  phone: string;
  senderId: string;
  message: string;
}): Promise<SendResult> {
  const { body, data } = await request(input.apiKey, '/sendsms', {
    to: input.phone,
    msg: input.message,
    // Without a sender ID Alpha sends from its own non-masking number.
    ...(input.senderId ? { sender_id: input.senderId } : {}),
  });
  return { messageId: scalar(data.request_id), raw: body };
}

export async function getDeliveryStatus(
  apiKey: string,
  messageId: string,
): Promise<{ state: DeliveryState; raw: unknown }> {
  const { body, data } = await request(apiKey, `/report/request/${encodeURIComponent(messageId)}/`);
  const first = Array.isArray(data.recipients) ? data.recipients.find(isRecord) : undefined;
  const value = (scalar(first?.status) ?? scalar(data.request_status) ?? '').toLowerCase();
  const state: DeliveryState = /deliver|success/.test(value)
    ? 'delivered'
    : /fail|reject|undeliver|expire|error|invalid|block/.test(value)
      ? 'failed'
      : 'pending';
  return { state, raw: body };
}

export async function getBalance(apiKey: string): Promise<Balance> {
  const { body, data } = await request(apiKey, '/user/balance/');
  const amount = Number(data.balance);
  return { amount: Number.isFinite(amount) ? amount : null, currency: 'BDT', raw: body };
}
