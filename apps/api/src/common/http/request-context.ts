import { AsyncLocalStorage } from 'node:async_hooks';

/** Facts about the request being handled, for audit entries and logs. */
export interface RequestContext {
  requestId: string;
  ip: string | undefined;
  userAgent: string | undefined;
}

const storage = new AsyncLocalStorage<RequestContext>();

export function runWithRequestContext<T>(context: RequestContext, fn: () => T): T {
  return storage.run(context, fn);
}

/** `undefined` outside a request, e.g. in a background job or the seed. */
export function currentRequestContext(): RequestContext | undefined {
  return storage.getStore();
}
