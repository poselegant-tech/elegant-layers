import Link from "next/link";

import { formatDate } from "@/lib/format";
import {
    getCakeOrderReport,
    type CakeOrderStatusKey,
} from "@/lib/cake-order-report";
import type { ReportPeriod } from "@/lib/reports";
import { WASTE_REASON_OPTIONS } from "@/lib/validations/inventory-waste";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/components/ui/table";

const money = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
});

function rs(n: number) {
    return `Rs. ${money.format(n)}`;
}

const STATUS_LABEL: Record<CakeOrderStatusKey, string> = {
    PENDING: "Pending",
    IN_PROGRESS: "In Progress",
    READY: "Ready",
    COLLECTED: "Collected",
    CANCELLED: "Cancelled",
};

const STATUS_ORDER: CakeOrderStatusKey[] = [
    "PENDING",
    "IN_PROGRESS",
    "READY",
    "COLLECTED",
    "CANCELLED",
];

function Line({
    label,
    value,
    strong = false,
    muted = false,
}: {
    label: string;
    value: string;
    strong?: boolean;
    muted?: boolean;
}) {
    return (
        <div
            className={cn(
                "flex items-baseline justify-between gap-4 py-1.5",
                strong && "font-semibold",
                muted && "text-sm text-muted-foreground"
            )}
        >
            <span>{label}</span>
            <span className="tabular-nums">{value}</span>
        </div>
    );
}

export async function CakeOrdersReport({ period }: { period: ReportPeriod }) {
    const { rows, summary: s } = await getCakeOrderReport(period);

    const countsText = STATUS_ORDER.filter((k) => s.counts[k] > 0)
        .map((k) => `${s.counts[k]} ${STATUS_LABEL[k].toLowerCase()}`)
        .join(", ");

    return (
        <div className="space-y-6">
            <Card className="max-w-full p-6">
                <p className="pb-1 text-sm text-muted-foreground">
                    Cake orders with a pickup date from{" "}
                    {formatDate(new Date(`${period.from}T00:00:00Z`))} to{" "}
                    {formatDate(new Date(`${period.to}T00:00:00Z`))}
                </p>
                <p className="pb-2 font-medium">
                    {s.orderCount === 0
                        ? "No cake orders in this period."
                        : `${s.orderCount} order${s.orderCount === 1 ? "" : "s"
                        }: ${countsText}`}
                </p>

                {s.orderCount > 0 && (
                    <>
                        <div className="border-t pt-2">
                            <Line
                                label="Total value (not cancelled)"
                                value={rs(s.totalValue)}
                            />
                            <Line
                                label="Advances received"
                                value={rs(s.advancesReceived)}
                            />
                            <Line
                                label="Paid when collected"
                                value={rs(s.paidAtCollection)}
                            />
                            <div className="border-t">
                                <Line
                                    label="Unpaid (open orders)"
                                    value={rs(s.unpaid)}
                                    strong
                                />
                            </div>
                        </div>

                        {(s.keptAdvances.count > 0 ||
                            s.refundedAdvances.count > 0 ||
                            s.undecidedAdvances.count > 0) && (
                                <div className="mt-2 border-t pt-2">
                                    <p className="pt-1 text-sm font-medium uppercase tracking-wide text-muted-foreground">
                                        Cancelled orders: advances
                                    </p>
                                    {s.keptAdvances.count > 0 && (
                                        <Line
                                            label={`Kept (${s.keptAdvances.count})`}
                                            value={rs(s.keptAdvances.amount)}
                                        />
                                    )}
                                    {s.refundedAdvances.count > 0 && (
                                        <Line
                                            label={`Refunded (${s.refundedAdvances.count})`}
                                            value={rs(s.refundedAdvances.amount)}
                                        />
                                    )}
                                    {s.undecidedAdvances.count > 0 && (
                                        <Line
                                            label={`Not decided yet (${s.undecidedAdvances.count})`}
                                            value={rs(s.undecidedAdvances.amount)}
                                        />
                                    )}
                                </div>
                            )}
                    </>
                )}
            </Card>

            {s.noPriceCount > 0 && (
                <div className="max-w-full rounded-md border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
                    {s.noPriceCount} order{s.noPriceCount === 1 ? " has" : "s have"}{" "}
                    no price set, so {s.noPriceCount === 1 ? "it is" : "they are"}{" "}
                    left out of the total value and the unpaid amount.
                </div>
            )}

            {rows.length > 0 && (
                <div className="w-full overflow-x-auto rounded-md">
                    <Table className="w-full table-fixed border border-border text-sm">
                        <TableHeader className="bg-muted">
                            <TableRow>
                                <TableHead className="px-4 py-2.5 font-medium">
                                    Pickup
                                </TableHead>
                                <TableHead className="px-4 py-2.5 font-medium">
                                    Cake
                                </TableHead>
                                <TableHead className="px-4 py-2.5 font-medium">
                                    Status
                                </TableHead>
                                <TableHead className="px-4 py-2.5 text-right font-medium">
                                    Total to pay
                                </TableHead>
                                <TableHead className="px-4 py-2.5 text-right font-medium">
                                    Advance
                                </TableHead>
                                <TableHead className="px-4 py-2.5 text-right font-medium">
                                    Paid when collected
                                </TableHead>
                                <TableHead className="px-4 py-2.5 text-right font-medium">
                                    Unpaid
                                </TableHead>
                                <TableHead className="px-4 py-2.5 font-medium">
                                    Note
                                </TableHead>
                                <TableHead className="px-4 py-2.5 text-right font-medium">
                                    Action
                                </TableHead>
                            </TableRow>
                        </TableHeader>

                        <TableBody className="divide-y divide-border bg-muted/20">
                            {rows.map((row) => {
                                const notes: string[] = [];
                                if (row.isComplimentary) notes.push("Complimentary");
                                if (row.delivery > 0)
                                    notes.push(`Delivery ${rs(row.delivery)}`);
                                if (row.status === "CANCELLED" && row.advance > 0) {
                                    notes.push(
                                        row.advanceOutcome === "KEPT"
                                            ? "Advance kept"
                                            : row.advanceOutcome === "REFUNDED"
                                                ? "Advance refunded"
                                                : "Advance not decided"
                                    );
                                }
                                if (row.discarded) {
                                    const reason = WASTE_REASON_OPTIONS.find(
                                        (o) => o.value === row.discardReason
                                    )?.label;
                                    notes.push(
                                        reason ? `Discarded (${reason})` : "Discarded"
                                    );
                                }

                                return (
                                    <TableRow key={row.id}>
                                        <TableCell className="whitespace-nowrap">
                                            {formatDate(row.pickupDate)}
                                        </TableCell>
                                        <TableCell>
                                            <span className="font-medium">
                                                {row.cakeName}
                                            </span>
                                        </TableCell>
                                        <TableCell>
                                            {STATUS_LABEL[row.status]}
                                        </TableCell>
                                        <TableCell className="text-right tabular-nums">
                                            {row.total !== null
                                                ? rs(row.total)
                                                : "No price"}
                                        </TableCell>
                                        <TableCell className="text-right tabular-nums">
                                            {row.advance > 0 ? rs(row.advance) : "—"}
                                        </TableCell>
                                        <TableCell className="text-right tabular-nums">
                                            {row.status === "COLLECTED" &&
                                                row.paidAtCollection > 0
                                                ? rs(row.paidAtCollection)
                                                : "—"}
                                        </TableCell>
                                        <TableCell className="text-right tabular-nums">
                                            {row.unpaid === null
                                                ? "—"
                                                : row.unpaid > 0
                                                    ? rs(row.unpaid)
                                                    : "—"}
                                        </TableCell>
                                        <TableCell className="max-w-[180px] whitespace-normal break-words text-xs text-muted-foreground">
                                            {notes.length > 0 ? notes.join(" / ") : "—"}
                                        </TableCell>
                                        <TableCell className="text-right">
                                            <Button
                                                variant="ghost"
                                                size="sm"
                                                nativeButton={false}
                                                render={
                                                    <Link href={`/cake-orders/${row.id}`} />
                                                }
                                            >
                                                View
                                            </Button>
                                        </TableCell>
                                    </TableRow>
                                );
                            })}
                        </TableBody>
                    </Table>
                </div>
            )}

            <p className="text-sm text-muted-foreground">
                This report groups orders by pickup date. The Income page counts
                money on the day it was received, so the two will not always
                show the same totals for a month. Total to pay is the cake price
                after discount plus any delivery charge. It opens on the
                whole current month, including cakes due later.
            </p>
        </div>
    );
}