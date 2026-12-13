import { scanCodeOf, variantLabel, type Variant } from '@bag-erp/shared';

/** One line of the label list: a variant and how many labels to print for it. */
export interface LabelItem {
  variantId: string;
  name: string;
  kind: string;
  code: string;
  retailPrice: string;
  copies: number;
}

/** A variant as a label line, one copy. Used on the server and in the browser. */
export const itemOf = (
  variant: Pick<Variant, 'id' | 'sku' | 'barcode' | 'color' | 'size' | 'material' | 'retailPrice'>,
  productName: string,
): LabelItem => ({
  variantId: variant.id,
  name: productName,
  kind: variantLabel(variant),
  code: scanCodeOf(variant),
  retailPrice: variant.retailPrice,
  copies: 1,
});
