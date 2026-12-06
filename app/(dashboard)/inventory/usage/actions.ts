"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/require-role";
import { inventoryUsageSchema } from "@/lib/validations/inventory-usage";
import type { ActionState } from "@/app/(dashboard)/products/actions";

class InsufficientStockError extends Error { }

/**
 * Records stock used inside the shop: serviettes taken for the kitchen, staff
 * tea and so on. It reduces the stock and is logged as "internal use".
 *
 * It never changes income or profit: supplies and ingredients were already
 * counted when they were bought (cash basis).
 */
export async function createUsage(
    _prevState: ActionState,
    formData: FormData
): Promise<ActionState> {
    const user = await requireRole(["ADMIN"]);

    const parsed = inventoryUsageSchema.safeParse({
        itemId: formData.get("itemId"),
        quantity: formData.get("quantity"),
        note: formData.get("note"),
    });
    if (!parsed.success) {
        return { fieldErrors: parsed.error.flatten().fieldErrors };
    }

    const { itemId, note } = parsed.data;
    // Stock is stored to 3 decimals.
    const quantity = Math.round(parsed.data.quantity * 1000) / 1000;
    if (quantity <= 0) {
        return { fieldErrors: { quantity: ["Quantity must be greater than 0"] } };
    }

    const ingredient = await prisma.ingredient.findUnique({
        where: { id: itemId },
    });
    if (!ingredient) {
        return { error: "Item not found." };
    }

    const currentStock = ingredient.currentStock.toNumber();
    if (quantity > currentStock) {
        return {
            error: `Only ${currentStock} ${ingredient.unit} of "${ingredient.name}" is in stock, so you can't record ${quantity} as used.`,
        };
    }

    try {
        await prisma.$transaction(async (tx) => {
            // The stock check sits in the where clause, so two people saving at
            // once can never take the stock below zero.
            const result = await tx.ingredient.updateMany({
                where: { id: itemId, currentStock: { gte: quantity } },
                data: { currentStock: { decrement: quantity } },
            });
            if (result.count === 0) {
                throw new InsufficientStockError();
            }

            const updated = await tx.ingredient.findUniqueOrThrow({
                where: { id: itemId },
                select: { currentStock: true },
            });

            await tx.inventoryTransaction.create({
                data: {
                    itemType: "INGREDIENT",
                    ingredientId: itemId,
                    type: "PRODUCTION_OUT",
                    quantity: -quantity,
                    balanceAfter: updated.currentStock.toNumber(),
                    referenceType: "INTERNAL_USE",
                    note,
                    createdById: user.id,
                },
            });
        });
    } catch (e) {
        if (e instanceof InsufficientStockError) {
            return {
                error: `Not enough "${ingredient.name}" in stock. Refresh and try again.`,
            };
        }
        throw e;
    }

    revalidatePath("/inventory");
    revalidatePath("/ingredients");
    redirect("/inventory?view=movements");
}