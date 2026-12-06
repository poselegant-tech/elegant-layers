import { notFound } from "next/navigation";

import { requireRole } from "@/lib/require-role";
import { prisma } from "@/lib/prisma";
import { saveProductRecipes } from "@/app/(dashboard)/products/[id]/recipes/actions";
import { ProductRecipesForm } from "@/components/products/product-recipes-form";
import { getProductCostBreakdown } from "@/lib/recipe-costing";
import { formatRs } from "@/lib/cake-order-cost";

export default async function ProductRecipesPage({
    params,
}: {
    params: Promise<{ id: string }>;
}) {
    await requireRole(["ADMIN"]);
    const { id } = await params;

    const [product, recipes] = await Promise.all([
        prisma.product.findUnique({
            where: { id },
            include: { productRecipes: { include: { recipe: true } } },
        }),
        prisma.recipe.findMany({ orderBy: { name: "asc" } }),
    ]);

    if (!product) {
        notFound();
    }

    const boundSave = saveProductRecipes.bind(null, product.id);
    const breakdown = await getProductCostBreakdown(product.id);

    return (
        <div className="space-y-6">
            <div>
                <h1 className="text-xl font-semibold">Recipe Setup</h1>
                <p className="text-sm text-muted-foreground">
                    What {product.name} is made of. Production will consume all
                    attached components (multiplied by the quantity produced) when
                    this product is made.
                </p>
            </div>
            {breakdown.lines.length > 0 && (
                <div className="space-y-2 rounded-md border p-4 text-sm">
                    <p className="font-medium">
                        Estimated cost of one {product.name}
                    </p>

                    <ul className="space-y-1">
                        {breakdown.lines.map((line) => (
                            <li
                                key={`${line.kind}-${line.name}`}
                                className="flex items-baseline justify-between gap-4"
                            >
                                <span className="text-muted-foreground">
                                    {line.name}
                                    {line.kind === "BASE" && (
                                        <span className="ml-1 text-xs">(Base)</span>
                                    )}
                                    <span className="ml-2 text-xs">
                                        x {line.quantity}
                                    </span>
                                </span>
                                <span className="tabular-nums">
                                    {line.cost !== null
                                        ? formatRs(line.cost)
                                        : "No cost yet"}
                                </span>
                            </li>
                        ))}
                    </ul>

                    <div className="flex items-baseline justify-between gap-4 border-t pt-2 font-medium">
                        <span>Total</span>
                        <span className="tabular-nums">
                            {breakdown.total !== null
                                ? formatRs(breakdown.total)
                                : "No cost yet"}
                        </span>
                    </div>

                    <p className="text-xs text-muted-foreground">
                        Based on the saved recipe. An estimate from the average of
                        the last 3 purchases of each ingredient. It does not change
                        income or profit.
                    </p>
                </div>
            )}

            <ProductRecipesForm
                action={boundSave}
                recipes={recipes.map((r) => ({ id: r.id, name: r.name }))}
                defaultComponents={product.productRecipes.map((pr) => ({
                    recipeId: pr.recipeId,
                    quantity: pr.quantity.toString(),
                }))}
            />
        </div>
    );
}