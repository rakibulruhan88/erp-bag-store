import { Body, Controller, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  attributeListSchema,
  attributeValueSchema,
  brandListSchema,
  brandSchema,
  categoryListSchema,
  categorySchema,
  createAttributeSchema,
  moveProductsSchema,
  PERMISSIONS,
  saveBrandSchema,
  saveCategorySchema,
  updateAttributeSchema,
  type AttributeValue,
  type AuthUser,
  type Brand,
  type Category,
  type CreateAttributeInput,
  type MoveProductsInput,
  type SaveBrandInput,
  type SaveCategoryInput,
  type UpdateAttributeInput,
} from '@bag-erp/shared';
import { idParam } from '../../common/http/id-param.js';
import { responseSchema } from '../../common/openapi/zod-schema.js';
import { RequireGlobalPermissions, RequirePermissions } from '../auth/access.decorators.js';
import { MasterDataService } from './master-data.service.js';

@ApiTags('catalog')
@Controller('catalog')
export class MasterDataController {
  constructor(private readonly masterData: MasterDataService) {}

  @RequirePermissions(PERMISSIONS.CATALOG_VIEW)
  @Get('categories')
  @ApiOperation({ operationId: 'listCategories', summary: 'Every category and sub-category' })
  @ApiOkResponse({ schema: responseSchema(categoryListSchema) })
  async listCategories(): Promise<{ categories: Category[] }> {
    return { categories: await this.masterData.listCategories() };
  }

  @RequireGlobalPermissions(PERMISSIONS.CATALOG_MANAGE)
  @Post('categories')
  @HttpCode(200)
  @ApiOperation({ operationId: 'createCategory', summary: 'Add a category' })
  @ApiOkResponse({ schema: responseSchema(categorySchema) })
  createCategory(
    @CurrentUser() actor: AuthUser,
    @Body({ schema: saveCategorySchema }) body: SaveCategoryInput,
  ): Promise<Category> {
    return this.masterData.createCategory(actor, body);
  }

  @RequireGlobalPermissions(PERMISSIONS.CATALOG_MANAGE)
  @Put('categories/:id')
  @ApiOperation({ operationId: 'updateCategory', summary: 'Rename, move or switch off a category' })
  @ApiOkResponse({ schema: responseSchema(categorySchema) })
  updateCategory(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: saveCategorySchema }) body: SaveCategoryInput,
  ): Promise<Category> {
    return this.masterData.updateCategory(actor, id, body);
  }

  @RequirePermissions(PERMISSIONS.CATALOG_VIEW)
  @Get('categories/:id')
  @ApiOperation({ operationId: 'getCategory', summary: 'One category' })
  @ApiOkResponse({ schema: responseSchema(categorySchema) })
  getCategory(@Param('id', { schema: idParam }) id: string): Promise<Category> {
    return this.masterData.getCategory(id);
  }

  @RequireGlobalPermissions(PERMISSIONS.CATALOG_MANAGE)
  @Put('categories/:id/products')
  @ApiOperation({
    operationId: 'moveProductsToCategory',
    summary: 'Put products in a category; each leaves the one it was in',
  })
  @ApiOkResponse({ schema: responseSchema(categorySchema) })
  moveProducts(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: moveProductsSchema }) body: MoveProductsInput,
  ): Promise<Category> {
    return this.masterData.moveProducts(actor, id, body);
  }

  @RequirePermissions(PERMISSIONS.CATALOG_VIEW)
  @Get('brands')
  @ApiOperation({ operationId: 'listBrands', summary: 'Every brand' })
  @ApiOkResponse({ schema: responseSchema(brandListSchema) })
  async listBrands(): Promise<{ brands: Brand[] }> {
    return { brands: await this.masterData.listBrands() };
  }

  @RequireGlobalPermissions(PERMISSIONS.CATALOG_MANAGE)
  @Post('brands')
  @HttpCode(200)
  @ApiOperation({ operationId: 'createBrand', summary: 'Add a brand' })
  @ApiOkResponse({ schema: responseSchema(brandSchema) })
  createBrand(
    @CurrentUser() actor: AuthUser,
    @Body({ schema: saveBrandSchema }) body: SaveBrandInput,
  ): Promise<Brand> {
    return this.masterData.createBrand(actor, body);
  }

  @RequireGlobalPermissions(PERMISSIONS.CATALOG_MANAGE)
  @Put('brands/:id')
  @ApiOperation({ operationId: 'updateBrand', summary: 'Rename or switch off a brand' })
  @ApiOkResponse({ schema: responseSchema(brandSchema) })
  updateBrand(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: saveBrandSchema }) body: SaveBrandInput,
  ): Promise<Brand> {
    return this.masterData.updateBrand(actor, id, body);
  }

  @RequirePermissions(PERMISSIONS.CATALOG_VIEW)
  @Get('attributes')
  @ApiOperation({ operationId: 'listAttributes', summary: 'Every colour, size and material' })
  @ApiOkResponse({ schema: responseSchema(attributeListSchema) })
  async listAttributes(): Promise<{ attributes: AttributeValue[] }> {
    return { attributes: await this.masterData.listAttributes() };
  }

  @RequireGlobalPermissions(PERMISSIONS.CATALOG_MANAGE)
  @Post('attributes')
  @HttpCode(200)
  @ApiOperation({ operationId: 'createAttribute', summary: 'Add a colour, size or material' })
  @ApiOkResponse({ schema: responseSchema(attributeValueSchema) })
  createAttribute(
    @CurrentUser() actor: AuthUser,
    @Body({ schema: createAttributeSchema }) body: CreateAttributeInput,
  ): Promise<AttributeValue> {
    return this.masterData.createAttribute(actor, body);
  }

  @RequireGlobalPermissions(PERMISSIONS.CATALOG_MANAGE)
  @Put('attributes/:id')
  @ApiOperation({ operationId: 'updateAttribute', summary: 'Rename or switch off an option' })
  @ApiOkResponse({ schema: responseSchema(attributeValueSchema) })
  updateAttribute(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: updateAttributeSchema }) body: UpdateAttributeInput,
  ): Promise<AttributeValue> {
    return this.masterData.updateAttribute(actor, id, body);
  }
}
