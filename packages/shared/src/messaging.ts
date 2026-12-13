import { z } from 'zod';
import { pageSchema, paginationQuerySchema } from './pagination.js';

const id = z.uuid();
const person = z.object({ id, fullName: z.string() });

// Gateways: Bangladeshi SMS providers, names only (keys never leave the API).

export const SMS_PROVIDERS = ['bulksmsbd', 'smsgat', 'alpha', 'automas'] as const;
export type SmsProvider = (typeof SMS_PROVIDERS)[number];
export const SMS_PROVIDER_NAMES: Record<SmsProvider, string> = {
  bulksmsbd: 'BulkSMSBD',
  smsgat: 'smsgat.com',
  alpha: 'Alpha SMS',
  automas: 'Automas SMS',
};
/** Gateways that tell us later whether a message reached the phone. */
export const SMS_DELIVERY_REPORTS: readonly SmsProvider[] = ['smsgat', 'alpha'];

/**
 * A sender ID with letters is masking (the shop's name shows as the sender,
 * approved by the operator, costs more); only digits is non-masking.
 */
export function isMaskingSender(senderId: string): boolean {
  return /[a-z]/i.test(senderId);
}

// Events and their texts

export const SMS_EVENTS = ['sale', 'credit_sale', 'payment', 'reminder'] as const;
export type SmsEvent = (typeof SMS_EVENTS)[number];

/** Everything a log row can be, besides the template events. */
export const SMS_LOG_EVENTS = [...SMS_EVENTS, 'test'] as const;
export type SmsLogEvent = (typeof SMS_LOG_EVENTS)[number];

export const SMS_VARIABLES = [
  'name',
  'full_name',
  'invoice_no',
  'total',
  'paid',
  'credit',
  'amount',
  'payment_no',
  'due',
  'date',
  'store_name',
  'shop_name',
  'shop_phone',
] as const;
export type SmsVariable = (typeof SMS_VARIABLES)[number];
export type SmsVars = Partial<Record<SmsVariable, string>>;

const COMMON: SmsVariable[] = ['name', 'full_name', 'due', 'date', 'shop_name', 'shop_phone'];

export interface SmsTemplateDef {
  event: SmsEvent;
  /** Sent on its own when switched on; `false` for one sent only by a person. */
  automatic: boolean;
  defaultEnabled: boolean;
  defaultBody: string;
  variables: SmsVariable[];
}

export const SMS_TEMPLATE_DEFS: readonly SmsTemplateDef[] = [
  {
    event: 'sale',
    automatic: true,
    defaultEnabled: false,
    defaultBody:
      'Thank you {name} for shopping at {shop_name}. Invoice {invoice_no}, total Tk {total}.',
    variables: [...COMMON, 'invoice_no', 'total', 'paid', 'store_name'],
  },
  {
    event: 'credit_sale',
    automatic: true,
    defaultEnabled: true,
    defaultBody:
      'Dear {name}, Tk {credit} of invoice {invoice_no} is on your account at {shop_name}. Total due Tk {due}.',
    variables: [...COMMON, 'invoice_no', 'total', 'paid', 'credit', 'store_name'],
  },
  {
    event: 'payment',
    automatic: true,
    defaultEnabled: true,
    defaultBody:
      'Dear {name}, we received Tk {amount} ({payment_no}). Due now Tk {due}. Thank you, {shop_name}.',
    variables: [...COMMON, 'amount', 'payment_no', 'store_name'],
  },
  {
    event: 'reminder',
    automatic: false,
    defaultEnabled: true,
    defaultBody:
      'Dear {name}, Tk {due} is due at {shop_name}. Please pay when you can. Call {shop_phone}.',
    variables: COMMON,
  },
];

export const smsTemplateDef = (event: SmsEvent): SmsTemplateDef =>
  SMS_TEMPLATE_DEFS.find((def) => def.event === event) ?? (SMS_TEMPLATE_DEFS[0] as SmsTemplateDef);

export const SMS_SAMPLE_VARS: Required<SmsVars> = {
  name: 'Karim',
  full_name: 'Karim Hossain',
  invoice_no: 'INV-01042',
  total: '2,450',
  paid: '1,450',
  credit: '1,000',
  amount: '500',
  payment_no: 'CPY-00031',
  due: '1,500',
  date: '13 Dec',
  store_name: 'Store 1',
  shop_name: 'Bag House',
  shop_phone: '01700-000000',
};

/** Fills `{variables}`. A known variable with nothing to show disappears; spacing is tidied. */
export function renderSms(template: string, vars: SmsVars): string {
  const known = new Set<string>(SMS_VARIABLES);
  return template
    .replace(/\{(\w+)\}/g, (match, key: string) =>
      known.has(key) ? (vars[key as SmsVariable] ?? '') : match,
    )
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/ +([.,!?])/g, '$1')
    .replace(/\.{2,}/g, '.')
    .trim();
}

/** `{variables}` in a text that the software does not know. */
export function unknownVariables(template: string): string[] {
  const known = new Set<string>(SMS_VARIABLES);
  return [...template.matchAll(/\{(\w+)\}/g)]
    .map((match) => match[1] ?? '')
    .filter((key) => !known.has(key));
}

// GSM 03.38 basic set plus the extension table. Anything else (Bangla, emoji,
// curly quotes) makes it a Unicode SMS, which holds 70 characters, not 160.
const GSM_BASIC =
  '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà';
const GSM_EXTENDED = '^{}\\[~]|€';

export interface SmsLength {
  encoding: 'GSM' | 'UNICODE';
  characters: number;
  segments: number;
  perSegment: number;
}

export function countSegments(text: string): SmsLength {
  const chars = Array.from(text);
  if (chars.every((char) => GSM_BASIC.includes(char) || GSM_EXTENDED.includes(char))) {
    const units = chars.reduce((sum, char) => sum + (GSM_EXTENDED.includes(char) ? 2 : 1), 0);
    const perSegment = units <= 160 ? 160 : 153;
    return {
      encoding: 'GSM',
      characters: units,
      segments: units === 0 ? 0 : Math.ceil(units / perSegment),
      perSegment,
    };
  }
  // UCS-2 counts UTF-16 code units, so an emoji takes two.
  const units = text.length;
  const perSegment = units <= 70 ? 70 : 67;
  return {
    encoding: 'UNICODE',
    characters: units,
    segments: units === 0 ? 0 : Math.ceil(units / perSegment),
    perSegment,
  };
}

/** "2450.00" → "2,450"; "1200.50" → "1,200.50": how amounts read in an SMS. */
export function smsAmount(value: string): string {
  const [whole = '0', fraction = '00'] = value.replace(/^-/, '').split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return fraction === '00' || fraction === '0' ? grouped : `${grouped}.${fraction.padEnd(2, '0')}`;
}

// Settings

export const smsSettingsSchema = z.object({
  /** Off: nothing is sent, automatic or by hand. */
  enabled: z.boolean(),
  provider: z.enum(SMS_PROVIDERS),
  /** A name is masking, a number non-masking; empty lets some gateways use their own. */
  senderId: z
    .string()
    .trim()
    .max(16)
    .regex(/^[A-Za-z0-9 .-]*$/, 'Letters, digits, spaces, dots and dashes only'),
  /** The gateway only checks each message (where it can); nothing is sent or charged. */
  testMode: z.boolean(),
});
export type SmsSettings = z.infer<typeof smsSettingsSchema>;
export const DEFAULT_SMS_SETTINGS: SmsSettings = {
  enabled: false,
  provider: 'bulksmsbd',
  senderId: '',
  testMode: true,
};

export const smsGatewaySchema = z.object({
  provider: z.enum(SMS_PROVIDERS),
  connected: z.boolean(),
  /** The key's last four characters, to tell which one is saved. */
  keyHint: z.string().nullable(),
  connectedAt: z.iso.datetime().nullable(),
});
export type SmsGateway = z.infer<typeof smsGatewaySchema>;

export const smsSetupSchema = z.object({
  settings: smsSettingsSchema,
  gateways: z.array(smsGatewaySchema),
});
export type SmsSetup = z.infer<typeof smsSetupSchema>;

export const connectSmsGatewaySchema = z.object({
  apiKey: z.string().trim().min(8, 'Paste the whole API key').max(300),
});
export type ConnectSmsGatewayInput = z.infer<typeof connectSmsGatewaySchema>;

export const smsBalanceSchema = z.object({
  amount: z.number().nullable(),
  currency: z.string().nullable(),
});
export type SmsBalance = z.infer<typeof smsBalanceSchema>;

// Templates

export const smsTemplateSchema = z.object({
  event: z.enum(SMS_EVENTS),
  enabled: z.boolean(),
  body: z.string(),
  /** `true` until someone changes it. */
  isDefault: z.boolean(),
  updatedAt: z.iso.datetime().nullable(),
  updatedBy: person.nullable(),
});
export type SmsTemplate = z.infer<typeof smsTemplateSchema>;
export const smsTemplateListSchema = z.object({ templates: z.array(smsTemplateSchema) });
export type SmsTemplateList = z.infer<typeof smsTemplateListSchema>;

export const saveSmsTemplateSchema = z.object({
  enabled: z.boolean(),
  body: z.string().trim().min(1, 'Write the message').max(480),
});
export type SaveSmsTemplateInput = z.infer<typeof saveSmsTemplateSchema>;

// The message log

export const SMS_STATUSES = [
  'QUEUED',
  'RETRY',
  'SENT',
  'DELIVERED',
  'FAILED',
  'SKIPPED',
  'VALIDATED',
  'LOGGED',
] as const;
export type SmsStatus = (typeof SMS_STATUSES)[number];

export const smsMessageSchema = z.object({
  id,
  event: z.enum(SMS_LOG_EVENTS),
  phone: z.string(),
  body: z.string(),
  segments: z.number().int(),
  encoding: z.enum(['GSM', 'UNICODE']),
  status: z.enum(SMS_STATUSES),
  provider: z.enum(SMS_PROVIDERS).nullable(),
  senderId: z.string().nullable(),
  testMode: z.boolean(),
  error: z.string().nullable(),
  attempts: z.number().int(),
  customer: z.object({ id, code: z.string(), name: z.string() }).nullable(),
  sale: z.object({ id, number: z.string() }).nullable(),
  payment: z.object({ id, number: z.string() }).nullable(),
  sentBy: person.nullable(),
  createdAt: z.iso.datetime(),
  sentAt: z.iso.datetime().nullable(),
  deliveredAt: z.iso.datetime().nullable(),
});
export type SmsMessage = z.infer<typeof smsMessageSchema>;
export const smsMessagePageSchema = pageSchema(smsMessageSchema);
export type SmsMessagePage = z.infer<typeof smsMessagePageSchema>;

export const smsMessageQuerySchema = paginationQuerySchema.extend({
  status: z.enum(SMS_STATUSES).optional(),
  event: z.enum(SMS_LOG_EVENTS).optional(),
  customerId: id.optional(),
});
export type SmsMessageQuery = z.infer<typeof smsMessageQuerySchema>;

export const testSmsSchema = z.object({
  to: z.string().trim().min(1).max(20),
  body: z.string().trim().min(1, 'Write the message').max(480),
});
export type TestSmsInput = z.infer<typeof testSmsSchema>;

/** A reminder to a customer; without `body` the reminder template is used. */
export const remindCustomerSchema = z.object({
  body: z.string().trim().min(1).max(480).nullable(),
});
export type RemindCustomerInput = z.infer<typeof remindCustomerSchema>;

export const smsPreviewSchema = z.object({ body: z.string() });
export type SmsPreview = z.infer<typeof smsPreviewSchema>;
