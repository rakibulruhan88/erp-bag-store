import { Prisma } from '../../generated/prisma/client.js';

const Decimal = Prisma.Decimal;
type Decimal = Prisma.Decimal;

/**
 * What each unit really cost once a bill's discount is taken off and its
 * transport added: both are shared across the lines by value (by quantity
 * when everything was free), so dearer items carry more of them. Four decimal
 * places, like the average cost they feed.
 */
export function landedUnitCosts(
  lines: ReadonlyArray<{ quantity: number; unitPrice: Decimal }>,
  discount: Decimal,
  transport: Decimal,
): Decimal[] {
  const values = lines.map((line) => line.unitPrice.mul(line.quantity));
  const subtotal = values.reduce((sum, value) => sum.add(value), new Decimal(0));
  const units = lines.reduce((sum, line) => sum + line.quantity, 0);
  const extra = transport.sub(discount);

  return lines.map((line, index) => {
    const value = values[index] ?? new Decimal(0);
    const share = subtotal.isZero()
      ? extra.mul(line.quantity).div(units)
      : extra.mul(value).div(subtotal);
    return value.add(share).div(line.quantity).toDecimalPlaces(4, Decimal.ROUND_HALF_UP);
  });
}
