import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type AuthUser,
  type ChangePricesInput,
  changePricesSchema,
  type ChangeProductPricesInput,
  changeProductPricesSchema,
  type CreateProductInput,
  createProductSchema,
  hasGlobalPermission,
  type NewVariantInput,
  newVariantSchema,
  PERMISSIONS,
  type PriceChange,
  priceHistorySchema,
  type Product,
  type ProductListQuery,
  productListQuerySchema,
  type ProductPage,
  productPageSchema,
  productSchema,
  type SaveProductInput,
  saveProductSchema,
  type SetMinPriceInput,
  setMinPriceSchema,
  type SetPriceTiersInput,
  setPriceTiersSchema,
  type SetProductMediaInput,
  setProductMediaSchema,
  type UpdateProductInput,
  updateProductSchema,
  type UpdateVariantInput,
  updateVariantSchema,
  type Variant,
  variantSchema,
  type VariantSearchHit,
  type VariantSearchQuery,
  variantSearchQuerySchema,
  variantSearchResultSchema,
} from '@bag-erp/shared';
import { rejection } from '../../common/errors/reject.js';
import { idParam } from '../../common/http/id-param.js';
import { responseSchema } from '../../common/openapi/zod-schema.js';
import {
  RequireGlobalPermissions,
  RequirePermissions,
  SecondStepIfSetUp,
} from '../auth/access.decorators.js';
import { ProductsService } from './products.service.js';

const productResponse = { schema: responseSchema(productSchema) };
const variantResponse = { schema: responseSchema(variantSchema) };

/**
 * The catalogue belongs to the whole business: anyone who works anywhere may
 * look, but changing it takes a role that applies everywhere.
 */
@ApiTags('catalog')
@Controller('catalog')
export class ProductsController {
  constructor(private readonly products: ProductsService) {}

  @RequirePermissions(PERMISSIONS.CATALOG_VIEW)
  @Get('products')
  @ApiOperation({ operationId: 'listProducts', summary: 'Products, a page at a time' })
  @ApiOkResponse({ schema: responseSchema(productPageSchema) })
  list(
    @CurrentUser() actor: AuthUser,
    @Query({ schema: productListQuerySchema }) query: ProductListQuery,
  ): Promise<ProductPage> {
    // Even which products lack a cost says something about costs.
    if (query.cost && !hasGlobalPermission(actor, PERMISSIONS.COST_VIEW)) {
      throw rejection(HttpStatus.FORBIDDEN, 'PERMISSION_DENIED', 'Costs are not shown to you');
    }
    return this.products.list(query);
  }

  @RequireGlobalPermissions(PERMISSIONS.CATALOG_MANAGE)
  @Post('products')
  @HttpCode(200)
  @ApiOperation({ operationId: 'createProduct', summary: 'Create a product with its variants' })
  @ApiOkResponse(productResponse)
  create(
    @CurrentUser() actor: AuthUser,
    @Body({ schema: createProductSchema }) body: CreateProductInput,
  ): Promise<Product> {
    return this.products.create(actor, body);
  }

  @RequirePermissions(PERMISSIONS.CATALOG_VIEW)
  @Get('products/:id')
  @ApiOperation({ operationId: 'getProduct', summary: 'One product with every variant' })
  @ApiOkResponse(productResponse)
  get(@Param('id', { schema: idParam }) id: string): Promise<Product> {
    return this.products.get(id);
  }

  @RequireGlobalPermissions(PERMISSIONS.CATALOG_MANAGE)
  @Put('products/:id')
  @ApiOperation({ operationId: 'updateProduct', summary: 'Change how a product is described' })
  @ApiOkResponse(productResponse)
  update(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: updateProductSchema }) body: UpdateProductInput,
  ): Promise<Product> {
    return this.products.update(actor, id, body);
  }

  @RequireGlobalPermissions(PERMISSIONS.CATALOG_MANAGE)
  @Put('products/:id/page')
  @ApiOperation({
    operationId: 'saveProduct',
    summary:
      'Save a product as its edit page shows it: details, media and variants, all or nothing',
  })
  @ApiOkResponse(productResponse)
  save(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: saveProductSchema }) body: SaveProductInput,
  ): Promise<Product> {
    return this.products.save(actor, id, body);
  }

  @SecondStepIfSetUp()
  @RequireGlobalPermissions(PERMISSIONS.PRICE_UPDATE)
  @Put('products/:id/prices')
  @ApiOperation({
    operationId: 'changeProductPrices',
    summary: 'Set the selling prices of several variants of a product together',
  })
  @ApiOkResponse(productResponse)
  changeProductPrices(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: changeProductPricesSchema }) body: ChangeProductPricesInput,
  ): Promise<Product> {
    return this.products.changeProductPrices(actor, id, body);
  }

  @RequireGlobalPermissions(PERMISSIONS.CATALOG_MANAGE)
  @Put('products/:id/media')
  @ApiOperation({
    operationId: 'setProductMedia',
    summary: "Set a product's pictures and videos, in display order",
  })
  @ApiOkResponse(productResponse)
  setMedia(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: setProductMediaSchema }) body: SetProductMediaInput,
  ): Promise<Product> {
    return this.products.setMedia(actor, id, body);
  }

  @RequireGlobalPermissions(PERMISSIONS.CATALOG_MANAGE)
  @Post('products/:id/variants')
  @HttpCode(200)
  @ApiOperation({ operationId: 'addVariant', summary: 'Add a variant to a product' })
  @ApiOkResponse(productResponse)
  addVariant(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: newVariantSchema }) body: NewVariantInput,
  ): Promise<Product> {
    return this.products.addVariant(actor, id, body);
  }

  @RequirePermissions(PERMISSIONS.CATALOG_VIEW)
  @Get('variants/search')
  @ApiOperation({ operationId: 'searchVariants', summary: 'Find sellable items by scan or text' })
  @ApiOkResponse({ schema: responseSchema(variantSearchResultSchema) })
  async search(
    @Query({ schema: variantSearchQuerySchema }) query: VariantSearchQuery,
  ): Promise<{ variants: VariantSearchHit[] }> {
    return { variants: await this.products.searchVariants(query) };
  }

  @RequireGlobalPermissions(PERMISSIONS.CATALOG_MANAGE)
  @Put('variants/:id')
  @ApiOperation({ operationId: 'updateVariant', summary: "Change a variant's options or barcode" })
  @ApiOkResponse(variantResponse)
  updateVariant(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: updateVariantSchema }) body: UpdateVariantInput,
  ): Promise<Variant> {
    return this.products.updateVariant(actor, id, body);
  }

  // A price is money: changing one takes its own permission and a session
  // that passed two-step sign-in.
  @SecondStepIfSetUp()
  @RequireGlobalPermissions(PERMISSIONS.PRICE_UPDATE)
  @Put('variants/:id/prices')
  @ApiOperation({ operationId: 'changePrices', summary: 'Set the selling prices of a variant' })
  @ApiOkResponse(variantResponse)
  changePrices(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: changePricesSchema }) body: ChangePricesInput,
  ): Promise<Variant> {
    return this.products.changePrices(actor, id, body);
  }

  /** The lowest a cashier may sell at without a manager's approval. */
  @SecondStepIfSetUp()
  @RequireGlobalPermissions(PERMISSIONS.PRICE_UPDATE)
  @Put('variants/:id/min-price')
  @ApiOperation({ operationId: 'setMinPrice', summary: "Set a variant's lowest selling price" })
  @ApiOkResponse(variantResponse)
  setMinPrice(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: setMinPriceSchema }) body: SetMinPriceInput,
  ): Promise<Variant> {
    return this.products.setMinPrice(actor, id, body);
  }

  /** Wholesale quantity steps: from so many pieces, this price each. */
  @SecondStepIfSetUp()
  @RequireGlobalPermissions(PERMISSIONS.PRICE_UPDATE)
  @Put('products/:id/tiers')
  @ApiOperation({
    operationId: 'setPriceTiers',
    summary: "Replace the wholesale quantity prices of a product's variants",
  })
  @ApiOkResponse(productResponse)
  setTiers(
    @CurrentUser() actor: AuthUser,
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: setPriceTiersSchema }) body: SetPriceTiersInput,
  ): Promise<Product> {
    return this.products.setTiers(actor, id, body);
  }

  @RequirePermissions(PERMISSIONS.CATALOG_VIEW)
  @Get('variants/:id/price-history')
  @ApiOperation({ operationId: 'getPriceHistory', summary: 'Every price a variant has had' })
  @ApiOkResponse({ schema: responseSchema(priceHistorySchema) })
  async priceHistory(
    @Param('id', { schema: idParam }) id: string,
  ): Promise<{ changes: PriceChange[] }> {
    return { changes: await this.products.priceHistory(id) };
  }
}
