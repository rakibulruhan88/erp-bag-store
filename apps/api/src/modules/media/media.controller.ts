import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBody,
  ApiConsumes,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import {
  mediaFileSchema,
  mediaListQuerySchema,
  mediaPageSchema,
  PERMISSIONS,
  type AuthUser,
  type MediaFile,
  type MediaListQuery,
  type MediaPage,
} from '@bag-erp/shared';
import type { Response } from 'express';
import { idParam } from '../../common/http/id-param.js';
import { responseSchema } from '../../common/openapi/zod-schema.js';
import { RequireGlobalPermissions, RequirePermissions } from '../auth/access.decorators.js';
import { MediaService, type IncomingFile } from './media.service.js';

@ApiTags('media')
@Controller('media')
export class MediaController {
  constructor(private readonly media: MediaService) {}

  @RequireGlobalPermissions(PERMISSIONS.CATALOG_MANAGE)
  @Get()
  @ApiOperation({ operationId: 'listMedia', summary: 'Uploaded files, newest first' })
  @ApiOkResponse({ schema: responseSchema(mediaPageSchema) })
  list(@Query({ schema: mediaListQuerySchema }) query: MediaListQuery): Promise<MediaPage> {
    return this.media.list(query);
  }

  // The access guard runs before the interceptor, so a request that is not
  // allowed is refused before any of its file is read.
  @RequireGlobalPermissions(PERMISSIONS.CATALOG_MANAGE)
  @Post()
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('file'))
  @ApiOperation({ operationId: 'uploadMedia', summary: 'Upload one picture or video' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @ApiOkResponse({ schema: responseSchema(mediaFileSchema) })
  upload(@CurrentUser() actor: AuthUser, @UploadedFile() file?: IncomingFile): Promise<MediaFile> {
    return this.media.upload(actor, file);
  }

  @RequirePermissions(PERMISSIONS.CATALOG_VIEW)
  @Get(':id/file')
  @ApiOperation({ operationId: 'getMediaFile', summary: 'The picture or video itself' })
  @ApiProduces('image/*', 'video/*')
  @ApiOkResponse({ description: 'The file. Supports range requests.' })
  file(@Param('id', { schema: idParam }) id: string, @Res() response: Response): Promise<void> {
    return this.send(response, id, 'file');
  }

  @RequirePermissions(PERMISSIONS.CATALOG_VIEW)
  @Get(':id/thumbnail')
  @ApiOperation({ operationId: 'getMediaThumbnail', summary: 'Small preview of a picture' })
  @ApiProduces('image/webp')
  @ApiOkResponse({ description: 'A WebP picture at most 480 pixels on its longer side.' })
  thumbnail(
    @Param('id', { schema: idParam }) id: string,
    @Res() response: Response,
  ): Promise<void> {
    return this.send(response, id, 'thumbnail');
  }

  @RequireGlobalPermissions(PERMISSIONS.CATALOG_MANAGE)
  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ operationId: 'deleteMedia', summary: 'Delete a file no product shows' })
  @ApiNoContentResponse()
  remove(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
  ): Promise<void> {
    return this.media.remove(actor, id);
  }

  private async send(response: Response, id: string, which: 'file' | 'thumbnail'): Promise<void> {
    const { path, mimeType } = await this.media.locate(id, which);
    response.sendFile(
      path,
      {
        // The file behind an id never changes, so a browser may keep it; but
        // it is private to signed-in staff, so shared caches may not.
        cacheControl: false,
        dotfiles: 'deny',
        headers: {
          'Content-Type': mimeType,
          'Cache-Control': 'private, max-age=31536000, immutable',
          'Content-Disposition': 'inline',
          // Belt and braces: even if a file were opened as a page, nothing in it could run.
          'X-Content-Type-Options': 'nosniff',
          'Content-Security-Policy': "default-src 'none'; sandbox",
        },
      },
      (error) => {
        if (error && !response.headersSent) {
          response.status(404).end();
        }
      },
    );
  }
}
