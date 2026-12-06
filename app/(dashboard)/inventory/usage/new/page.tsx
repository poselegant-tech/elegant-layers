import { requireRole } from "@/lib/require-role";
import { prisma } from "@/lib/prisma";
import { getIngredientUnitCosts } from "@/lib/costing";
import { createUsage } from "@/app/(dashboard)/inventory/usage/actions";
import { UsageForm } from "@/components/inventory/usage-form";

import {
    Card,
    CardHeader,
    CardTitle,
} from "@/components/ui/card";

export default async function NewUsagePage() {
    await requireRole(["ADMIN"]);

    const [ingredients, unitCosts] = await Promise.all([
        prisma.ingredient.findMany({ orderBy: { name: "asc" } }),
        getIngredientUnitCosts(),
    ]);

    // Supplies first, then ingredients, each in name order.
    const sorted = [
        ...ingredients.filter((i) => i.kind === "SUPPLY"),
        ...ingredients.filter((i) => i.kind === "INGREDIENT"),
    ];

    return (
        <div className="space-y-6 px-6">
            <Card className="max-w-2xl">
                <CardHeader>
                    <CardTitle className="text-3xl font-semibold">
                        Record Usage
                    </CardTitle>
                </CardHeader>
            </Card>

            <UsageForm
                action={createUsage}
                items={sorted.map((i) => ({
                    id: i.id,
                    name: i.name,
                    kind: i.kind,
                    unit: i.unit,
                    currentStock: i.currentStock.toNumber(),
                    unitCost: unitCosts.get(i.id)?.unitCost ?? null,
                }))}
            />
        </div>
    );
}