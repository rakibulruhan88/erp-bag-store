import {
  GatewayError,
  msisdn,
  parseBody,
  TIMEOUT_MS,
  type Balance,
  type SendResult,
} from './gateway-error.js';

// BulkSMSBD (bulksmsbd.net): GET /api/smsapi?api_key&type&number&senderid&message,
// JSON with response_code 202 on success. Its API takes the key in the query only.
const BASE = 'https://bulksmsbd.net/api';

async function get(path: string, params: Record<string, string>) {
  const url = new URL(`${BASE}${path}`);
  url.search = new URLSearchParams(params).toString();
  let response: Response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (error) {
    throw new GatewayError(`Could not reach BulkSMSBD: ${(error as Error).message}`, null, null);
  }
  const text = await response.text();
  const body = parseBody(text);
  if (!response.ok) {
    throw new GatewayError(`BulkSMSBD returned HTTP ${response.status}`, response.status, body);
  }
  return { text, body };
}

export async function sendSms(input: {
  apiKey: string;
  phone: string;
  senderId: string;
  message: string;
}): Promise<SendResult> {
  if (!input.senderId) {
    throw new GatewayError('BulkSMSBD needs a sender ID. Add it in SMS settings.', 422, null);
  }
  const { text, body } = await get('/smsapi', {
    api_key: input.apiKey,
    type: 'text',
    number: msisdn(input.phone),
    senderid: input.senderId,
    message: input.message,
  });
  const code = Number(/"response_code"\s*:\s*(\d+)/.exec(text)?.[1]);
  if (code !== 202) {
    const message = /"error_message"\s*:\s*"([^"]+)"/.exec(text)?.[1] ?? text.slice(0, 200);
    // 1002 sender ID wrong, 1003 key wrong, 1007 balance, 1011 user not found…
    const status = code === 1003 || code === 1011 ? 401 : code >= 1000 ? 422 : 503;
    throw new GatewayError(`BulkSMSBD: ${message || `code ${code}`}`, status, body);
  }
  const id = /"message_id"\s*:\s*"?([\w-]+)/.exec(text)?.[1] ?? null;
  return { messageId: id, raw: body };
}

export async function getBalance(apiKey: string): Promise<Balance> {
  const { text, body } = await get('/getBalanceApi', { api_key: apiKey });
  const match = /"balance"\s*:\s*"?([\d.]+)/.exec(text);
  if (!match) {
    const status = /1003|1011|invalid/i.test(text) ? 401 : 502;
    throw new GatewayError(`BulkSMSBD: ${text.slice(0, 200) || 'no answer'}`, status, body);
  }
  return { amount: Number(match[1]), currency: 'BDT', raw: body };
}
