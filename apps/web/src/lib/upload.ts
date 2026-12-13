import { mediaFileSchema, type MediaFile } from '@bag-erp/shared';
import { errorKeyOf, type ErrorKey } from './api-error';

/** An upload that did not end in a stored file. `key` names the message to show. */
export class UploadError extends Error {
  constructor(readonly key: ErrorKey) {
    super(key);
  }
}

export interface Upload {
  done: Promise<MediaFile>;
  abort: () => void;
}

/**
 * Sends a spreadsheet to the product import: `preview` checks it and saves
 * nothing; `import` creates the products. Resolves to the parsed answer, or
 * rejects with what to tell the person.
 */
export function sendImport<T>(
  file: File,
  step: 'preview' | 'import',
  parse: (body: unknown) => T,
): Promise<T> {
  return sendSheet(
    step === 'preview' ? '/api/v1/catalog/import/preview' : '/api/v1/catalog/import',
    file,
    parse,
  );
}

/** Sends a spreadsheet to any route that takes one in the `file` field. */
export async function sendSheet<T>(
  path: string,
  file: File,
  parse: (body: unknown) => T,
): Promise<T> {
  const body = new FormData();
  body.append('file', file);
  let response: Response;
  try {
    response = await fetch(path, { method: 'POST', body, credentials: 'same-origin' });
  } catch {
    throw new UploadError('UNEXPECTED');
  }
  const payload: unknown = await response.json().catch(() => null);
  if (response.ok) {
    return parse(payload);
  }
  throw new UploadError(response.status === 413 ? 'FILE_TOO_LARGE' : errorKeyOf(payload));
}

/**
 * Sends one picture or video to the media library, reporting how far it has
 * got. This module is the one place that calls the API without the generated
 * client: it sends files, and `fetch` cannot report upload progress.
 */
export function uploadMedia(file: File, onProgress: (fraction: number) => void): Upload {
  const request = new XMLHttpRequest();
  const done = new Promise<MediaFile>((resolve, reject) => {
    request.open('POST', '/api/v1/media');
    request.responseType = 'json';
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        onProgress(event.loaded / event.total);
      }
    };
    request.onload = () => {
      const stored = request.status === 200 ? mediaFileSchema.safeParse(request.response) : null;
      if (stored?.success) {
        resolve(stored.data);
      } else {
        reject(
          new UploadError(request.status === 413 ? 'FILE_TOO_LARGE' : errorKeyOf(request.response)),
        );
      }
    };
    request.onerror = () => reject(new UploadError('UNEXPECTED'));
    request.onabort = () => reject(new UploadError('UNEXPECTED'));

    const body = new FormData();
    body.append('file', file);
    request.send(body);
  });
  return { done, abort: () => request.abort() };
}
