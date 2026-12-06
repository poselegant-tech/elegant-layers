import { z } from "zod";

export const inventoryUsageSchema = z.object({
    itemId: z.string().min(1, "Select an item"),
    quantity: z.coerce
        .number({ message: "Quantity is required" })
        .positive("Quantity must be greater than 0"),
    note: z
        .string()
        .trim()
        .min(1, "Say what it was used for, for example Kitchen")
        .max(500),
});

export type InventoryUsageInput = z.infer<typeof inventoryUsageSchema>;