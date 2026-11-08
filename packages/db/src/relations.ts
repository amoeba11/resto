import { relations } from "drizzle-orm";
import {
  approvals,
  deliveries,
  invoiceLines,
  invoices,
  items,
  matches,
  outlets,
  poLines,
  purchaseOrders,
  stockLevels,
  supplierItems,
  supplierMessages,
  suppliers,
} from "./schema";

export const purchaseOrdersRelations = relations(purchaseOrders, ({ one, many }) => ({
  supplier: one(suppliers, { fields: [purchaseOrders.supplierId], references: [suppliers.id] }),
  outlet: one(outlets, { fields: [purchaseOrders.outletId], references: [outlets.id] }),
  lines: many(poLines),
  deliveries: many(deliveries),
  messages: many(supplierMessages),
  invoices: many(invoices),
}));

export const poLinesRelations = relations(poLines, ({ one }) => ({
  order: one(purchaseOrders, { fields: [poLines.poId], references: [purchaseOrders.id] }),
  item: one(items, { fields: [poLines.itemId], references: [items.id] }),
}));

export const deliveriesRelations = relations(deliveries, ({ one }) => ({
  order: one(purchaseOrders, { fields: [deliveries.poId], references: [purchaseOrders.id] }),
}));

export const supplierMessagesRelations = relations(supplierMessages, ({ one }) => ({
  supplier: one(suppliers, { fields: [supplierMessages.supplierId], references: [suppliers.id] }),
  order: one(purchaseOrders, { fields: [supplierMessages.poId], references: [purchaseOrders.id] }),
}));

export const suppliersRelations = relations(suppliers, ({ many }) => ({
  items: many(supplierItems),
  orders: many(purchaseOrders),
}));

export const supplierItemsRelations = relations(supplierItems, ({ one }) => ({
  supplier: one(suppliers, { fields: [supplierItems.supplierId], references: [suppliers.id] }),
  item: one(items, { fields: [supplierItems.itemId], references: [items.id] }),
}));

export const stockLevelsRelations = relations(stockLevels, ({ one }) => ({
  item: one(items, { fields: [stockLevels.itemId], references: [items.id] }),
  outlet: one(outlets, { fields: [stockLevels.outletId], references: [outlets.id] }),
}));

export const invoicesRelations = relations(invoices, ({ one, many }) => ({
  supplier: one(suppliers, { fields: [invoices.supplierId], references: [suppliers.id] }),
  order: one(purchaseOrders, { fields: [invoices.poId], references: [purchaseOrders.id] }),
  lines: many(invoiceLines),
  matches: many(matches),
}));

export const invoiceLinesRelations = relations(invoiceLines, ({ one }) => ({
  invoice: one(invoices, { fields: [invoiceLines.invoiceId], references: [invoices.id] }),
}));

export const matchesRelations = relations(matches, ({ one }) => ({
  invoice: one(invoices, { fields: [matches.invoiceId], references: [invoices.id] }),
}));

export const approvalsRelations = relations(approvals, ({ one }) => ({
  outlet: one(outlets, { fields: [approvals.outletId], references: [outlets.id] }),
}));
