import 'dotenv/config';
import { createClient } from '@sanity/client';

// Sanity client for writing (backend only).
// The token needs Editor role. useCdn: false to always reed updated stock .
export const sanityWriteClient = createClient({
  projectId: process.env.SANITY_PROJECT_ID!,
  dataset: process.env.SANITY_DATASET || 'production',
  apiVersion: '2023-05-03',
  token: process.env.SANITY_WRITE_TOKEN!,
  useCdn: false,
});

const MAX_RETRIES = 3;

type RawItem = {
  _id?: string;
  product?: string;
  quantity: number | string;
};

// _id = `product` document id
type ProductLine = { _id: string; quantity: number };

// Total quantity
type StockGroup = {
  stockId: string;
  quantity: number;
  productId: string;
  name?: string;
};

export type StockShortage = {
  _id: string;
  name?: string;
  requested: number;
  available: number;
};

export class StockError extends Error {
  details: StockShortage[];
  constructor(details: StockShortage[]) {
    super('Insufficient stock');
    this.details = details;
    Object.setPrototypeOf(this, StockError.prototype);
  }
}

export class InvalidOrderItemsError extends Error {
  constructor() {
    super('Invalid order items');
    Object.setPrototypeOf(this, InvalidOrderItemsError.prototype);
  }
}

// Validates lines and groups duplicates
function normalizeItems(items: RawItem[]): ProductLine[] {
  const map = new Map<string, number>();
  for (const item of items) {
    const id = item.product ?? item._id;
    const quantity = Number(item.quantity);
    if (!id || !Number.isInteger(quantity) || quantity <= 0) {
      throw new InvalidOrderItemsError();
    }
    map.set(id, (map.get(id) ?? 0) + quantity);
  }
  return Array.from(map.entries()).map(([_id, quantity]) => ({
    _id,
    quantity,
  }));
}

/**
 * Maps product lines (per language) to groups by `productStock` document.
 * If the ES and EN versions of the same product are in the cart, they point to
 * the same stock and their quantities are summed.
 * `unresolved` are products that don't exist or have no linked stock.
 */
async function resolveGroups(
  lines: ProductLine[],
): Promise<{ groups: StockGroup[]; unresolved: ProductLine[] }> {
  const ids = lines.map((l) => l._id);
  const products = await sanityWriteClient.fetch<
    { _id: string; name?: string; stockId?: string }[]
  >(
    `*[_type == "product" && _id in $ids]{ _id, name, "stockId": stock._ref }`,
    { ids },
  );
  const byProduct = new Map(products.map((p) => [p._id, p]));

  const grouped = new Map<string, StockGroup>();
  const unresolved: ProductLine[] = [];

  for (const line of lines) {
    const product = byProduct.get(line._id);
    if (!product?.stockId) {
      unresolved.push(line);
      continue;
    }
    const group = grouped.get(product.stockId);
    if (group) {
      group.quantity += line.quantity;
    } else {
      grouped.set(product.stockId, {
        stockId: product.stockId,
        quantity: line.quantity,
        productId: product._id,
        name: product.name,
      });
    }
  }

  return { groups: Array.from(grouped.values()), unresolved };
}

/**
 * Discounts the stock from all the products included in the order
 * If some product can't be fetched, throws StockError
 */
export async function reserveStock(items: RawItem[]): Promise<void> {
  const lines = normalizeItems(items);
  const { groups, unresolved } = await resolveGroups(lines);

  if (unresolved.length > 0) {
    throw new StockError(
      unresolved.map((l) => ({
        _id: l._id,
        requested: l.quantity,
        available: 0,
      })),
    );
  }

  const stockIds = groups.map((g) => g.stockId);

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    const stockDocs = await sanityWriteClient.fetch<
      { _id: string; stock: number; _rev: string }[]
    >(
      `*[_type == "productStock" && _id in $stockIds]{
        _id,
        "stock": coalesce(countInStock, 0),
        _rev
      }`,
      { stockIds },
    );
    const byId = new Map(stockDocs.map((d) => [d._id, d]));

    const shortages: StockShortage[] = [];
    for (const group of groups) {
      const doc = byId.get(group.stockId);
      if (!doc || doc.stock < group.quantity) {
        shortages.push({
          _id: group.productId,
          name: group.name,
          requested: group.quantity,
          available: doc?.stock ?? 0,
        });
      }
    }
    if (shortages.length > 0) throw new StockError(shortages);

    const tx = sanityWriteClient.transaction();
    for (const group of groups) {
      const doc = byId.get(group.stockId)!;
      tx.patch(group.stockId, (patch) =>
        patch.ifRevisionId(doc._rev).dec({ countInStock: group.quantity }),
      );
    }

    try {
      await tx.commit();
      return;
    } catch (err: any) {
      // 409 = The document has changed since last time
      if (err?.statusCode === 409 && attempt < MAX_RETRIES) continue;
      throw err;
    }
  }

  throw new Error('Could not reserve stock, please retry');
}

/**
 * Returns the stock in case of cancelling the order
 */
export async function releaseStock(items: RawItem[]): Promise<void> {
  const lines = normalizeItems(items);
  const { groups, unresolved } = await resolveGroups(lines);

  if (unresolved.length > 0) {
    console.warn(
      'releaseStock: products without linked stock, skipped:',
      unresolved.map((l) => l._id),
    );
  }
  if (groups.length === 0) return;

  const tx = sanityWriteClient.transaction();
  for (const group of groups) {
    tx.patch(group.stockId, (patch) =>
      patch.inc({ countInStock: group.quantity }),
    );
  }
  await tx.commit();
}
