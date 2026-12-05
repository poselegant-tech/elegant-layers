import Link from "next/link";
import { notFound } from "next/navigation";

import { requireRole } from "@/lib/require-role";
import { prisma } from "@/lib/prisma";
import { formatDate, formatDateTime } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CakeOrderStatusActions } from "@/components/cake-orders/cake-order-status-actions";
import { WASTE_REASON_OPTIONS } from "@/lib/validations/inventory-waste";
import { SetAdvanceOutcomeButton } from "@/components/cake-orders/set-advance-outcome-button";
import { AddOrderIngredientsDialog } from "@/components/cake-orders/add-order-ingredients-dialog";
import { ICING_CATEGORY_NAME } from "@/lib/cake-order-icing";
import { getCakeOrderCost, formatRs } from "@/lib/cake-order-cost";
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from "@/components/ui/card";

const STATUS_VARIANT: Record<
    string,
    "default" | "secondary" | "destructive"
> = {
    PENDING: "secondary",
    IN_PROGRESS: "default",
    READY: "default",
    COLLECTED: "secondary",
    CANCELLED: "destructive",
};

const PAYMENT_METHOD_LABEL: Record<string, string> = {
    CASH: "Cash",
    BANK_DEPOSIT: "Bank Deposit",
};

const UNIT_LABELS: Record<string, string> = {
    KG: "kg",
    G: "g",
    L: "L",
    ML: "ml",
    PCS: "pcs",
};

export default async function CakeOrderDetailPage({
    params,
}: {
    params: Promise<{ id: string }>;
}) {
    const user = await requireRole(["ADMIN", "CASHIER"]);
    const { id } = await params;

    const order = await prisma.cakeOrder.findUnique({
        where: { id },
        include: { customer: true, product: true, createdBy: true },
    });

    if (!order) {
        notFound();
    }

    const deliveryCharge = order.deliveryCharge.toNumber();
    // Price (after discount) + delivery - advance. A Prisma Decimal is an
    // object, so `order.price` is truthy even when it is 0 (complimentary).
    const balanceDue = order.price
        ? order.price.toNumber() +
        deliveryCharge -
        (order.advancePaid?.toNumber() ?? 0)
        : null;

    const isLocked =
        order.status === "COLLECTED" || order.status === "CANCELLED";
    // What was taken off stock when this cake was started. A Pending order
    // has nothing yet.
    const ingredientsUsed =
        order.status === "PENDING"
            ? []
            : await prisma.inventoryTransaction.findMany({
                where: {
                    referenceType: "CAKE_ORDER",
                    referenceId: order.id,
                    type: "PRODUCTION_OUT",
                },
                include: { ingredient: true, product: true },
                orderBy: { createdAt: "asc" },
            });
    // Estimated cost of what was used (owners only).
    const orderCost =
        user.role === "ADMIN" && ingredientsUsed.length > 0
            ? await getCakeOrderCost(
                ingredientsUsed.map((txn) => ({
                    id: txn.id,
                    ingredientId: txn.ingredientId,
                    productId: txn.productId,
                    quantity: txn.quantity.abs().toNumber(),
                })),
                order.weight
            )
            : null;
    // Icing (category "Icing") that can be taken from stock when a Pending
    // order is started.
    const icings =
        order.status === "PENDING"
            ? (
                await prisma.product.findMany({
                    where: {
                        status: "ACTIVE",
                        isFinishedProduct: true,
                        category: { name: ICING_CATEGORY_NAME },
                    },
                    orderBy: { name: "asc" },
                })
            ).map((p) => ({
                id: p.id,
                name: p.name,
                unit: p.unit,
                currentStock: p.currentStock.toNumber(),
            }))
            : [];
    // Owners can add forgotten ingredients to a cake that has been started.
    const canAddIngredients =
        user.role === "ADMIN" &&
        ["IN_PROGRESS", "READY", "COLLECTED"].includes(order.status);
    const addIngredientOptions = canAddIngredients
        ? (
            await prisma.ingredient.findMany({ orderBy: { name: "asc" } })
        ).map((i) => ({
            id: i.id,
            name: i.name,
            unit: i.unit,
            currentStock: i.currentStock.toNumber(),
            kind: i.kind,
        }))
        : [];
    // Icing the owner can add to a started cake (category "Icing").
    const addIcingOptions = canAddIngredients
        ? (
            await prisma.product.findMany({
                where: {
                    status: "ACTIVE",
                    isFinishedProduct: true,
                    category: { name: ICING_CATEGORY_NAME },
                },
                orderBy: { name: "asc" },
            })
        ).map((p) => ({
            id: p.id,
            name: p.name,
            unit: p.unit,
            currentStock: p.currentStock.toNumber(),
        }))
        : [];
    // Only a Pending order can be started, so only then is the ingredient
    // list needed.
    const ingredients =
        order.status === "PENDING"
            ? (
                await prisma.ingredient.findMany({ orderBy: { name: "asc" } })
            ).map((i) => ({
                id: i.id,
                name: i.name,
                unit: i.unit,
                currentStock: i.currentStock.toNumber(),
                kind: i.kind,
            }))
            : [];

    return (

        <div className="w-full max-w-5xl space-y-6 px-6">
            {/* Order Header */}
            <Card className="p-4">
                <div className="flex items-center justify-between gap-4">
                    <div className="min-w-0">
                        <h1 className="text-xl font-semibold">
                            {order.cakeName}
                        </h1>

                        <p className="text-sm text-muted-foreground">
                            {order.customer.name} · {order.customer.phone}
                        </p>
                    </div>

                    <Badge
                        variant={STATUS_VARIANT[order.status] ?? "secondary"}
                    >
                        {order.status.replace("_", " ")}
                    </Badge>
                </div>
                {/* Discarded cake notice */}
                {order.cakeDiscardedAt && (
                    <div className="rounded-md border border-destructive/40 bg-destructive/10 p-4 text-sm">
                        <p className="font-medium text-destructive">
                            Cake discarded
                        </p>
                        <p className="text-muted-foreground">
                            {WASTE_REASON_OPTIONS.find(
                                (o) => o.value === order.cakeDiscardReason
                            )?.label ?? "No reason recorded"}
                            {" · "}
                            {formatDateTime(order.cakeDiscardedAt)}
                        </p>
                        <p className="mt-1 text-muted-foreground">
                            This cake was made and thrown away. It is counted in the
                            Waste report.
                        </p>
                    </div>
                )}
            </Card>

            {/* Order Details Left + Reference Image Right */}
            <div className="grid grid-cols-1 items-start gap-6 md:grid-cols-[minmax(0,1fr)_240px]">
                {/* Left: Order Information */}
                <Card className="min-w-0">
                    <CardHeader>
                        <CardTitle className="text-xl font-semibold">
                            Order Details
                        </CardTitle>

                        <CardDescription>
                            Details about the cake, pickup, and payment.
                        </CardDescription>
                    </CardHeader>

                    <CardContent className="space-y-8">
                        {/* Cake Details */}
                        <section>
                            <h2 className="mb-3 text-sm font-medium text-muted-foreground">
                                Cake Details
                            </h2>

                            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                                {order.product && (
                                    <>
                                        <dt className="text-muted-foreground">
                                            Product
                                        </dt>
                                        <dd className="text-right">
                                            {order.product.name}
                                        </dd>
                                    </>
                                )}

                                {order.shape && (
                                    <>
                                        <dt className="text-muted-foreground">
                                            Shape
                                        </dt>
                                        <dd className="text-right">
                                            {order.shape}
                                        </dd>
                                    </>
                                )}

                                {order.weight && (
                                    <>
                                        <dt className="text-muted-foreground">
                                            Weight
                                        </dt>
                                        <dd className="text-right">
                                            {order.weight}
                                        </dd>
                                    </>
                                )}
                                {order.flavour && (
                                    <>
                                        <dt className="text-muted-foreground">
                                            Flavour
                                        </dt>
                                        <dd className="text-right">
                                            {order.flavour}
                                        </dd>
                                    </>
                                )}
                                {order.message && (
                                    <>
                                        <dt className="text-muted-foreground">
                                            Message
                                        </dt>
                                        <dd className="break-words text-right">
                                            {order.message}
                                        </dd>
                                    </>
                                )}

                                <dt className="text-muted-foreground">
                                    Pickup
                                </dt>
                                <dd className="text-right">
                                    {formatDate(order.pickupDate)} at{" "}
                                    {order.pickupTime}
                                </dd>
                            </dl>
                        </section>

                        {/* Payment */}
                        {(order.price || order.advancePaid) && (
                            <section className="border-t pt-6">
                                <h2 className="mb-3 text-sm font-medium text-muted-foreground">
                                    Payment
                                </h2>

                                <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                                    {order.price && (
                                        <>
                                            <dt className="text-muted-foreground">
                                                Price
                                            </dt>
                                            <dd className="text-right">
                                                Rs.{" "}
                                                {Number(order.price).toLocaleString(
                                                    "en-US",
                                                    {
                                                        minimumFractionDigits: 2,
                                                        maximumFractionDigits: 2,
                                                    }
                                                )}
                                            </dd>
                                        </>
                                    )}
                                    {order.isComplimentary && (
                                        <>
                                            <dt className="text-muted-foreground">
                                                Complimentary
                                            </dt>
                                            <dd className="text-right">
                                                Rs.{" "}
                                                {Number(order.discount).toLocaleString(
                                                    "en-US",
                                                    {
                                                        minimumFractionDigits: 2,
                                                        maximumFractionDigits: 2,
                                                    }
                                                )}{" "}
                                                given free
                                                {order.complimentaryReason &&
                                                    ` (${order.complimentaryReason})`}
                                            </dd>
                                        </>
                                    )}

                                    {!order.isComplimentary &&
                                        Number(order.discount) > 0 && (
                                            <>
                                                <dt className="text-muted-foreground">
                                                    Discount given
                                                </dt>
                                                <dd className="text-right">
                                                    Rs.{" "}
                                                    {Number(order.discount).toLocaleString(
                                                        "en-US",
                                                        {
                                                            minimumFractionDigits: 2,
                                                            maximumFractionDigits: 2,
                                                        }
                                                    )}{" "}
                                                    (price was Rs.{" "}
                                                    {(
                                                        Number(order.price) +
                                                        Number(order.discount)
                                                    ).toLocaleString("en-US", {
                                                        minimumFractionDigits: 2,
                                                        maximumFractionDigits: 2,
                                                    })}
                                                    )
                                                </dd>
                                            </>
                                        )}
                                    {deliveryCharge > 0 && (
                                        <>
                                            <dt className="text-muted-foreground">
                                                Delivery charge
                                            </dt>
                                            <dd className="text-right">
                                                Rs.{" "}
                                                {deliveryCharge.toLocaleString("en-US", {
                                                    minimumFractionDigits: 2,
                                                    maximumFractionDigits: 2,
                                                })}
                                            </dd>

                                            <dt className="text-muted-foreground">
                                                Total to pay
                                            </dt>
                                            <dd className="text-right">
                                                Rs.{" "}
                                                {(
                                                    Number(order.price ?? 0) +
                                                    deliveryCharge
                                                ).toLocaleString("en-US", {
                                                    minimumFractionDigits: 2,
                                                    maximumFractionDigits: 2,
                                                })}
                                            </dd>
                                        </>
                                    )}

                                    {order.advancePaid && (
                                        <>
                                            <dt className="text-muted-foreground">
                                                Advance Paid
                                                {order.paymentMethod &&
                                                    ` (${PAYMENT_METHOD_LABEL[order.paymentMethod]})`}
                                            </dt>

                                            <dd className="text-right">
                                                Rs.{" "}
                                                {Number(
                                                    order.advancePaid
                                                ).toLocaleString("en-US", {
                                                    minimumFractionDigits: 2,
                                                    maximumFractionDigits: 2,
                                                })}
                                            </dd>
                                        </>
                                    )}

                                    {order.status === "CANCELLED" &&
                                        order.advancePaid && (
                                            <>
                                                <dt className="text-muted-foreground">
                                                    Advance outcome
                                                </dt>

                                                <dd className="text-right">
                                                    {order.advanceOutcome ===
                                                        "KEPT" &&
                                                        "Kept by the shop"}

                                                    {order.advanceOutcome ===
                                                        "REFUNDED" &&
                                                        "Refunded to the customer"}

                                                    {!order.advanceOutcome && (
                                                        <span className="text-amber-600 dark:text-amber-400">
                                                            Not recorded yet
                                                        </span>
                                                    )}

                                                    {order.advanceOutcomeAt &&
                                                        ` (${formatDate(
                                                            order.advanceOutcomeAt
                                                        )})`}
                                                </dd>
                                            </>
                                        )}

                                    {balanceDue !== null &&
                                        order.status !== "CANCELLED" && (
                                            <>
                                                <dt className="font-medium">
                                                    Balance Due
                                                </dt>

                                                <dd className="text-right text-base font-semibold">
                                                    Rs.{" "}
                                                    {balanceDue.toLocaleString(
                                                        "en-LK",
                                                        {
                                                            minimumFractionDigits: 2,
                                                            maximumFractionDigits: 2,
                                                        }
                                                    )}
                                                </dd>
                                            </>
                                        )}
                                </dl>
                            </section>
                        )}

                        {/* Notes */}
                        {/* Ingredients used */}
                        {order.status !== "PENDING" && (
                            <section className="border-t pt-6">
                                <h2 className="mb-3 text-sm font-medium text-muted-foreground">
                                    Ingredients & Supplies used
                                </h2>

                                {ingredientsUsed.length > 0 ? (
                                    <>
                                        {/* <ul className="space-y-2 text-sm">    
                                            {ingredientsUsed.map((txn) => (
                                                <li
                                                    key={txn.id}
                                                    className="flex items-center justify-between gap-4"
                                                >
                                                    <span className="text-muted-foreground">
                                                        {txn.ingredient?.name ?? txn.product?.name}
                                                        {txn.product && (
                                                            <span className="ml-1 text-xs">(Icing)</span>
                                                        )}
                                                        {txn.note?.startsWith("Added after start:") && (
                                                            <>
                                                                <Badge
                                                                    variant="outline"
                                                                    className="ml-2 text-muted-foreground"
                                                                >
                                                                    Added later
                                                                </Badge>
                                                                <span className="mt-0.5 block text-xs font-normal">
                                                                    {formatDateTime(txn.createdAt)}. {txn.note}
                                                                </span>
                                                            </>
                                                        )}
                                                    </span>
                                                    <span>
                                                        {txn.quantity.abs().toString()}{" "}
                                                        {UNIT_LABELS[(txn.ingredient ?? txn.product)?.unit ?? ""] ??
                                                            (txn.ingredient ?? txn.product)?.unit}
                                                    </span>
                                                </li>
                                            ))}
                                        </ul> */}
                                        <ul className="space-y-2 text-sm">
                                            {ingredientsUsed.map((txn) => {
                                                const lineCost = orderCost?.lines.get(txn.id);
                                                return (
                                                    <li
                                                        key={txn.id}
                                                        className="flex items-center justify-between gap-4"
                                                    >
                                                        <span className="text-muted-foreground">
                                                            {txn.ingredient?.name ?? txn.product?.name}
                                                            {txn.product && (
                                                                <span className="ml-1 text-xs">(Icing)</span>
                                                            )}
                                                            {txn.note?.startsWith("Added after start:") && (
                                                                <>
                                                                    <Badge
                                                                        variant="outline"
                                                                        className="ml-2 text-muted-foreground"
                                                                    >
                                                                        Added later
                                                                    </Badge>
                                                                    <span className="mt-0.5 block text-xs font-normal">
                                                                        {formatDateTime(txn.createdAt)}. {txn.note}
                                                                    </span>
                                                                </>
                                                            )}
                                                        </span>
                                                        <span className="flex items-baseline gap-4">
                                                            <span>
                                                                {txn.quantity.abs().toString()}{" "}
                                                                {UNIT_LABELS[(txn.ingredient ?? txn.product)?.unit ?? ""] ??
                                                                    (txn.ingredient ?? txn.product)?.unit}
                                                            </span>
                                                            {orderCost && (
                                                                <span className="w-28 text-right text-xs tabular-nums text-muted-foreground">
                                                                    {lineCost !== null && lineCost !== undefined
                                                                        ? formatRs(lineCost)
                                                                        : "No price yet"}
                                                                </span>
                                                            )}
                                                        </span>
                                                    </li>
                                                );
                                            })}
                                        </ul>
                                        {orderCost && (
                                            <div className="mt-4 space-y-1 border-t pt-3 text-sm">
                                                <div className="flex justify-between gap-4 font-medium">
                                                    <span>Estimated cost of ingredients</span>
                                                    <span className="tabular-nums">
                                                        {orderCost.total !== null
                                                            ? formatRs(orderCost.total)
                                                            : "No cost yet"}
                                                    </span>
                                                </div>
                                                {orderCost.total === null && (
                                                    <p className="text-xs text-muted-foreground">
                                                        {orderCost.unpricedCount} item
                                                        {orderCost.unpricedCount === 1 ? " has" : "s have"} no
                                                        price yet, so no total can be given. Prices come from
                                                        recorded purchases.
                                                    </p>
                                                )}
                                                {orderCost.perHundredGrams !== null && (
                                                    <div className="flex justify-between gap-4 text-muted-foreground">
                                                        <span>Per 100 g of cake ({order.weight})</span>
                                                        <span className="tabular-nums">
                                                            {formatRs(orderCost.perHundredGrams)}
                                                        </span>
                                                    </div>
                                                )}
                                                {orderCost.total !== null &&
                                                    orderCost.perHundredGrams === null && (
                                                        <p className="text-xs text-muted-foreground">
                                                            Write the cake weight like &quot;2 kg&quot; or
                                                            &quot;500 g&quot; to see the cost per 100 g.
                                                        </p>
                                                    )}
                                                <p className="text-xs text-muted-foreground">
                                                    An estimate from the average of the last 3 purchases of each
                                                    item. It does not change income or profit.
                                                </p>
                                            </div>
                                        )}
                                        <p className="mt-3 text-xs text-muted-foreground">
                                            Taken off stock on{" "}
                                            {formatDateTime(ingredientsUsed[0].createdAt)}.
                                            {order.status === "CANCELLED" &&
                                                " The order was cancelled, but these ingredients were already used, so they stay counted."}
                                        </p>
                                    </>
                                ) : (
                                    <p className="text-sm text-muted-foreground">
                                        No ingredients were recorded for this order.
                                    </p>
                                )}
                            </section>
                        )}
                        {/* Forgotten ingredients (owners only, once the cake is started) */}
                        {canAddIngredients && (
                            <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border px-4 py-3">
                                <p className="text-sm text-muted-foreground">
                                    Forgot an ingredient when this cake was started?
                                </p>
                                <AddOrderIngredientsDialog
                                    orderId={order.id}
                                    ingredients={addIngredientOptions}
                                    icings={addIcingOptions}
                                />
                            </div>
                        )}
                        {order.notes && (
                            <section className="border-t pt-6">
                                <h2 className="mb-3 text-sm font-medium text-muted-foreground">
                                    Notes
                                </h2>

                                <p className="whitespace-pre-wrap break-words text-sm">
                                    {order.notes}
                                </p>
                            </section>
                        )}

                        {/* Footer */}
                        <div className="border-t pt-6">
                            <p className="mb-4 text-xs text-muted-foreground">
                                Created by {order.createdBy.name} on{" "}
                                {formatDateTime(order.createdAt)}
                            </p>

                            <div className="flex w-full flex-wrap items-center justify-start gap-2">
                                {!isLocked && (
                                    <Button
                                        variant="outline"
                                        nativeButton={false}
                                        render={
                                            <Link
                                                href={`/cake-orders/${order.id}/edit`}
                                            />
                                        }
                                    >
                                        Edit
                                    </Button>
                                )}

                                <Button
                                    variant="outline"
                                    nativeButton={false}
                                    render={
                                        <Link
                                            href={`/cake-orders/${order.id}/kot`}
                                        />
                                    }
                                >
                                    Print KOT
                                </Button>

                                {order.status !== "CANCELLED" && (
                                    <Button
                                        variant="outline"
                                        nativeButton={false}
                                        render={
                                            <Link
                                                href={`/cake-orders/${order.id}/bill`}
                                            />
                                        }
                                    >
                                        Customer Bill
                                    </Button>
                                )}

                                {order.status !== "CANCELLED" && (
                                    <Button
                                        variant="outline"
                                        nativeButton={false}
                                        render={
                                            <Link
                                                href={`/cake-orders/${order.id}/receipt`}
                                            />
                                        }
                                    >
                                        Receipt (80mm)
                                    </Button>
                                )}
                                <CakeOrderStatusActions
                                    orderId={order.id}
                                    status={order.status}
                                    canCancel={user.role === "ADMIN"}
                                    advancePaid={
                                        order.advancePaid?.toNumber() ?? 0
                                    }
                                    icings={icings}
                                    ingredients={ingredients}
                                />

                                {order.status === "CANCELLED" &&
                                    user.role === "ADMIN" &&
                                    order.advancePaid &&
                                    order.advancePaid.toNumber() > 0 &&
                                    !order.advanceOutcome && (
                                        <SetAdvanceOutcomeButton
                                            orderId={order.id}
                                            advancePaid={order.advancePaid.toNumber()}
                                        />
                                    )}
                            </div>
                        </div>
                    </CardContent>
                </Card>

                {/* Right: Reference Image */}
                <Card className="min-w-0 p-4">
                    <h2 className="mb-3 text-sm font-medium text-muted-foreground">
                        Reference Image
                    </h2>

                    {order.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                            src={order.imageUrl}
                            alt="Cake reference"
                            className="aspect-square w-full rounded-lg border object-cover"
                        />
                    ) : (
                        <div className="flex aspect-square w-full items-center justify-center rounded-lg border border-dashed border-border bg-muted/30">
                            <p className="text-sm text-muted-foreground">
                                No image
                            </p>
                        </div>
                    )}
                </Card>
            </div>
        </div>

    );
}