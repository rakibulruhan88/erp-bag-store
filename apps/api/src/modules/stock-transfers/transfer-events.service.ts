import { Injectable, type BeforeApplicationShutdown } from '@nestjs/common';
import {
  hasPermission,
  PERMISSIONS,
  type AuthUser,
  type Permission,
  type TransferEvent,
} from '@bag-erp/shared';
import { Subject, type Observable } from 'rxjs';
import { filter, map } from 'rxjs/operators';

/** Who should hear about a change: holders of a permission at a place, or named people. */
export interface Audience {
  roles: Array<{ permission: Permission; locationId: string }>;
  userIds: string[];
}

interface Published {
  event: TransferEvent;
  audience: Audience;
  /** Whoever made the change already knows. */
  actorId: string;
}

/**
 * Tells open screens that a transfer changed, so the person who must act next
 * sees it at once. The notice is a hint only: screens read the transfer again
 * from the API. Held in memory, so it reaches the browsers connected to this
 * API process; with several processes it would go through PostgreSQL
 * LISTEN/NOTIFY instead.
 */
@Injectable()
export class TransferEventsService implements BeforeApplicationShutdown {
  private readonly stream = new Subject<Published>();
  private readonly closing = new Subject<void>();

  /**
   * Emits once when the API is stopping. Open streams end on it: a browser
   * holding one open would otherwise keep the old process alive, and a
   * restart or deploy would wait for it forever.
   */
  readonly shuttingDown: Observable<void> = this.closing.asObservable();

  beforeApplicationShutdown(): void {
    this.closing.next();
    this.closing.complete();
  }

  publish(event: TransferEvent, audience: Audience, actorId: string): void {
    this.stream.next({ event, audience, actorId });
  }

  /** The notices meant for this user. */
  for(user: AuthUser): Observable<TransferEvent> {
    return this.stream.pipe(
      filter(({ audience, actorId }) => actorId !== user.id && reaches(user, audience)),
      map(({ event }) => event),
    );
  }
}

export function reaches(user: AuthUser, audience: Audience): boolean {
  return (
    audience.userIds.includes(user.id) ||
    audience.roles.some((rule) => hasPermission(user, rule.permission, rule.locationId))
  );
}

/** Whoever must act next on a transfer in this state, and those already involved. */
export function audienceOf(transfer: {
  kind: 'STANDARD' | 'INSTANT';
  status: string;
  discrepancy: string;
  fromLocationId: string;
  toLocationId: string;
  people: Array<string | null>;
}): Audience {
  const roles: Audience['roles'] = [];
  const at = (permission: Permission, locationId: string) => roles.push({ permission, locationId });
  if (transfer.status === 'REQUESTED' && transfer.kind === 'STANDARD') {
    at(PERMISSIONS.TRANSFER_APPROVE, transfer.fromLocationId);
  }
  if (
    transfer.status === 'APPROVED' ||
    (transfer.status === 'REQUESTED' && transfer.kind === 'INSTANT')
  ) {
    at(PERMISSIONS.TRANSFER_SEND, transfer.fromLocationId);
  }
  if (transfer.status === 'DISPATCHED') {
    at(PERMISSIONS.TRANSFER_RECEIVE, transfer.toLocationId);
  }
  if (transfer.discrepancy === 'OPEN') {
    at(PERMISSIONS.STOCK_APPROVE, transfer.toLocationId);
  }
  return {
    roles,
    userIds: transfer.people.filter((person): person is string => person !== null),
  };
}
