import { Controller, Get, Res } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiProduces, ApiTags } from '@nestjs/swagger';
import { publicBrandingSchema, type PublicBranding } from '@bag-erp/shared';
import type { Response } from 'express';
import { responseSchema } from '../../common/openapi/zod-schema.js';
import { PublicRoute } from '../auth/access.decorators.js';
import { SettingsService } from '../settings/settings.service.js';
import { MediaService } from './media.service.js';

/**
 * The business's name, logo and icon, for the sign-in page and the browser
 * tab before anyone signs in. The one exception to "media only behind the
 * session": these routes serve only the two pictures chosen in the branding
 * settings, never any other file.
 */
@ApiTags('branding')
@Controller('branding')
export class BrandingController {
  constructor(
    private readonly settings: SettingsService,
    private readonly media: MediaService,
  ) {}

  @PublicRoute()
  @Get()
  @ApiOperation({ operationId: 'getPublicBranding', summary: "The business's name and pictures" })
  @ApiOkResponse({ schema: responseSchema(publicBrandingSchema) })
  branding(): Promise<PublicBranding> {
    return this.settings.publicBranding();
  }

  @PublicRoute()
  @Get('logo')
  @ApiOperation({ operationId: 'getBrandLogo', summary: "The business's logo" })
  @ApiProduces('image/*')
  @ApiOkResponse({ description: 'The picture; 404 when no logo is chosen.' })
  async logo(@Res() response: Response): Promise<void> {
    await this.send(response, (await this.settings.branding()).logoId);
  }

  @PublicRoute()
  @Get('icon')
  @ApiOperation({ operationId: 'getBrandIcon', summary: "The business's square icon" })
  @ApiProduces('image/*')
  @ApiOkResponse({ description: 'The picture; 404 when no icon is chosen.' })
  async icon(@Res() response: Response): Promise<void> {
    await this.send(response, (await this.settings.branding()).iconId);
  }

  private async send(response: Response, id: string | null): Promise<void> {
    if (!id) {
      response.status(404).end();
      return;
    }
    const { path, mimeType } = await this.media.locate(id, 'file');
    response.sendFile(
      path,
      {
        cacheControl: false,
        dotfiles: 'deny',
        headers: {
          'Content-Type': mimeType,
          // The page asks for it with the picture's id in the address, so a
          // new picture gets a new address; a day's caching is safe.
          'Cache-Control': 'public, max-age=86400',
          'Content-Disposition': 'inline',
          'X-Content-Type-Options': 'nosniff',
          'Content-Security-Policy': "default-src 'none'; sandbox",
          // The sign-in page and printed papers show it from the same site.
          'Cross-Origin-Resource-Policy': 'same-origin',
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
