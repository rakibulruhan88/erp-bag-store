'use client';

import type { BrandingView, MediaFile } from '@bag-erp/shared';
import { ImagePlus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { FormError } from '@/components/ui/form-error';
import { MediaPicker } from '@/features/media/media-picker';
import { MediaThumb } from '@/features/media/media-thumb';
import { errorKeyOf, type ErrorKey } from '@/lib/api-error';
import { browserApi } from '@/lib/browser-api';
import { cn } from '@/lib/cn';
import { useLeaveGuard } from '@/lib/use-leave-guard';

type Slot = 'logo' | 'icon';

/** The business's logo and square icon, chosen from the media library. */
export function BrandingForm({ branding }: { branding: BrandingView }) {
  const t = useTranslations();
  const router = useRouter();
  const [logo, setLogo] = useState<MediaFile | null>(branding.logo);
  const [icon, setIcon] = useState<MediaFile | null>(branding.icon);
  const [picking, setPicking] = useState<Slot | null>(null);
  const [failure, setFailure] = useState<ErrorKey | null>(null);
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const dirty = logo?.id !== branding.logo?.id || icon?.id !== branding.icon?.id;
  const current = picking === 'logo' ? logo : icon;
  const leaveGuard = useLeaveGuard(dirty && state !== 'saving');

  const choose = (slot: Slot, file: MediaFile | null) => {
    setState('idle');
    if (slot === 'logo') {
      setLogo(file);
    } else {
      setIcon(file);
    }
  };

  async function save() {
    setState('saving');
    setFailure(null);
    try {
      const { data, error } = await browserApi.PUT('/api/v1/settings/branding', {
        body: { logoId: logo?.id ?? null, iconId: icon?.id ?? null },
      });
      if (data) {
        setState('saved');
        router.refresh();
        return;
      }
      setFailure(errorKeyOf(error));
    } catch {
      setFailure('UNEXPECTED');
    }
    setState('idle');
  }

  return (
    <div className="space-y-4">
      {leaveGuard}
      {failure ? <FormError>{t(`errors.${failure}`)}</FormError> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Picture
          title={t('settings.branding.logo')}
          hint={t('settings.branding.logoHint')}
          file={logo}
          wide
          onPick={() => setPicking('logo')}
          onRemove={() => choose('logo', null)}
        />
        <Picture
          title={t('settings.branding.icon')}
          hint={t('settings.branding.iconHint')}
          file={icon}
          onPick={() => setPicking('icon')}
          onRemove={() => choose('icon', null)}
        />
      </div>
      <div className="flex items-center gap-3">
        <Button
          variant="primary"
          disabled={state === 'saving' || !dirty}
          className="min-w-24"
          onClick={() => void save()}
        >
          {state === 'saving' ? t('common.saving') : t('common.save')}
        </Button>
        {state === 'saved' && !dirty ? (
          <span role="status" className="animate-fade-in text-success">
            {t('common.saved')}
          </span>
        ) : null}
      </div>

      {picking ? (
        <MediaPicker
          open
          onOpenChange={(open) => setPicking(open ? picking : null)}
          initial={current ? [current] : []}
          max={1}
          only="IMAGE"
          onDone={(chosen) => choose(picking, chosen[0] ?? null)}
        />
      ) : null}
    </div>
  );
}

function Picture({
  title,
  hint,
  file,
  wide = false,
  onPick,
  onRemove,
}: {
  title: string;
  hint: string;
  file: MediaFile | null;
  /** A logo may be wide; the icon is shown square. */
  wide?: boolean;
  onPick: () => void;
  onRemove: () => void;
}) {
  const t = useTranslations('settings.branding');
  return (
    <div className="space-y-2">
      <div>
        <p className="font-medium">{title}</p>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
      {file ? (
        <>
          <div
            className={cn(
              'overflow-hidden rounded-lg border border-border bg-surface-muted p-2',
              wide ? 'aspect-video' : 'aspect-square max-w-32',
            )}
          >
            <MediaThumb media={file} />
          </div>
          <div className="flex gap-2">
            <Button size="sm" onClick={onPick}>
              {t('change')}
            </Button>
            <Button size="sm" variant="ghost" onClick={onRemove}>
              {t('remove')}
            </Button>
          </div>
        </>
      ) : (
        <div
          className={cn(
            'flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border-strong bg-surface-muted px-4',
            wide ? 'aspect-video' : 'aspect-square max-w-32',
          )}
        >
          <ImagePlus className="size-5 text-muted-foreground" aria-hidden />
          <Button size="sm" onClick={onPick}>
            {t('add')}
          </Button>
        </div>
      )}
    </div>
  );
}
