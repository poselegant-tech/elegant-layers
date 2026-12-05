import "server-only";

import { prisma } from "@/lib/prisma";

/**
 * Estimated cost of a stocked item: the average price of its last few
 * purchase lines, weighted by quantity. It is an ESTIMATE for pricing
 * decisions. It never feeds income or profit (those stay cash-basis).
 *
 * An item that has never been bought (for example opening stock loaded as a
 * stock adjustment) has no cost yet and is simply absent from the result.
 */

/** How many of the most recent purchase lines are averaged. */
export const COST_WINDOW = 3;

export type PurchaseLine = { quantity: number; unitCost: number };

export type UnitCost = {
    /** Estimated cost per stock unit (per kg, per g, per piece and so on). */
    unitCost: number;
    /** How many purchase lines were averaged (1 to COST_WINDOW). */
    purchasesUsed: number;
};

const round4 = (n: number) => Math.round(n * 10000) / 10000;

/**
 * Pure calculation. `linesNewestFirst` must be sorted newest first. Lines
 * with no quantity are ignored. Returns null when there is nothing to average.
 */
export function weightedUnitCost(
    linesNewestFirst: PurchaseLine[],
    window: number = COST_WINDOW
): UnitCost | null {
    const used = linesNewestFirst
        .filter((l) => l.quantity > 0)
        .slice(0, window);
    if (used.length === 0) return null;

    let quantity = 0;
    let value = 0;
    for (const l of used) {
        quantity += l.quantity;
        value += l.quantity * l.unitCost;
    }

    return { unitCost: round4(value / quantity), purchasesUsed: used.length };
}

/**
 * Estimated unit cost for each ingredient (or supply), keyed by ingredient id.
 * Pass the ids you need; pass nothing to get every ingredient that has been
 * bought at least once.
 */
export async function getIngredientUnitCosts(
    ingredientIds?: string[]
): Promise<Map<string, UnitCost>> {
    if (ingredientIds && ingredientIds.length === 0) return new Map();

    const items = await prisma.purchaseItem.findMany({
        where: {
            ingredientId: ingredientIds
                ? { in: ingredientIds }
                : { not: null },
        },
        select: {
            ingredientId: true,
            quantity: true,
            unitCost: true,
        },
        orderBy: [
            { purchase: { purchaseDate: "desc" } },
            { purchase: { createdAt: "desc" } },
            { id: "desc" },
        ],
    });

    return costsById(
        items.map((i) => ({
            id: i.ingredientId,
            quantity: i.quantity.toNumber(),
            unitCost: i.unitCost.toNumber(),
        }))
    );
}

/**
 * Same estimate for products that are bought in ready-made (for example soft
 * drinks), keyed by product id. Made-in-house products get their cost from
 * their recipe instead.
 */
export async function getBoughtProductUnitCosts(
    productIds?: string[]
): Promise<Map<string, UnitCost>> {
    if (productIds && productIds.length === 0) return new Map();

    const items = await prisma.purchaseItem.findMany({
        where: {
            productId: productIds ? { in: productIds } : { not: null },
        },
        select: {
            productId: true,
            quantity: true,
            unitCost: true,
        },
        orderBy: [
            { purchase: { purchaseDate: "desc" } },
            { purchase: { createdAt: "desc" } },
            { id: "desc" },
        ],
    });

    return costsById(
        items.map((i) => ({
            id: i.productId,
            quantity: i.quantity.toNumber(),
            unitCost: i.unitCost.toNumber(),
        }))
    );
}

/** Groups newest-first purchase lines by item id and averages each group. */
function costsById(
    lines: { id: string | null; quantity: number; unitCost: number }[]
): Map<string, UnitCost> {
    const byId = new Map<string, PurchaseLine[]>();
    for (const l of lines) {
        if (!l.id) continue;
        const list = byId.get(l.id);
        if (list) list.push(l);
        else byId.set(l.id, [l]);
    }

    const result = new Map<string, UnitCost>();
    for (const [id, list] of byId) {
        const cost = weightedUnitCost(list);
        if (cost) result.set(id, cost);
    }
    return result;
}