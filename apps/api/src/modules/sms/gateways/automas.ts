import {
  GatewayError,
  parseBody,
  scalar,
  TIMEOUT_MS,
  type Balance,
  type SendResult,
} from './gateway-error.js';

// Automas SMS (asms.automas.com.bd): POST /smsapiv3 and /getbalancev3, form body.
//   send    → {"response":[{"status":0,"id":296334,"msisdn":"017…"}]}
//   balance → {"response":"1234.50"} or a status code such as "106"
// Automas only pushes delivery reports, so its messages stay at Sent.
const BASE = 'https://api.automas.com.bd';

const STATUS_TEXT: Record<number, string> = {
  101: 'Invalid message length',
  102: 'Sender ID is not valid',
  103: 'Authentication failed',
  104: 'Invalid user',
  105: 'Invalid phone number',
  106: 'Incorrect API key',
  107: 'User account suspended',
  108: 'IP address not allowed',
  109: 'API access not allowed',
  110: 'Number is on the Do Not Disturb list',
  111: 'Spam word detected in the message',
  1000: 'Insufficient balance',
  2000: 'Destination provider unavailable',
  2300: 'Destination route issue',
  2400: 'Destination route not permitted',
  3000: 'Destination provider unavailable',
  3300: 'System error',
  4000: 'Destination provider unavailable',
};
const AUTH_CODES = new Set([103, 104, 106]);
const TEMPORARY_CODES = new Set([2000, 2300, 3000, 3300, 4000]);

function toError(code: number, body: unknown): GatewayError {
  const status = AUTH_CODES.has(code) ? 401 : TEMPORARY_CODES.has(code) ? 503 : 422;
  return new GatewayError(`Automas SMS: ${STATUS_TEXT[code] ?? `Error ${code}`}`, status, body);
}

async function request(apiKey: string, path: string, params: Record<string, string> = {}) {
  let response: Response;
  try {
    response = await fetch(`${BASE}${path}`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ apikey: apiKey, ...params }).toString(),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (error) {
    throw new GatewayError(`Could not reach Automas SMS: ${(error as Error).message}`, null, null);
  }
  const body = parseBody(await response.text());
  if (!response.ok) {
    throw new GatewayError(`Automas SMS returned HTTP ${response.status}`, response.status, body);
  }
  if (typeof body !== 'object' || body === null || !('response' in body)) {
    throw new GatewayError('Automas SMS sent an answer that could not be read', 502, body);
  }
  return { body, response: (body as { response: unknown }).response };
}

/** Anything beyond plain ASCII (and line breaks) needs a Unicode SMS. */
const isUnicode = (message: string) =>
  Array.from(message).some((char) => {
    const code = char.charCodeAt(0);
    return !(code === 10 || code === 13 || (code >= 32 && code <= 126));
  });

export async function sendSms(input: {
  apiKey: string;
  phone: string;
  senderId: string;
  message: string;
}): Promise<SendResult> {
  if (!input.senderId) {
    throw new GatewayError('Automas SMS needs a sender ID (your non-masking number).', 422, null);
  }
  const unicode = isUnicode(input.message);
  const long = input.message.length > (unicode ? 70 : 160);
  const { body, response } = await request(input.apiKey, '/smsapiv3', {
    sender: input.senderId,
    msisdn: input.phone,
    smstext: input.message,
    ...(long ? { type: 'long' } : {}),
    ...(unicode ? { smsformat: '8' } : {}),
  });
  const first = Array.isArray(response)
    ? response.find(
        (row): row is Record<string, unknown> => typeof row === 'object' && row !== null,
      )
    : undefined;
  const code = Number(first?.status);
  if (!first || !Number.isFinite(code)) {
    throw new GatewayError('Automas SMS sent an answer that could not be read', 502, body);
  }
  if (code !== 0) {
    throw toError(code, body);
  }
  return {
    messageId: scalar(first.id),
    raw: body,
  };
}

export async function getBalance(apiKey: string): Promise<Balance> {
  const { body, response } = await request(apiKey, '/getbalancev3');
  const value = (scalar(response) ?? '').trim();
  if (/^\d+$/.test(value) && STATUS_TEXT[Number(value)]) {
    throw toError(Number(value), body);
  }
  const amount = Number(value);
  if (!value || !Number.isFinite(amount)) {
    throw new GatewayError('Automas SMS sent an answer that could not be read', 502, body);
  }
  return { amount, currency: 'BDT', raw: body };
}
