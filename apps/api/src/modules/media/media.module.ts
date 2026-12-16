import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MulterModule } from '@nestjs/platform-express';
import { MAX_VIDEO_BYTES } from '@bag-erp/shared';
import type { Env } from '../../config/env.js';
import { SettingsModule } from '../settings/settings.module.js';
import { BrandingController } from './branding.controller.js';
import { incomingFolder, MediaStorage } from './media-storage.js';
import { MediaController } from './media.controller.js';
import { MediaService } from './media.service.js';

@Module({
  imports: [
    SettingsModule,
    MulterModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        // Straight to disk: a video must never be held in memory.
        dest: incomingFolder(config.get('MEDIA_DIR', { infer: true })),
        // One file and nothing else per request. Pictures get their own,
        // smaller limit once the file's real type is known.
        limits: { fileSize: MAX_VIDEO_BYTES, files: 1, fields: 0, parts: 1 },
        // File names arrive as UTF-8 (Bangla names included), not Latin-1.
        defParamCharset: 'utf8',
      }),
    }),
  ],
  controllers: [MediaController, BrandingController],
  providers: [MediaStorage, MediaService],
})
export class MediaModule {}
