import { prisma } from "@/lib/prisma";
import { getIngredientUnitCosts } from "@/lib/costing";
import { getProductUnitCosts } from "@/lib/product-costing";
import { formatRs } from "@/lib/cake-order-cost";
import { Badge } from "@/components/ui/badge";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";

export type StockFilters = {
    type?: string; // "INGREDIENT" | "SUPPLY" | "PRODUCT" | anything else = all
    low?: string; // "1" = only Low and Out items
    q?: string; // part of an item name
};

type StockStatus = "OUT" | "LOW" | "OK";

type StockRow = {
    key: string;
    name: string;
    type: "Ingredient" | "Supply" | "Product";
    category: string;
    current: number;
    minimum: number;
    unit: string;
    /** Estimated cost of one unit; null when there is no cost yet. */
    unitCost: number | null;
    status: StockStatus;
    inactive: boolean;
};

function getStatus(current: number, minimum: number): StockStatus {
    if (current <= 0) return "OUT";
    if (current <= minimum) return "LOW";
    return "OK";
}

export async function StockTable({ filters }: { filters: StockFilters }) {
    const showIngredients = filters.type !== "PRODUCT";
    const showProducts =
        filters.type !== "INGREDIENT" && filters.type !== "SUPPLY";

    const search = filters.q?.trim();
    const nameFilter = search
        ? { name: { contains: search, mode: "insensitive" as const } }
        : {};

    const ingredients = showIngredients
        ? await prisma.ingredient.findMany({
            where: {
                ...nameFilter,
                ...(filters.type === "INGREDIENT"
                    ? { kind: "INGREDIENT" as const }
                    : filters.type === "SUPPLY"
                        ? { kind: "SUPPLY" as const }
                        : {}),
            },
            orderBy: { name: "asc" },
        })
        : [];

    const products = showProducts
        ? await prisma.product.findMany({
            where: { isFinishedProduct: true, ...nameFilter },
            include: { category: true },
            orderBy: { name: "asc" },
        })
        : [];

    // Estimated cost of one unit of each item (owners only page).
    const [ingredientCosts, productCosts] = await Promise.all([
        getIngredientUnitCosts(ingredients.map((i) => i.id)),
        getProductUnitCosts(products.map((p) => p.id)),
    ]);
    const allRows: StockRow[] = [
        ...ingredients.map((i): StockRow => {
            const current = i.currentStock.toNumber();
            const minimum = i.minimumStock.toNumber();
            return {
                key: `ingredient-${i.id}`,
                name: i.name,
                type: i.kind === "SUPPLY" ? "Supply" : "Ingredient",
                inactive: false,
                category: "—",
                current,
                minimum,
                unit: i.unit,
                unitCost: ingredientCosts.get(i.id)?.unitCost ?? null,
                status: getStatus(current, minimum),
            };
        }),
        ...products.map((p): StockRow => {
            const current = p.currentStock.toNumber();
            const minimum = p.minimumStock.toNumber();
            return {
                key: `product-${p.id}`,
                name: p.name,
                type: "Product",
                inactive: p.status === "INACTIVE",
                category: p.category.name,
                current,
                minimum,
                unit: p.unit,
                unitCost: productCosts.get(p.id) ?? null,
                status: getStatus(current, minimum),
            };
        }),
    ];

    const rows =
        filters.low === "1"
            ? allRows.filter((r) => r.status !== "OK" && !r.inactive)
            : allRows;

    const lowCount = rows.filter((r) => r.status === "LOW" && !r.inactive).length;
    const outCount = rows.filter((r) => r.status === "OUT" && !r.inactive).length;
    return (
        <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
                {rows.length} items · {lowCount} low · {outCount} out of stock
            </p>

            <div className="overflow-hidden rounded-md">
                <Table className="w-full border border-border text-sm">
                    <TableHeader className="bg-muted">
                        <TableRow>
                            <TableHead className="px-4 py-2.5 font-medium">Item</TableHead>
                            <TableHead className="px-4 py-2.5 font-medium">Type</TableHead>
                            <TableHead className="px-4 py-2.5 font-medium">Category</TableHead>
                            <TableHead className="px-4 py-2.5 font-medium">Current Stock</TableHead>
                            <TableHead
                                className="px-4 py-2.5 font-medium"
                                title="An estimate for one unit, from the average of the last 3 purchases"
                            >
                                Est. cost
                            </TableHead>
                            <TableHead className="px-4 py-2.5 font-medium">Minimum</TableHead>
                            <TableHead className="px-4 py-2.5 font-medium">Status</TableHead>
                        </TableRow>
                    </TableHeader>

                    <TableBody className="divide-y divide-border bg-muted/20">
                        {rows.map((r) => (
                            <TableRow key={r.key}>
                                <TableCell className="px-4 py-2.5 font-medium">
                                    {r.name}
                                    {r.inactive && (
                                        <Badge
                                            variant="outline"
                                            className="ml-2 text-muted-foreground"
                                        >
                                            Inactive
                                        </Badge>
                                    )}
                                </TableCell>
                                <TableCell className="px-4 py-2.5 text-muted-foreground">
                                    {r.type}
                                </TableCell>
                                <TableCell className="px-4 py-2.5 text-muted-foreground">
                                    {r.category}
                                </TableCell>
                                <TableCell className="px-4 py-2.5">
                                    {r.current}<span className="text-xs"> {r.unit}</span>
                                </TableCell>
                                <TableCell className="px-4 py-2.5 text-muted-foreground">
                                    {r.unitCost == null || !Number.isFinite(r.unitCost) ? (
                                        "No price yet"
                                    ) : (
                                        <>
                                            {formatRs(r.unitCost)}
                                            <span className="text-xs"> / {r.unit}</span>
                                        </>
                                    )}
                                </TableCell>
                                <TableCell className="px-4 py-2.5 text-muted-foreground">
                                    {r.minimum} <span className="text-xs">{r.unit}</span>
                                </TableCell>
                                <TableCell className="px-4 py-2.5">
                                    <Badge
                                        variant={
                                            r.status === "OUT"
                                                ? "destructive"
                                                : r.status === "LOW"
                                                    ? "outline"
                                                    : "secondary"
                                        }
                                    >
                                        {r.status === "OUT"
                                            ? "Out"
                                            : r.status === "LOW"
                                                ? "Low"
                                                : "OK"}
                                    </Badge>
                                </TableCell>
                            </TableRow>
                        ))}

                        {rows.length === 0 && (
                            <TableRow>
                                <TableCell
                                    colSpan={7}
                                    className="px-4 py-10 text-center text-muted-foreground"
                                >
                                    No items found.
                                </TableCell>
                            </TableRow>
                        )}
                    </TableBody>
                </Table>
            </div>
        </div>
    );
}