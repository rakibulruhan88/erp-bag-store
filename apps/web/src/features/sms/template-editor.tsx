'use client';

import {
  renderSms,
  SMS_SAMPLE_VARS,
  unknownVariables,
  type SmsEvent,
  type SmsVariable,
} from '@bag-erp/shared';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { FormError } from '@/components/ui/form-error';
import { Input } from '@/components/ui/input';
import { StatusBadge } from '@/components/ui/status-badge';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { SaveBar } from '@/features/catalog/editor/save-bar';
import { explain } from '@/features/purchasing/explain';
import { browserApi } from '@/lib/browser-api';
import { useLeaveGuard } from '@/lib/use-leave-guard';
import { PhonePreview } from './phone-preview';

interface Draft {
  enabled: boolean;
  body: string;
}

/**
 * One event's SMS text: switch it on or off, write it with variables, see it
 * on a phone with real-looking details and its SMS count, and send a test.
 */
export function TemplateEditor({
  event,
  automatic,
  variables,
  defaultBody,
  initial,
  smsOn,
  testMode,
  shopName,
  shopPhone,
}: {
  event: SmsEvent;
  automatic: boolean;
  variables: SmsVariable[];
  defaultBody: string;
  initial: Draft;
  smsOn: boolean;
  testMode: boolean;
  shopName: string;
  shopPhone: string;
}) {
  const t = useTranslations();
  const router = useRouter();
  const area = useRef<HTMLTextAreaElement>(null);
  const [form, setForm] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [testTo, setTestTo] = useState('');
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);
  const dirty = form.enabled !== saved.enabled || form.body !== saved.body;
  const leaveGuard = useLeaveGuard(dirty);
  const sample = renderSms(form.body, {
    ...SMS_SAMPLE_VARS,
    ...(shopName ? { shop_name: shopName } : {}),
    ...(shopPhone ? { shop_phone: shopPhone } : {}),
  });
  const unknown = unknownVariables(form.body);

  function insert(key: SmsVariable) {
    const token = `{${key}}`;
    const element = area.current;
    const start = element?.selectionStart ?? form.body.length;
    const end = element?.selectionEnd ?? start;
    setForm((current) => ({
      ...current,
      body: current.body.slice(0, start) + token + current.body.slice(end),
    }));
    requestAnimationFrame(() => {
      element?.focus();
      element?.setSelectionRange(start + token.length, start + token.length);
    });
  }

  async function save() {
    setSaving(true);
    setFailure(null);
    try {
      const { data, error } = await browserApi.PUT('/api/v1/sms/templates/{event}', {
        params: { path: { event } },
        body: { enabled: form.enabled, body: form.body },
      });
      if (data) {
        setSaved(form);
        router.refresh();
      } else {
        setFailure(explain(t, error));
      }
    } catch {
      setFailure(t('errors.UNEXPECTED'));
    }
    setSaving(false);
  }

  async function sendTest() {
    setTesting(true);
    setTestResult(null);
    try {
      const { data, error } = await browserApi.POST('/api/v1/sms/test', {
        body: { to: testTo, body: sample },
      });
      if (data) {
        const bad = data.status === 'FAILED' || data.status === 'SKIPPED';
        setTestResult({
          ok: !bad,
          text: [t(`sms.sentResult.${data.status}`), data.error ?? ''].join(' ').trim(),
        });
      } else {
        setTestResult({ ok: false, text: explain(t, error) });
      }
    } catch {
      setTestResult({ ok: false, text: t('errors.UNEXPECTED') });
    }
    setTesting(false);
  }

  return (
    <>
      {leaveGuard}
      {dirty ? (
        <SaveBar
          message={t('sms.unsaved')}
          saving={saving}
          onDiscard={() => setForm(saved)}
          onSave={() => void save()}
        />
      ) : null}
      <div className="grid items-start gap-4 lg:grid-cols-main-aside">
        <div className="min-w-0 space-y-4">
          {failure ? <FormError>{failure}</FormError> : null}
          <Card className="space-y-4 p-4">
            <div className="flex flex-wrap items-center gap-3">
              <Switch
                id="sms-on"
                checked={form.enabled}
                onCheckedChange={(enabled) => setForm((current) => ({ ...current, enabled }))}
              />
              <label htmlFor="sms-on" className="font-semibold">
                {automatic ? t('sms.sendThis') : t('sms.sendThisManual')}
              </label>
              {!smsOn ? (
                <span className="ml-auto">
                  <StatusBadge tone="warning">{t('sms.smsOffBadge')}</StatusBadge>
                </span>
              ) : null}
            </div>
            <div className="space-y-1.5">
              <label htmlFor="sms-body" className="block text-control">
                {t('sms.body')}
              </label>
              <Textarea
                id="sms-body"
                ref={area}
                rows={5}
                maxLength={480}
                value={form.body}
                onChange={(change) =>
                  setForm((current) => ({ ...current, body: change.target.value }))
                }
              />
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <button
                  type="button"
                  onClick={() => setForm((current) => ({ ...current, body: defaultBody }))}
                  className="rounded-sm text-link hover:underline"
                >
                  {t('sms.useDefault')}
                </button>
                <span className="tabular-nums">
                  {t('sms.charsInText', { count: form.body.length })}
                </span>
              </div>
              {unknown.length > 0 ? (
                <p className="text-xs text-danger">
                  {t('sms.unknown', { list: unknown.map((key) => `{${key}}`).join(' ') })}
                </p>
              ) : null}
            </div>
            <div>
              <p className="mb-1.5 text-control font-medium">{t('sms.insert')}</p>
              <div className="flex flex-wrap gap-1.5">
                {variables.map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => insert(key)}
                    className="rounded-md border border-border bg-surface px-2 py-1 text-xs transition-colors duration-150 ease-standard hover:bg-surface-hover"
                  >
                    {t(`sms.variables.${key}`)}{' '}
                    <span lang="en" className="text-muted-foreground">{`{${key}}`}</span>
                  </button>
                ))}
              </div>
              <p className="mt-2 text-xs text-muted-foreground">{t('sms.emptyVarsHint')}</p>
            </div>
          </Card>

          <Card className="space-y-3 p-4">
            <h2 className="text-sm font-semibold">{t('sms.tryIt')}</h2>
            <div className="flex flex-wrap items-end gap-2">
              <label className="block space-y-1">
                <span className="block text-control">{t('sms.testTo')}</span>
                <Input
                  inputMode="tel"
                  lang="en"
                  placeholder="01XXXXXXXXX"
                  value={testTo}
                  onChange={(change) => setTestTo(change.target.value)}
                  className="w-44"
                />
              </label>
              <Button
                onClick={() => void sendTest()}
                disabled={testing || !testTo.trim() || !form.body.trim()}
                className="min-w-24"
              >
                {testing ? t('sms.sending') : testMode ? t('sms.checkTest') : t('sms.sendTest')}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              {t('sms.testHint')} {testMode ? t('sms.testHintCheck') : ''}
            </p>
            {testResult ? (
              <p role="status" className={testResult.ok ? 'text-success' : 'text-danger'}>
                {testResult.text}
              </p>
            ) : null}
          </Card>
        </div>
        <PhonePreview title={t('sms.preview')} label="SMS" text={sample} />
      </div>
    </>
  );
}
