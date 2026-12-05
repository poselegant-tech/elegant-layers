import "server-only";

import { prisma } from "@/lib/prisma";
import type { ReportPeriod } from "@/lib/reports";

export type CakeOrderStatusKey =
    | "PENDING"
    | "IN_PROGRESS"
    | "READY"
    | "COLLECTED"
    | "CANCELLED";

export type DiscardReasonKey =
    | "EXPIRED"
    | "NOT_COLLECTED"
    | "DAMAGED"
    | "OTHER";

const OPEN_STATUSES: CakeOrderStatusKey[] = [
    "PENDING",
    "IN_PROGRESS",
    "READY",
];

const round2 = (n: number) => Math.round(n * 100) / 100;

export type CakeOrderReportRow = {
    id: string;
    pickupDate: Date;
    pickupTime: string;
    cakeName: string;
    customerName: string;
    status: CakeOrderStatusKey;
    isComplimentary: boolean;
    /** Cake price after discount; null if no price was set. */
    price: number | null;
    delivery: number;
    /** Cake price after discount plus delivery; null if no price was set. */
    total: number | null;
    advance: number;
    /** Collected orders: what was paid when the cake was collected. */
    paidAtCollection: number;
    /** Open orders: still to be paid. Null if no price was set. */
    unpaid: number | null;
    /** Cancelled orders: what was decided about the advance. */
    advanceOutcome: "KEPT" | "REFUNDED" | null;
    discarded: boolean;
    discardReason: DiscardReasonKey | null;
};

export type CakeOrderReportSummary = {
    orderCount: number;
    counts: Record<CakeOrderStatusKey, number>;
    /** Total to pay on orders that are not cancelled (and have a price). */
    totalValue: number;
    /** Advances taken on every listed order, including cancelled ones. */
    advancesReceived: number;
    paidAtCollection: number;
    /** Still owed on open orders. */
    unpaid: number;
    keptAdvances: { amount: number; count: number };
    refundedAdvances: { amount: number; count: number };
    /** Cancelled orders whose advance is not yet decided. */
    undecidedAdvances: { amount: number; count: number };
    /** Orders that are not cancelled and have no price set. */
    noPriceCount: number;
    discardedCount: number;
};

export type CakeOrderReportResult = {
    period: ReportPeriod;
    rows: CakeOrderReportRow[];
    summary: CakeOrderReportSummary;
};

/** Pure calculation, kept separate from the query so it is easy to test. */
export function summariseCakeOrders(
    rows: CakeOrderReportRow[]
): CakeOrderReportSummary {
    const summary: CakeOrderReportSummary = {
        orderCount: rows.length,
        counts: {
            PENDING: 0,
            IN_PROGRESS: 0,
            READY: 0,
            COLLECTED: 0,
            CANCELLED: 0,
        },
        totalValue: 0,
        advancesReceived: 0,
        paidAtCollection: 0,
        unpaid: 0,
        keptAdvances: { amount: 0, count: 0 },
        refundedAdvances: { amount: 0, count: 0 },
        undecidedAdvances: { amount: 0, count: 0 },
        noPriceCount: 0,
        discardedCount: 0,
    };

    for (const r of rows) {
        summary.counts[r.status] += 1;
        summary.advancesReceived += r.advance;
        summary.paidAtCollection += r.paidAtCollection;

        if (r.discarded) summary.discardedCount += 1;

        if (r.status === "CANCELLED") {
            if (r.advance > 0) {
                const bucket =
                    r.advanceOutcome === "KEPT"
                        ? summary.keptAdvances
                        : r.advanceOutcome === "REFUNDED"
                            ? summary.refundedAdvances
                            : summary.undecidedAdvances;
                bucket.amount += r.advance;
                bucket.count += 1;
            }
            continue;
        }

        if (r.total === null) {
            summary.noPriceCount += 1;
            continue;
        }

        summary.totalValue += r.total;
        if (r.unpaid !== null) summary.unpaid += r.unpaid;
    }

    summary.totalValue = round2(summary.totalValue);
    summary.advancesReceived = round2(summary.advancesReceived);
    summary.paidAtCollection = round2(summary.paidAtCollection);
    summary.unpaid = round2(summary.unpaid);
    summary.keptAdvances.amount = round2(summary.keptAdvances.amount);
    summary.refundedAdvances.amount = round2(summary.refundedAdvances.amount);
    summary.undecidedAdvances.amount = round2(
        summary.undecidedAdvances.amount
    );

    return summary;
}

/**
 * Every cake order whose pickup date falls in the period, in any status.
 *
 * pickupDate is stored as UTC midnight of the date that was entered, so the
 * period is matched against UTC day boundaries (not Colombo ones).
 */
export async function getCakeOrderReport(
    period: ReportPeriod
): Promise<CakeOrderReportResult> {
    const orders = await prisma.cakeOrder.findMany({
        where: {
            pickupDate: {
                gte: new Date(`${period.from}T00:00:00.000Z`),
                lte: new Date(`${period.to}T23:59:59.999Z`),
            },
        },
        select: {
            id: true,
            pickupDate: true,
            pickupTime: true,
            cakeName: true,
            status: true,
            isComplimentary: true,
            price: true,
            deliveryCharge: true,
            advancePaid: true,
            advanceOutcome: true,
            cakeDiscardedAt: true,
            cakeDiscardReason: true,
            customer: { select: { name: true } },
        },
        orderBy: [{ pickupDate: "asc" }, { pickupTime: "asc" }, { id: "asc" }],
    });

    const rows: CakeOrderReportRow[] = orders.map((o) => {
        const price = o.price?.toNumber() ?? null;
        const delivery = o.deliveryCharge.toNumber();
        const total = price === null ? null : round2(price + delivery);
        const advance = o.advancePaid?.toNumber() ?? 0;
        const isOpen = OPEN_STATUSES.includes(o.status);

        return {
            id: o.id,
            pickupDate: o.pickupDate,
            pickupTime: o.pickupTime,
            cakeName: o.cakeName,
            customerName: o.customer.name,
            status: o.status,
            isComplimentary: o.isComplimentary,
            price,
            delivery,
            total,
            advance,
            paidAtCollection:
                o.status === "COLLECTED" && total !== null
                    ? round2(total - advance)
                    : 0,
            unpaid: isOpen
                ? total === null
                    ? null
                    : round2(total - advance)
                : 0,
            advanceOutcome: o.advanceOutcome,
            discarded: o.cakeDiscardedAt !== null,
            discardReason: o.cakeDiscardReason,
        };
    });

    return { period, rows, summary: summariseCakeOrders(rows) };
}