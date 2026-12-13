import { HttpStatus, Injectable } from '@nestjs/common';
import type {
  AttributeValue,
  AuthUser,
  Brand,
  Category,
  CreateAttributeInput,
  MoveProductsInput,
  SaveBrandInput,
  SaveCategoryInput,
  UpdateAttributeInput,
} from '@bag-erp/shared';
import { rejection } from '../../common/errors/reject.js';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { AuditService } from '../audit/audit.service.js';
import { MEDIA_SELECT, presentMedia } from '../media/media.presenter.js';

const CATEGORY_SELECT = {
  id: true,
  parentId: true,
  name: true,
  description: true,
  isActive: true,
  image: { select: MEDIA_SELECT },
  _count: { select: { products: true } },
} satisfies Prisma.CategorySelect;

type CategoryRow = Prisma.CategoryGetPayload<{ select: typeof CATEGORY_SELECT }>;

function presentCategory(
  { _count, image, ...row }: CategoryRow,
  inSubCategories: number,
): Category {
  return {
    ...row,
    image: image && presentMedia(image),
    productCount: _count.products + inSubCategories,
  };
}

const categoryNotFound = () =>
  rejection(HttpStatus.NOT_FOUND, 'CATEGORY_NOT_FOUND', 'No such category');

const nameTaken = () =>
  rejection(HttpStatus.CONFLICT, 'NAME_TAKEN', 'Something with this name already exists');

/** Runs a write and turns a unique-index violation into a 409 the web app can explain. */
async function uniquely<T>(write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw nameTaken();
    }
    throw error;
  }
}

/**
 * The lists a product is described with: categories, brands, and the
 * colours, sizes and materials of its variants. Nothing here is deleted:
 * an entry no longer wanted is switched off, so old products keep their
 * description and old reports stay readable.
 */
@Injectable()
export class MasterDataService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // Categories

  async listCategories(): Promise<Category[]> {
    const rows = await this.prisma.category.findMany({
      select: CATEGORY_SELECT,
      orderBy: [{ name: 'asc' }],
    });
    // A top-level category also holds what is in its sub-categories.
    const inChildren = new Map<string, number>();
    for (const row of rows) {
      if (row.parentId) {
        inChildren.set(row.parentId, (inChildren.get(row.parentId) ?? 0) + row._count.products);
      }
    }
    return rows.map((row) => presentCategory(row, inChildren.get(row.id) ?? 0));
  }

  async getCategory(id: string): Promise<Category> {
    const row = await this.prisma.category.findUnique({ where: { id }, select: CATEGORY_SELECT });
    if (!row) {
      throw categoryNotFound();
    }
    const inChildren = await this.prisma.product.count({ where: { category: { parentId: id } } });
    return presentCategory(row, inChildren);
  }

  async createCategory(actor: AuthUser, input: SaveCategoryInput): Promise<Category> {
    await this.assertParentIsTopLevel(input.parentId);
    await this.assertPicture(input.imageId);
    const id = await uniquely(() =>
      this.prisma.$transaction(async (tx) => {
        const created = await tx.category.create({ data: input, select: { id: true } });
        await this.audit.record(
          {
            action: 'category.create',
            actorUserId: actor.id,
            entityType: 'category',
            entityId: created.id,
            after: input,
          },
          tx,
        );
        return created.id;
      }),
    );
    return this.getCategory(id);
  }

  async updateCategory(actor: AuthUser, id: string, input: SaveCategoryInput): Promise<Category> {
    const before = await this.prisma.category.findUnique({
      where: { id },
      select: {
        name: true,
        parentId: true,
        isActive: true,
        description: true,
        imageId: true,
        _count: { select: { children: true } },
      },
    });
    if (!before) {
      throw categoryNotFound();
    }
    if (input.parentId === id) {
      throw rejection(
        HttpStatus.BAD_REQUEST,
        'CATEGORY_TOO_DEEP',
        'A category cannot contain itself',
      );
    }
    // Moving a category that has sub-categories under another would make three levels.
    if (input.parentId && before._count.children > 0) {
      throw rejection(
        HttpStatus.BAD_REQUEST,
        'CATEGORY_TOO_DEEP',
        'A category with sub-categories cannot become a sub-category',
      );
    }
    await this.assertParentIsTopLevel(input.parentId);
    await this.assertPicture(input.imageId);

    const { _count, ...was } = before;
    await uniquely(() =>
      this.prisma.$transaction(async (tx) => {
        await tx.category.update({ where: { id }, data: input });
        await this.audit.record(
          {
            action: 'category.update',
            actorUserId: actor.id,
            entityType: 'category',
            entityId: id,
            before: was,
            after: input,
          },
          tx,
        );
      }),
    );
    return this.getCategory(id);
  }

  /**
   * Puts products in a category. A product is in exactly one, so each leaves
   * the one it was in; there is no taking a product out without a new home.
   */
  async moveProducts(actor: AuthUser, id: string, input: MoveProductsInput): Promise<Category> {
    const category = await this.prisma.category.findUnique({
      where: { id },
      select: { isActive: true },
    });
    if (!category) {
      throw categoryNotFound();
    }
    if (!category.isActive) {
      throw rejection(HttpStatus.BAD_REQUEST, 'CATEGORY_NOT_FOUND', 'The category is switched off');
    }

    await this.prisma.$transaction(async (tx) => {
      const before = await tx.product.findMany({
        where: { id: { in: input.productIds } },
        select: { id: true, categoryId: true },
      });
      if (before.length !== input.productIds.length) {
        throw rejection(
          HttpStatus.BAD_REQUEST,
          'PRODUCT_NOT_FOUND',
          'A chosen product does not exist',
        );
      }
      const moving = before.filter((product) => product.categoryId !== id);
      if (moving.length === 0) {
        return;
      }
      await tx.product.updateMany({
        where: { id: { in: moving.map((product) => product.id) } },
        data: { categoryId: id },
      });
      await this.audit.record(
        {
          action: 'category.products',
          actorUserId: actor.id,
          entityType: 'category',
          entityId: id,
          before: {
            from: Object.fromEntries(moving.map((product) => [product.id, product.categoryId])),
          },
          after: { productIds: moving.map((product) => product.id) },
        },
        tx,
      );
    });
    return this.getCategory(id);
  }

  /** A category's picture must be a picture in the media library. */
  private async assertPicture(imageId: string | null): Promise<void> {
    if (!imageId) {
      return;
    }
    const picture = await this.prisma.mediaFile.findFirst({
      where: { id: imageId, kind: 'IMAGE' },
      select: { id: true },
    });
    if (!picture) {
      throw rejection(
        HttpStatus.BAD_REQUEST,
        'MEDIA_NOT_FOUND',
        'The chosen picture does not exist',
      );
    }
  }

  /** Sub-categories go one level deep: a parent must itself have no parent. */
  private async assertParentIsTopLevel(parentId: string | null): Promise<void> {
    if (!parentId) {
      return;
    }
    const parent = await this.prisma.category.findUnique({
      where: { id: parentId },
      select: { parentId: true },
    });
    if (!parent) {
      throw rejection(HttpStatus.BAD_REQUEST, 'CATEGORY_NOT_FOUND', 'No such parent category');
    }
    if (parent.parentId) {
      throw rejection(
        HttpStatus.BAD_REQUEST,
        'CATEGORY_TOO_DEEP',
        'Sub-categories can only go one level deep',
      );
    }
  }

  // Brands

  async listBrands(): Promise<Brand[]> {
    const rows = await this.prisma.brand.findMany({
      select: { id: true, name: true, isActive: true, _count: { select: { products: true } } },
      orderBy: { name: 'asc' },
    });
    return rows.map(({ _count, ...brand }) => ({ ...brand, productCount: _count.products }));
  }

  async createBrand(actor: AuthUser, input: SaveBrandInput): Promise<Brand> {
    const row = await uniquely(() =>
      this.prisma.$transaction(async (tx) => {
        const created = await tx.brand.create({ data: input });
        await this.audit.record(
          {
            action: 'brand.create',
            actorUserId: actor.id,
            entityType: 'brand',
            entityId: created.id,
            after: input,
          },
          tx,
        );
        return created;
      }),
    );
    return { id: row.id, name: row.name, isActive: row.isActive, productCount: 0 };
  }

  async updateBrand(actor: AuthUser, id: string, input: SaveBrandInput): Promise<Brand> {
    const before = await this.prisma.brand.findUnique({
      where: { id },
      select: { name: true, isActive: true, _count: { select: { products: true } } },
    });
    if (!before) {
      throw rejection(HttpStatus.NOT_FOUND, 'BRAND_NOT_FOUND', 'No such brand');
    }
    const row = await uniquely(() =>
      this.prisma.$transaction(async (tx) => {
        const updated = await tx.brand.update({ where: { id }, data: input });
        await this.audit.record(
          {
            action: 'brand.update',
            actorUserId: actor.id,
            entityType: 'brand',
            entityId: id,
            before: { name: before.name, isActive: before.isActive },
            after: input,
          },
          tx,
        );
        return updated;
      }),
    );
    return {
      id: row.id,
      name: row.name,
      isActive: row.isActive,
      productCount: before._count.products,
    };
  }

  // Colours, sizes, materials

  listAttributes(): Promise<AttributeValue[]> {
    return this.prisma.attributeValue.findMany({
      select: { id: true, kind: true, name: true, isActive: true },
      orderBy: [{ kind: 'asc' }, { name: 'asc' }],
    });
  }

  async createAttribute(actor: AuthUser, input: CreateAttributeInput): Promise<AttributeValue> {
    const row = await uniquely(() =>
      this.prisma.$transaction(async (tx) => {
        const created = await tx.attributeValue.create({ data: input });
        await this.audit.record(
          {
            action: 'attribute.create',
            actorUserId: actor.id,
            entityType: 'attribute',
            entityId: created.id,
            after: input,
          },
          tx,
        );
        return created;
      }),
    );
    return { id: row.id, kind: row.kind, name: row.name, isActive: row.isActive };
  }

  async updateAttribute(
    actor: AuthUser,
    id: string,
    input: UpdateAttributeInput,
  ): Promise<AttributeValue> {
    const before = await this.prisma.attributeValue.findUnique({ where: { id } });
    if (!before) {
      throw rejection(HttpStatus.NOT_FOUND, 'ATTRIBUTE_NOT_FOUND', 'No such option');
    }
    const row = await uniquely(() =>
      this.prisma.$transaction(async (tx) => {
        const updated = await tx.attributeValue.update({ where: { id }, data: input });
        await this.audit.record(
          {
            action: 'attribute.update',
            actorUserId: actor.id,
            entityType: 'attribute',
            entityId: id,
            before: { name: before.name, isActive: before.isActive },
            after: input,
          },
          tx,
        );
        return updated;
      }),
    );
    return { id: row.id, kind: row.kind, name: row.name, isActive: row.isActive };
  }
}
