import Link from "next/link";
import { MoreHorizontalIcon } from "lucide-react";

import { requireRole } from "@/lib/require-role";
import { prisma } from "@/lib/prisma";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ToggleStatusMenuItem } from "@/components/products/toggle-status-menu-item";
import { DeleteProductMenuItem } from "@/components/products/delete-product-menu-item";
import { deleteProduct } from "@/app/(dashboard)/products/actions";

import { getProductUnitCosts } from "@/lib/product-costing";
import { formatRs } from "@/lib/cake-order-cost";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

import {
  Card,
} from "@/components/ui/card";
export default async function ProductsPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string }>;
}) {
  await requireRole(["ADMIN"]);
  const { category: categoryId } = await searchParams;

  const categories = await prisma.category.findMany({ orderBy: { sortOrder: "asc" } });

  const products = await prisma.product.findMany({
    where: categoryId ? { categoryId } : undefined,
    include: { category: true },
    orderBy: [{ category: { sortOrder: "asc" } }, { name: "asc" }],
  });

  // Estimated cost of one unit of each product. This whole page is owners only.
  const unitCosts = await getProductUnitCosts(products.map((p) => p.id));
  const rows = products.map((p) => ({
    ...p,
    cost: unitCosts.get(p.id) ?? null,
  }));
  return (
    <div className="space-y-6 px-6">
      <Card className="p-4">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-semibold">Products</h1>
            <p className="text-sm text-muted-foreground">Everything sellable through the POS.</p>
          </div>
          <Button nativeButton={false} render={<Link href="/products/new" />}>
            Add Product
          </Button>
        </div>
      </Card>

      <Card className="flex flex-wrap gap-2 p-4">
        <div >
          <Link
            href="/products"
            className={cn(
              "rounded-md px-3 py-1.5 text-sm font-medium",
              !categoryId
                ? "bg-primary text-primary-foreground"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            )}
          >
            All
          </Link>
          {categories.map((c) => (
            <Link
              key={c.id}
              href={`/products?category=${c.id}`}
              className={cn(
                "rounded-md px-3 py-1.5 text-sm font-medium",
                categoryId === c.id
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              {c.name}
            </Link>
          ))}
        </div>

      </Card>

      <div className="overflow-hidden rounded-md">
        <Table className="w-full text-sm border border-border">
          <TableHeader className="bg-muted">
            <TableRow>
              <TableHead className="px-4 py-2.5 font-medium">SKU</TableHead>
              <TableHead className="px-4 py-2.5 font-medium">Name</TableHead>
              <TableHead className="px-4 py-2.5 font-medium">Category</TableHead>
              <TableHead className="px-4 py-2.5 font-medium">Price</TableHead>
              <TableHead
                className="px-4 py-2.5 font-medium"
                title="An estimate from the average of the last 3 purchases of each ingredient"
              >
                Est. cost
              </TableHead>
              <TableHead className="px-4 py-2.5 font-medium">Margin</TableHead>
              <TableHead className="px-4 py-2.5 font-medium">Stock</TableHead>
              <TableHead className="px-4 py-2.5 font-medium">Status</TableHead>
              <TableHead className="px-4 py-2.5 text-right font-medium">Actions</TableHead>
            </TableRow>
          </TableHeader>

          <TableBody className="divide-y divide-border bg-muted/20">
            {rows.map((p) => (
              <TableRow key={p.id}>
                <TableCell className="font-medium">{p.sku}</TableCell>
                <TableCell className="text-muted-foreground">{p.name}</TableCell>
                <TableCell className="text-muted-foreground">{p.category.name}</TableCell>

                <TableCell>
                  Rs.{" "}
                  {Number(p.sellingPrice).toLocaleString("en-US")}
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {p.cost === null ? "No cost yet" : formatRs(p.cost)}
                  {p.cost !== null && p.cost > Number(p.sellingPrice) && (
                    <span className="block text-xs text-destructive">
                      Cost is above the price. Check purchase prices and units.
                    </span>
                  )}
                </TableCell>
                <TableCell>
                  {p.cost === null ? (
                    <span className="text-muted-foreground">—</span>
                  ) : (
                    <span
                      className={
                        Number(p.sellingPrice) - p.cost < 0
                          ? "text-destructive"
                          : undefined
                      }
                    >
                      {formatRs(Number(p.sellingPrice) - p.cost)}{" "}
                      <span className="text-xs text-muted-foreground">
                        (
                        {Number(p.sellingPrice) > 0
                          ? `${Math.round(
                            ((Number(p.sellingPrice) - p.cost) /
                              Number(p.sellingPrice)) *
                            100
                          )}%`
                          : "—"}
                        )
                      </span>
                    </span>
                  )}
                </TableCell>

                <TableCell>
                  {p.isFinishedProduct ? (
                    <span>
                      {p.currentStock.toString()}{" "}
                      <span className="text-[10px]">{p.unit}</span>
                    </span>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </TableCell>
                <TableCell>
                  <Badge variant={p.status === "ACTIVE" ? "default" : "secondary"}>
                    {p.status
                      .replace(/_/g, " ")
                      .toLowerCase()
                      .replace(/\b\w/g, (char) => char.toUpperCase())}
                  </Badge>
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex justify-end gap-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      nativeButton={false}
                      render={<Link href={`/products/${p.id}/recipes`} />}
                    >
                      Recipe
                    </Button>
                    {p.isFinishedProduct && (
                      <Button
                        variant="ghost"
                        size="sm"
                        nativeButton={false}
                        render={<Link href={`/products/${p.id}/components`} />}
                      >
                        Base
                      </Button>
                    )}

                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={<Button variant="ghost" size="icon" className="size-8" />}
                      >
                        <MoreHorizontalIcon />
                        <span className="sr-only">Open menu</span>
                      </DropdownMenuTrigger>

                      <DropdownMenuContent align="end">
                        <DropdownMenuItem
                          nativeButton={false}
                          render={<Link href={`/products/${p.id}/edit`} />}
                        >
                          Edit
                        </DropdownMenuItem>

                        <ToggleStatusMenuItem productId={p.id} status={p.status} />

                        <DeleteProductMenuItem
                          productName={p.name}
                          action={deleteProduct.bind(null, p.id)}
                        />
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </TableCell>
              </TableRow>
            ))}

            {products.length === 0 && (
              <TableRow>
                <TableCell colSpan={9} className="py-10 text-center text-muted-foreground">
                  {categoryId
                    ? "No products in this category."
                    : "No products yet. Add your first one to get started."}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}