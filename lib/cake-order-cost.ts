import "server-only";

import { getIngredientUnitCosts } from "@/lib/costing";
import { getProductUnitCosts } from "@/lib/product-costing";

/**
 * Estimated cost of what was used to make one cake order: the quantities the
 * baker entered (plus icing from stock, plus anything added later), each priced
 * with its estimated unit cost.
 *
 * An ESTIMATE for pricing decisions. It never feeds income or profit.
 */

const round2 = (n: number) => Math.round(n * 100) / 100;

const rsFormat = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
});

export function formatRs(n: number) {
    return `Rs. ${rsFormat.format(n)}`;
}

/**
 * Reads a weight written as free text and returns it in grams, or null when
 * it is not clear. Understands "2 kg", "1.5kg", "500g", "2kg 500g" and the
 * common spellings (kgs, kilo, gm, grams). A bare number, a fraction such as
 * "1/2 kg" or anything else returns null rather than a wrong answer.
 */
export function parseWeightInGrams(
    text: string | null | undefined
): number | null {
    if (!text) return null;
    if (/\d\s*\/\s*\d/.test(text)) return null;

    const re =
        /(\d+(?:\.\d+)?)\s*(kilograms?|kilos?|kgs?|grams?|gms?|g)\b/gi;

    let grams = 0;
    let found = false;
    for (const m of text.matchAll(re)) {
        const value = Number(m[1]);
        const unit = m[2].toLowerCase();
        grams += unit.startsWith("k") ? value * 1000 : value;
        found = true;
    }

    return found && grams > 0 ? grams : null;
}

export type CostInputLine = {
    /** Id of the stock movement, used to match the result to the line. */
    id: string;
    ingredientId: string | null;
    productId: string | null;
    /** Quantity used, always positive, in the item's own unit. */
    quantity: number;
};

export type CakeOrderCost = {
    /** Cost of each line by line id. Null when that item has no price yet. */
    lines: Map<string, number | null>;
    /** Total cost. Null when any line has no price yet (no partial total). */
    total: number | null;
    unpricedCount: number;
    /** Cost per 100 g of cake. Null without a total or a readable weight. */
    perHundredGrams: number | null;
};

/** Pure calculation: lines already priced with their unit cost. */
export function summariseOrderCost(
    lines: { id: string; quantity: number; unitCost: number | null }[],
    weightInGrams: number | null
): CakeOrderCost {
    const costs = new Map<string, number | null>();
    let sum = 0;
    let unpricedCount = 0;

    for (const l of lines) {
        if (l.unitCost === null) {
            costs.set(l.id, null);
            unpricedCount += 1;
        } else {
            const cost = round2(l.quantity * l.unitCost);
            costs.set(l.id, cost);
            sum += cost;
        }
    }

    const total = unpricedCount === 0 ? round2(sum) : null;
    const perHundredGrams =
        total !== null && weightInGrams !== null
            ? round2(total / (weightInGrams / 100))
            : null;

    return { lines: costs, total, unpricedCount, perHundredGrams };
}

export async function getCakeOrderCost(
    lines: CostInputLine[],
    weight: string | null | undefined
): Promise<CakeOrderCost> {
    const ingredientIds = [
        ...new Set(lines.map((l) => l.ingredientId).filter((x) => x !== null)),
    ];
    const productIds = [
        ...new Set(lines.map((l) => l.productId).filter((x) => x !== null)),
    ];

    const [ingredientCosts, productCosts] = await Promise.all([
        getIngredientUnitCosts(ingredientIds),
        getProductUnitCosts(productIds),
    ]);

    const priced = lines.map((l) => {
        let unitCost: number | null = null;
        if (l.ingredientId) {
            unitCost = ingredientCosts.get(l.ingredientId)?.unitCost ?? null;
        } else if (l.productId) {
            unitCost = productCosts.get(l.productId) ?? null;
        }
        return { id: l.id, quantity: l.quantity, unitCost };
    });

    return summariseOrderCost(priced, parseWeightInGrams(weight));
}