import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnApplicationShutdown,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PgBoss, type SendOptions } from 'pg-boss';
import type { Env } from '../../config/env.js';
import { ReconciliationRunsService } from '../inventory/reconciliation-runs.service.js';

/** Every night at half past two, when no shop is open. */
export const STOCK_CHECK_QUEUE = 'stock-reconciliation';
const STOCK_CHECK_CRON = '30 2 * * *';

/**
 * Background work, on a queue kept in PostgreSQL (pg-boss, in its own
 * `pgboss` schema), so there is no other service to run. A scheduled job is
 * handed to one worker even when several API processes run.
 */
@Injectable()
export class JobsService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(JobsService.name);
  private boss: PgBoss | null = null;
  private readonly handlers = new Map<string, (data: unknown) => Promise<void>>();

  constructor(
    private readonly config: ConfigService<Env, true>,
    private readonly stockChecks: ReconciliationRunsService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    if (!this.config.get('JOBS_ENABLED', { infer: true })) {
      return;
    }
    // Prisma's `?schema=` parameter means nothing to the queue's driver.
    const url = new URL(this.config.get('DATABASE_URL', { infer: true }));
    url.search = '';

    const boss = new PgBoss({
      connectionString: url.toString(),
      schema: 'pgboss',
      application_name: 'bag-erp-jobs',
      max: 4,
    });
    boss.on('error', (error: unknown) => this.logger.error(error));
    await boss.start();

    await boss.createQueue(STOCK_CHECK_QUEUE);
    await boss.schedule(STOCK_CHECK_QUEUE, STOCK_CHECK_CRON, null, {
      tz: this.config.get('JOBS_TIMEZONE', { infer: true }),
      // If the server was down at half past two, check once when it is back.
      missed: 'once',
    });
    await boss.work(STOCK_CHECK_QUEUE, async () => {
      await this.stockChecks.record('NIGHTLY');
    });
    for (const [queue, handler] of this.handlers) {
      await boss.createQueue(queue);
      await boss.work(queue, { batchSize: 1 }, async (jobs) => {
        for (const job of jobs) {
          await handler(job.data);
        }
      });
    }
    this.boss = boss;
    this.logger.log('Background jobs started');
  }

  /**
   * Gives a queue its worker. Call it while modules start (`onModuleInit`):
   * the queues are made and worked once the application has started.
   */
  register(queue: string, handler: (data: unknown) => Promise<void>): void {
    this.handlers.set(queue, handler);
  }

  /** Whether jobs run in this process; when not, callers do the work themselves. */
  get running(): boolean {
    return this.boss !== null;
  }

  /** Puts a job on a registered queue. `null` when jobs are off. */
  async send(queue: string, data: object, options: SendOptions = {}): Promise<string | null> {
    return this.boss ? this.boss.send(queue, data, options) : null;
  }

  /** Asks for a stock check now, as the night would. `null` when jobs are off. */
  async queueStockCheck(): Promise<string | null> {
    return this.boss ? this.boss.send(STOCK_CHECK_QUEUE, {}) : null;
  }

  async onApplicationShutdown(): Promise<void> {
    await this.boss?.stop({ graceful: true, timeout: 10_000 });
    this.boss = null;
  }
}
