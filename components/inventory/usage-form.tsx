"use client";

import { useActionState, useState } from "react";

import type { ActionState } from "@/app/(dashboard)/products/actions";
import { Button } from "@/components/ui/button";
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";

type Item = {
    id: string;
    name: string;
    kind: string;
    unit: string;
    currentStock: number;
    /** Estimated cost per unit; null when the item has never been bought. */
    unitCost: number | null;
};

const money = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
});

function itemLabel(item: Item) {
    return item.kind === "SUPPLY" ? `${item.name} (Supply)` : item.name;
}

export function UsageForm({
    action,
    items,
}: {
    action: (
        prevState: ActionState,
        formData: FormData
    ) => Promise<ActionState>;
    items: Item[];
}) {
    const [state, formAction, pending] = useActionState(action, {});

    const [itemId, setItemId] = useState("");
    const [quantity, setQuantity] = useState("");
    const [note, setNote] = useState("");

    const selectedItem = items.find((i) => i.id === itemId);
    const quantityNumber = Number(quantity) || 0;

    return (
        <Card className="max-w-2xl">
            <CardHeader>
                <CardTitle>Record usage</CardTitle>
                <CardDescription>
                    Use this when supplies or ingredients are taken for use
                    inside the shop, for example serviettes for the kitchen. It
                    reduces the stock and is logged as internal use. It does
                    not change your income or profit, because you already
                    counted the money when you bought it.
                </CardDescription>
            </CardHeader>

            <CardContent>
                <form action={formAction} className="space-y-6">
                    {/* Item */}
                    <div className="space-y-2">
                        <Label htmlFor="itemId">Item</Label>

                        <Select
                            name="itemId"
                            value={itemId}
                            onValueChange={(value) => setItemId(value ?? "")}
                        >
                            <SelectTrigger id="itemId" className="w-full">
                                <SelectValue placeholder="Select item">
                                    {(value: string | null) => {
                                        const found = items.find(
                                            (i) => i.id === value
                                        );
                                        return found
                                            ? itemLabel(found)
                                            : "Select item";
                                    }}
                                </SelectValue>
                            </SelectTrigger>

                            <SelectContent>
                                {items.length === 0 && (
                                    <div className="px-2 py-1.5 text-sm text-muted-foreground">
                                        No items found
                                    </div>
                                )}

                                {items.map((i) => (
                                    <SelectItem key={i.id} value={i.id}>
                                        {itemLabel(i)}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>

                        {state.fieldErrors?.itemId && (
                            <p className="text-sm text-destructive">
                                {state.fieldErrors.itemId[0]}
                            </p>
                        )}
                    </div>

                    {/* Current stock */}
                    {selectedItem && (
                        <div className="rounded-md border border-border bg-muted/30 px-4 py-3">
                            <p className="text-sm text-muted-foreground">
                                Current stock
                            </p>
                            <p className="mt-1 font-medium">
                                {selectedItem.currentStock} {selectedItem.unit}
                            </p>
                        </div>
                    )}

                    {/* Quantity */}
                    <div className="space-y-2">
                        <Label htmlFor="quantity">
                            Quantity used
                            {selectedItem ? ` (${selectedItem.unit})` : ""}
                        </Label>

                        <Input
                            id="quantity"
                            name="quantity"
                            type="number"
                            step="0.001"
                            min="0.001"
                            placeholder="0"
                            value={quantity}
                            onChange={(e) => setQuantity(e.target.value)}
                            required
                        />

                        {state.fieldErrors?.quantity && (
                            <p className="text-sm text-destructive">
                                {state.fieldErrors.quantity[0]}
                            </p>
                        )}

                        {selectedItem && quantityNumber > 0 && (
                            <p className="text-sm text-muted-foreground">
                                {selectedItem.unitCost === null
                                    ? "Estimated cost: no price yet. This item has not been bought, so it has no cost."
                                    : `Estimated cost: Rs. ${money.format(
                                        Math.round(
                                            quantityNumber *
                                            selectedItem.unitCost *
                                            100
                                        ) / 100
                                    )}`}
                            </p>
                        )}
                    </div>

                    {/* Note */}
                    <div className="space-y-2">
                        <Label htmlFor="note">Used for</Label>

                        <Textarea
                            id="note"
                            name="note"
                            placeholder="e.g. Kitchen, staff tea, cleaning"
                            value={note}
                            onChange={(e) => setNote(e.target.value)}
                            required
                        />

                        {state.fieldErrors?.note && (
                            <p className="text-sm text-destructive">
                                {state.fieldErrors.note[0]}
                            </p>
                        )}
                    </div>

                    {/* General error */}
                    {state.error && (
                        <div
                            role="alert"
                            className="rounded-md border border-destructive/50 bg-destructive/10 px-4 py-3 text-sm text-destructive"
                        >
                            {state.error}
                        </div>
                    )}

                    {/* Actions */}
                    <div className="flex items-center justify-end gap-3 border-t pt-6">
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => window.history.back()}
                        >
                            Cancel
                        </Button>

                        <Button type="submit" disabled={pending}>
                            {pending ? "Saving..." : "Record Usage"}
                        </Button>
                    </div>
                </form>
            </CardContent>
        </Card>
    );
}