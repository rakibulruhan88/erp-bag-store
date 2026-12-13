import {
  compareMoney,
  isZeroMoney,
  moneySchema,
  type AttributeValue,
  type Brand,
  type Category,
  cleanAmount,
} from '@bag-erp/shared';
import type { ErrorKey } from '@/lib/api-error';

/** The lists a product form chooses from. */
export interface CatalogOptions {
  categories: Category[];
  brands: Brand[];
  attributes: AttributeValue[];
}

/**
 * Category choices as a tree: each top-level category, then its
 * sub-categories. `keep` is the current choice, shown even if switched off.
 */
export function CategoryOptions({ categories, keep }: { categories: Category[]; keep?: string }) {
  const usable = categories.filter((category) => category.isActive || category.id === keep);
  const topLevel = usable.filter((category) => !category.parentId);

  return (
    <>
      {topLevel.map((parent) => (
        <optgroup key={parent.id} label={parent.name}>
          <option value={parent.id}>{parent.name}</option>
          {usable
            .filter((category) => category.parentId === parent.id)
            .map((child) => (
              <option key={child.id} value={child.id}>
                {parent.name} › {child.name}
              </option>
            ))}
        </optgroup>
      ))}
    </>
  );
}

export function NamedOptions({
  items,
  keep,
}: {
  items: Array<{ id: string; name: string; isActive: boolean }>;
  keep?: string | null;
}) {
  return (
    <>
      {items
        .filter((item) => item.isActive || item.id === keep)
        .map((item) => (
          <option key={item.id} value={item.id}>
            {item.name}
          </option>
        ))}
    </>
  );
}

/**
 * The same price rules the API enforces, checked in the browser first so the
 * answer is immediate. `wholesale` is `''` when there is no wholesale price.
 */
export function priceProblem(retail: string, wholesale: string): ErrorKey | null {
  const retailOk = moneySchema.safeParse(cleanAmount(retail));
  if (!retailOk.success || isZeroMoney(retailOk.data)) {
    return 'INVALID_AMOUNT';
  }
  if (wholesale.trim() === '') {
    return null;
  }
  const wholesaleOk = moneySchema.safeParse(cleanAmount(wholesale));
  if (!wholesaleOk.success) {
    return 'INVALID_AMOUNT';
  }
  return compareMoney(wholesaleOk.data, retailOk.data) > 0 ? 'WHOLESALE_ABOVE_RETAIL' : null;
}
