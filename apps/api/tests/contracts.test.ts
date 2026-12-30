import { readFileSync } from 'node:fs';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { basketSchema } from '../src/validators/orders.schema';

const schema = readFileSync('prisma/schema.prisma', 'utf8');
function frontendValues(file: string, name: string) {
  const source = ts.createSourceFile(
    file,
    readFileSync(`../web/src/types/${file}`, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
  );
  const node = source.statements.find(
    (item): item is ts.TypeAliasDeclaration =>
      ts.isTypeAliasDeclaration(item) && item.name.text === name,
  );
  if (!node || !ts.isUnionTypeNode(node.type)) throw new Error(`Missing union ${name}`);
  return node.type.types
    .map((item) => {
      if (!ts.isLiteralTypeNode(item) || !ts.isStringLiteral(item.literal))
        throw new Error(`Nonliteral ${name}`);
      return item.literal.text;
    })
    .sort();
}
describe('independent application contracts', () => {
  for (const [name, file] of [
    ['OrderStatus', 'orders.types.ts'],
    ['PaymentStatus', 'orders.types.ts'],
    ['ShippingMethod', 'orders.types.ts'],
    ['StockMode', 'catalog.types.ts'],
    ['ShopPostType', 'catalog.types.ts'],
    ['ShopPostStatus', 'catalog.types.ts'],
    ['TicketStatus', 'support.types.ts'],
  ]) {
    it(`keeps ${name} aligned between Prisma and frontend`, () => {
      const body = schema.match(new RegExp(`enum ${name}\\s*\\{([^}]+)\\}`))?.[1];
      if (!body) throw new Error(`Missing Prisma enum ${name}`);
      const values = body.trim().split(/\s+/).sort();
      expect(frontendValues(file!, name!)).toEqual(values);
      if (name === 'ShippingMethod')
        for (const value of values) {
          expect(
            basketSchema.parse({
              items: [{ variantId: '00000000-0000-4000-8000-000000000001', quantity: 1 }],
              shippingMethod: value,
            }).shippingMethod,
          ).toBe(value);
        }
    });
  }
});
