import { randomBytes } from 'node:crypto';
import { access, mkdir, rename, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env.js';

export type MediaFolder = 'files' | 'thumbnails';

/** The only shape a stored file's name can have: 32 hex characters and a short extension. */
const STORAGE_KEY = /^[a-f0-9]{32}\.[a-z0-9]{2,5}$/;

/** Where uploads land before they have been checked. */
export function incomingFolder(mediaDir: string): string {
  return join(resolve(mediaDir), 'incoming');
}

/**
 * The folder of uploaded files. It is the one place that turns a storage key
 * into a path, and it refuses anything that is not a key it could have made,
 * so no request can reach outside the folder.
 */
@Injectable()
export class MediaStorage implements OnModuleInit {
  private readonly root: string;
  readonly incoming: string;

  constructor(config: ConfigService<Env, true>) {
    const mediaDir = config.get('MEDIA_DIR', { infer: true });
    this.root = resolve(mediaDir);
    this.incoming = incomingFolder(mediaDir);
  }

  async onModuleInit(): Promise<void> {
    await Promise.all(
      [this.incoming, join(this.root, 'files'), join(this.root, 'thumbnails')].map((folder) =>
        mkdir(folder, { recursive: true }),
      ),
    );
  }

  newKey(extension: string): string {
    return `${randomBytes(16).toString('hex')}.${extension}`;
  }

  pathOf(folder: MediaFolder, key: string): string {
    if (!STORAGE_KEY.test(key)) {
      throw new Error('Not a storage key');
    }
    return join(this.root, folder, key);
  }

  /** Moves a checked upload to its permanent place. */
  async keep(temporaryPath: string, folder: MediaFolder, key: string): Promise<void> {
    await rename(temporaryPath, this.pathOf(folder, key));
  }

  async exists(folder: MediaFolder, key: string): Promise<boolean> {
    try {
      await access(this.pathOf(folder, key));
      return true;
    } catch {
      return false;
    }
  }

  /** Deletes files by path. One that is already gone is not an error. */
  async discard(...paths: string[]): Promise<void> {
    await Promise.all(paths.map((path) => rm(path, { force: true })));
  }
}
