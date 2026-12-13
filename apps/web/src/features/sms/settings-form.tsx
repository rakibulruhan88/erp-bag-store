'use client';

import {
  countSegments,
  isMaskingSender,
  SMS_PROVIDER_NAMES,
  SMS_PROVIDERS,
  toLatinDigits,
  type SmsProvider,
  type SmsSettings,
  type SmsSetup,
} from '@bag-erp/shared';
import { KeyRound } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ConfirmButton } from '@/components/ui/confirm-button';
import { Field } from '@/components/ui/field';
import { FormError } from '@/components/ui/form-error';
import { Input } from '@/components/ui/input';
import { PasswordField } from '@/components/ui/password-field';
import { Select } from '@/components/ui/select';
import { StatusBadge } from '@/components/ui/status-badge';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { SaveBar } from '@/features/catalog/editor/save-bar';
import { explain } from '@/features/purchasing/explain';
import { browserApi } from '@/lib/browser-api';
import { formatMoney } from '@/lib/format';
import { useLeaveGuard } from '@/lib/use-leave-guard';

/** Gateways that refuse to send without a sender ID. */
const SENDER_REQUIRED: readonly SmsProvider[] = ['bulksmsbd', 'smsgat', 'automas'];

const providerOf = (value: string): SmsProvider =>
  SMS_PROVIDERS.find((provider) => provider === value) ?? 'bulksmsbd';

/** SMS on or off, test mode, the gateway and its key, the sender ID, and a test message. */
export function SmsSettingsForm({ setup }: { setup: SmsSetup }) {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const [form, setForm] = useState<SmsSettings>(setup.settings);
  const [saved, setSaved] = useState<SmsSettings>(setup.settings);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [senderDropped, setSenderDropped] = useState(false);
  const dirty = JSON.stringify(form) !== JSON.stringify(saved);
  const leaveGuard = useLeaveGuard(dirty);
  const set = <K extends keyof SmsSettings>(key: K, value: SmsSettings[K]) =>
    setForm((current) => ({ ...current, [key]: value }));
  const gateway = setup.gateways.find((entry) => entry.provider === form.provider);
  const name = SMS_PROVIDER_NAMES[form.provider];

  async function save() {
    // These gateways send nothing without a sender ID; say so now, not at the first SMS.
    if (form.enabled && !form.senderId && SENDER_REQUIRED.includes(form.provider)) {
      setFailure(t('sms.senderRequired', { gateway: SMS_PROVIDER_NAMES[form.provider] }));
      return;
    }
    setSaving(true);
    setFailure(null);
    try {
      const { data, error } = await browserApi.PUT('/api/v1/sms/settings', { body: form });
      if (data) {
        setSaved(data.settings);
        setForm(data.settings);
        router.refresh();
      } else {
        setFailure(explain(t, error));
      }
    } catch {
      setFailure(t('errors.UNEXPECTED'));
    }
    setSaving(false);
  }

  return (
    <div className="max-w-3xl space-y-4">
      {leaveGuard}
      {dirty ? (
        <SaveBar
          message={t('sms.unsaved')}
          saving={saving}
          onDiscard={() => setForm(saved)}
          onSave={() => void save()}
        />
      ) : null}
      {failure ? <FormError>{failure}</FormError> : null}

      <Card className="divide-y divide-border">
        <Toggle
          id="sms-enabled"
          checked={form.enabled}
          onChange={(value) => set('enabled', value)}
          label={t('sms.enabled')}
          hint={t('sms.enabledHint')}
        />
        <Toggle
          id="sms-test"
          checked={form.testMode}
          onChange={(value) => set('testMode', value)}
          label={t('sms.testMode')}
          hint={t('sms.testModeHint')}
        >
          {form.testMode ? (
            <span className="mt-2 inline-block">
              <StatusBadge tone="warning">{t('sms.testModeOn')}</StatusBadge>
            </span>
          ) : null}
        </Toggle>
      </Card>

      <Card className="space-y-4 p-4">
        <div>
          <h2 className="text-sm font-semibold">{t('sms.gatewayTitle')}</h2>
          <p className="text-muted-foreground">{t('sms.gatewayHint')}</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block space-y-1">
            <span className="block text-control">{t('sms.gateway')}</span>
            <Select
              value={form.provider}
              onChange={(change) => set('provider', providerOf(change.target.value))}
            >
              {SMS_PROVIDERS.map((provider) => (
                <option key={provider} value={provider}>
                  {SMS_PROVIDER_NAMES[provider]}
                  {setup.gateways.find((entry) => entry.provider === provider)?.connected
                    ? `, ${t('sms.connectedSuffix')}`
                    : ''}
                </option>
              ))}
            </Select>
          </label>
          <div className="space-y-1">
            <Field
              label={t('sms.senderId')}
              hint={t(`sms.senderHelp.${form.provider}`)}
              value={form.senderId}
              maxLength={16}
              lang="en"
              autoComplete="off"
              onChange={(change) => {
                // Gateways take only English letters and digits; Bangla digits become English ones.
                const typed = toLatinDigits(change.target.value);
                const kept = typed.replace(/[^A-Za-z0-9 .-]/g, '');
                setSenderDropped(kept !== typed);
                set('senderId', kept);
              }}
            />
            {senderDropped ? (
              <p className="text-xs text-warning">{t('sms.senderEnglishOnly')}</p>
            ) : null}
            {form.senderId ? (
              <p className="text-xs text-info">
                {isMaskingSender(form.senderId) ? t('sms.masking') : t('sms.nonMasking')}
              </p>
            ) : null}
          </div>
        </div>
        {form.provider !== saved.provider ? (
          <p className="text-xs text-warning">{t('sms.switchHint', { gateway: name })}</p>
        ) : null}
        <GatewayKey
          key={form.provider}
          provider={form.provider}
          connected={gateway?.connected ?? false}
          keyHint={gateway?.keyHint ?? null}
          money={(value) => formatMoney(value, locale)}
        />
      </Card>

      <TestSms testMode={saved.testMode} />
    </div>
  );
}

function Toggle({
  id,
  checked,
  onChange,
  label,
  hint,
  children,
}: {
  id: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
  hint: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-3 p-4">
      <Switch id={id} checked={checked} onCheckedChange={onChange} className="mt-0.5" />
      <div>
        <label htmlFor={id} className="font-semibold">
          {label}
        </label>
        <p className="text-muted-foreground">{hint}</p>
        {children}
      </div>
    </div>
  );
}

/** Connect, replace or remove one gateway's key, and see its balance. */
function GatewayKey({
  provider,
  connected,
  keyHint,
  money,
}: {
  provider: SmsProvider;
  connected: boolean;
  keyHint: string | null;
  money: (value: string) => string;
}) {
  const t = useTranslations();
  const router = useRouter();
  const name = SMS_PROVIDER_NAMES[provider];
  const [editing, setEditing] = useState(!connected);
  const [apiKey, setApiKey] = useState('');
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [balance, setBalance] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  async function connect() {
    setPending(true);
    setFailure(null);
    try {
      const { data, error } = await browserApi.PUT('/api/v1/sms/gateways/{provider}', {
        params: { path: { provider } },
        body: { apiKey: apiKey.trim() },
      });
      if (data) {
        setApiKey('');
        setEditing(false);
        router.refresh();
      } else {
        setFailure(explain(t, error));
      }
    } catch {
      setFailure(t('errors.UNEXPECTED'));
    }
    setPending(false);
  }

  async function checkBalance() {
    setChecking(true);
    setFailure(null);
    try {
      const { data, error } = await browserApi.GET('/api/v1/sms/gateways/{provider}/balance', {
        params: { path: { provider } },
      });
      if (data) {
        setBalance(data.amount === null ? '—' : money(data.amount.toFixed(2)));
      } else {
        setFailure(explain(t, error));
      }
    } catch {
      setFailure(t('errors.UNEXPECTED'));
    }
    setChecking(false);
  }

  return (
    <div className="space-y-3 rounded-md border border-border p-3">
      {failure ? <FormError>{failure}</FormError> : null}
      {connected && !editing ? (
        <div className="flex flex-wrap items-center gap-3">
          <KeyRound className="size-4 text-muted-foreground" aria-hidden />
          <span className="min-w-0 flex-1">
            <span className="block font-medium">{name}</span>
            <span lang="en" className="block text-xs text-muted-foreground tabular-nums">
              {t('sms.keySaved', { hint: keyHint ?? '' })}
            </span>
          </span>
          {balance ? (
            <span className="tabular-nums">
              <span className="text-muted-foreground">{t('sms.balance')}</span> {balance}
            </span>
          ) : null}
          <Button
            size="sm"
            onClick={() => void checkBalance()}
            disabled={checking}
            className="min-w-24"
          >
            {checking ? t('sms.checking') : t('sms.checkBalance')}
          </Button>
          <Button size="sm" onClick={() => setEditing(true)}>
            {t('sms.replaceKey')}
          </Button>
          <ConfirmButton
            label={t('sms.removeKey')}
            title={t('sms.removeTitle', { gateway: name })}
            description={t('sms.removeBody', { gateway: name })}
            confirmLabel={t('sms.removeKey')}
            danger
            onConfirm={async () => {
              const { error } = await browserApi.DELETE('/api/v1/sms/gateways/{provider}', {
                params: { path: { provider } },
              });
              if (error) {
                return explain(t, error);
              }
              router.refresh();
            }}
          />
        </div>
      ) : (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(submit) => {
            submit.preventDefault();
            void connect();
          }}
        >
          <div className="min-w-64 flex-1">
            <PasswordField
              label={`${name}: ${t('sms.apiKey')}`}
              value={apiKey}
              autoComplete="off"
              onChange={(change) => setApiKey(change.target.value)}
            />
          </div>
          <Button
            type="submit"
            variant="primary"
            disabled={pending || apiKey.trim().length < 8}
            className="min-w-24"
          >
            {pending ? t('sms.connecting') : t('sms.connect')}
          </Button>
          {connected ? (
            <Button onClick={() => setEditing(false)} disabled={pending}>
              {t('common.cancel')}
            </Button>
          ) : null}
          <p className="basis-full text-xs text-muted-foreground">
            {t('sms.apiKeyHint')} {connected ? '' : t('sms.noKeyYet')}
          </p>
        </form>
      )}
    </div>
  );
}

function TestSms({ testMode }: { testMode: boolean }) {
  const t = useTranslations();
  const [to, setTo] = useState('');
  const [body, setBody] = useState(() => t('sms.testBody'));
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const length = countSegments(body);

  async function send() {
    setPending(true);
    setResult(null);
    try {
      const { data, error } = await browserApi.POST('/api/v1/sms/test', { body: { to, body } });
      if (data) {
        const bad = data.status === 'FAILED' || data.status === 'SKIPPED';
        setResult({
          ok: !bad,
          text: [t(`sms.sentResult.${data.status}`), data.error ?? ''].join(' ').trim(),
        });
      } else {
        setResult({ ok: false, text: explain(t, error) });
      }
    } catch {
      setResult({ ok: false, text: t('errors.UNEXPECTED') });
    }
    setPending(false);
  }

  return (
    <Card className="space-y-3 p-4">
      <h2 className="text-sm font-semibold">{t('sms.testTitle')}</h2>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block space-y-1">
          <span className="block text-control">{t('sms.phone')}</span>
          <Input
            inputMode="tel"
            lang="en"
            placeholder="01XXXXXXXXX"
            value={to}
            onChange={(change) => setTo(change.target.value)}
          />
        </label>
        <label className="block space-y-1 sm:col-span-2">
          <span className="block text-control">{t('sms.message')}</span>
          <Textarea
            rows={2}
            maxLength={480}
            value={body}
            onChange={(change) => setBody(change.target.value)}
          />
          <span className="block text-right text-xs text-muted-foreground tabular-nums">
            {t('sms.length', { characters: length.characters, segments: length.segments })}
            {length.encoding === 'UNICODE' ? ` · ${t('sms.unicode')}` : ''}
          </span>
        </label>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-3">
        {result ? (
          <p role="status" className={result.ok ? 'mr-auto text-success' : 'mr-auto text-danger'}>
            {result.text}
          </p>
        ) : null}
        <Button
          onClick={() => void send()}
          disabled={pending || !to.trim() || !body.trim()}
          className="min-w-24"
        >
          {pending ? t('sms.sending') : testMode ? t('sms.checkTest') : t('sms.sendTest')}
        </Button>
      </div>
    </Card>
  );
}
