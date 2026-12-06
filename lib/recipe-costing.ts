import "server-only";

import { prisma } from "@/lib/prisma";
import { getIngredientUnitCosts } from "@/lib/costing";
import { getProductUnitCosts } from "@/lib/product-costing";

/**
 * Where the cost of one unit of a product comes from: each recipe attached to
 * it and each base product it uses, with their costs.
 *
 * An ESTIMATE for pricing decisions. It never feeds income or profit. Like the
 * rest of the costing, there is no partial total: if any line has no price yet,
 * the total is null ("no cost yet").
 */

export type CostBreakdownLine = {
    kind: "RECIPE" | "BASE";
    name: string;
    /** How many of this recipe or base go into 1 unit of the product. */
    quantity: number;
    /** Cost of one of it. Null when it has no cost yet. */
    unitCost: number | null;
    /** quantity x unitCost. Null when it has no cost yet. */
    cost: number | null;
};

export type CostBreakdown = {
    lines: CostBreakdownLine[];
    /** Null when there are no lines or any line has no cost yet. */
    total: number | null;
};

const round4 = (n: number) => Math.round(n * 10000) / 10000;

/** Cost of one unit of a recipe: null when empty or any ingredient is unpriced. */
export function recipeUnitCost(
    items: { ingredientId: string; quantity: number }[],
    ingredientCosts: Map<string, number>
): number | null {
    if (items.length === 0) return null;

    let total = 0;
    for (const item of items) {
        const unit = ingredientCosts.get(item.ingredientId);
        if (unit === undefined) return null;
        total += item.quantity * unit;
    }
    return round4(total);
}

/** Pure calculation: turns priced lines into a breakdown with a total. */
export function buildBreakdown(
    lines: { kind: "RECIPE" | "BASE"; name: string; quantity: number; unitCost: number | null }[]
): CostBreakdown {
    const out: CostBreakdownLine[] = lines.map((l) => ({
        ...l,
        cost: l.unitCost === null ? null : round4(l.quantity * l.unitCost),
    }));

    const total =
        out.length > 0 && out.every((l) => l.cost !== null)
            ? round4(out.reduce((sum, l) => sum + (l.cost ?? 0), 0))
            : null;

    return { lines: out, total };
}

export async function getProductCostBreakdown(
    productId: string
): Promise<CostBreakdown> {
    const product = await prisma.product.findUnique({
        where: { id: productId },
        select: {
            productRecipes: {
                select: {
                    quantity: true,
                    recipe: {
                        select: {
                            name: true,
                            items: {
                                select: { ingredientId: true, quantity: true },
                            },
                        },
                    },
                },
                orderBy: { recipe: { name: "asc" } },
            },
            components: {
                select: {
                    quantity: true,
                    componentProductId: true,
                    componentProduct: { select: { name: true } },
                },
            },
        },
    });

    if (!product) return { lines: [], total: null };

    const ingredientIds = new Set<string>();
    for (const pr of product.productRecipes) {
        for (const i of pr.recipe.items) ingredientIds.add(i.ingredientId);
    }

    const [ingredientUnitCosts, baseCosts] = await Promise.all([
        getIngredientUnitCosts([...ingredientIds]),
        getProductUnitCosts(product.components.map((c) => c.componentProductId)),
    ]);

    const ingredientCosts = new Map<string, number>();
    for (const [id, c] of ingredientUnitCosts) {
        ingredientCosts.set(id, c.unitCost);
    }

    const lines = [
        ...product.productRecipes.map((pr) => ({
            kind: "RECIPE" as const,
            name: pr.recipe.name,
            quantity: pr.quantity.toNumber(),
            unitCost: recipeUnitCost(
                pr.recipe.items.map((i) => ({
                    ingredientId: i.ingredientId,
                    quantity: i.quantity.toNumber(),
                })),
                ingredientCosts
            ),
        })),
        ...product.components.map((c) => ({
            kind: "BASE" as const,
            name: c.componentProduct.name,
            quantity: c.quantity.toNumber(),
            unitCost: baseCosts.get(c.componentProductId) ?? null,
        })),
    ];

    return buildBreakdown(lines);
}