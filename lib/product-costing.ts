import "server-only";

import { prisma } from "@/lib/prisma";
import {
    getBoughtProductUnitCosts,
    getIngredientUnitCosts,
} from "@/lib/costing";

/**
 * Estimated cost of ONE unit of a product, worked out the same way
 * Production takes things off stock:
 *
 *   cost = sum over its recipes (recipe multiplier x each ingredient's
 *          quantity x that ingredient's estimated cost)
 *        + sum over its bases (base quantity x that base product's cost)
 *
 * A product with no recipe and no bases that is bought in ready-made takes
 * its cost from its purchases instead.
 *
 * If anything needed has no price yet, the product has NO COST YET (null).
 * We never show a partial cost.
 *
 * This is an ESTIMATE for pricing decisions. It never feeds income or profit.
 */

export type CostableProduct = {
    id: string;
    recipes: {
        /** The recipe multiplier on the product (for example 2 = double). */
        multiplier: number;
        items: { ingredientId: string; quantity: number }[];
    }[];
    /** Base products used, with the quantity needed per 1 unit of this one. */
    components: { productId: string; quantity: number }[];
};

const round4 = (n: number) => Math.round(n * 10000) / 10000;

/**
 * Pure calculation. Returns a cost for every product in `products`, or null
 * where it cannot be worked out. Products that are not in the map are treated
 * as bought-in (they use `boughtCosts`).
 */
export function computeProductCosts(
    products: Map<string, CostableProduct>,
    ingredientCosts: Map<string, number>,
    boughtCosts: Map<string, number>
): Map<string, number | null> {
    const memo = new Map<string, number | null>();
    const visiting = new Set<string>();

    function costOf(id: string): number | null {
        if (memo.has(id)) return memo.get(id) ?? null;

        // A loop of bases (A uses B, B uses A) can never be priced.
        if (visiting.has(id)) return null;
        visiting.add(id);

        const result = compute(id);

        visiting.delete(id);
        memo.set(id, result);
        return result;
    }

    function compute(id: string): number | null {
        const product = products.get(id);
        if (!product) return boughtCosts.get(id) ?? null;

        let total = 0;
        let lines = 0;

        for (const recipe of product.recipes) {
            for (const item of recipe.items) {
                const unit = ingredientCosts.get(item.ingredientId);
                if (unit === undefined) return null;
                total += recipe.multiplier * item.quantity * unit;
                lines += 1;
            }
        }

        for (const component of product.components) {
            const base = costOf(component.productId);
            if (base === null) return null;
            total += component.quantity * base;
            lines += 1;
        }

        // Nothing to add up: a bought-in product, or an empty recipe.
        if (lines === 0) return boughtCosts.get(id) ?? null;

        return round4(total);
    }

    const result = new Map<string, number | null>();
    for (const id of products.keys()) result.set(id, costOf(id));
    return result;
}

/**
 * Estimated unit cost for each requested product, keyed by product id.
 * The value is null when there is no cost yet.
 */
export async function getProductUnitCosts(
    productIds: string[]
): Promise<Map<string, number | null>> {
    if (productIds.length === 0) return new Map();

    const products = new Map<string, CostableProduct>();
    let toLoad = [...new Set(productIds)];

    // Load the products, then the bases they use, then those bases' bases.
    // Bases are one level deep in practice; the cap only guards against loops.
    for (let depth = 0; depth < 5 && toLoad.length > 0; depth++) {
        const rows = await prisma.product.findMany({
            where: { id: { in: toLoad } },
            select: {
                id: true,
                productRecipes: {
                    select: {
                        quantity: true,
                        recipe: {
                            select: {
                                items: {
                                    select: {
                                        ingredientId: true,
                                        quantity: true,
                                    },
                                },
                            },
                        },
                    },
                },
                components: {
                    select: { componentProductId: true, quantity: true },
                },
            },
        });

        const next = new Set<string>();
        for (const row of rows) {
            products.set(row.id, {
                id: row.id,
                recipes: row.productRecipes.map((pr) => ({
                    multiplier: pr.quantity.toNumber(),
                    items: pr.recipe.items.map((i) => ({
                        ingredientId: i.ingredientId,
                        quantity: i.quantity.toNumber(),
                    })),
                })),
                components: row.components.map((c) => ({
                    productId: c.componentProductId,
                    quantity: c.quantity.toNumber(),
                })),
            });
            for (const c of row.components) {
                if (!products.has(c.componentProductId)) {
                    next.add(c.componentProductId);
                }
            }
        }
        toLoad = [...next];
    }

    const ingredientIds = new Set<string>();
    for (const p of products.values()) {
        for (const r of p.recipes) {
            for (const i of r.items) ingredientIds.add(i.ingredientId);
        }
    }

    const [ingredientUnitCosts, boughtUnitCosts] = await Promise.all([
        getIngredientUnitCosts([...ingredientIds]),
        getBoughtProductUnitCosts([...products.keys()]),
    ]);

    const ingredientCosts = new Map<string, number>();
    for (const [id, c] of ingredientUnitCosts) {
        ingredientCosts.set(id, c.unitCost);
    }
    const boughtCosts = new Map<string, number>();
    for (const [id, c] of boughtUnitCosts) boughtCosts.set(id, c.unitCost);

    const all = computeProductCosts(products, ingredientCosts, boughtCosts);

    const result = new Map<string, number | null>();
    for (const id of new Set(productIds)) result.set(id, all.get(id) ?? null);
    return result;
}