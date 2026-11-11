import { relations } from "drizzle-orm";
import {
  approvals,
  deliveries,
  invoiceLines,
  invoices,
  items,
  matches,
  menuItems,
  outlets,
  poLines,
  posOrderItems,
  posOrders,
  purchaseOrders,
  recipeLines,
  recipes,
  stockLevels,
  supplierItems,
  supplierMessages,
  supplierPriceHistory,
  suppliers,
  transfers,
  wasteLogs,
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

export const menuItemsRelations = relations(menuItems, ({ one, many }) => ({
  outlet: one(outlets, { fields: [menuItems.outletId], references: [outlets.id] }),
  recipes: many(recipes),
}));

export const recipesRelations = relations(recipes, ({ one, many }) => ({
  menuItem: one(menuItems, { fields: [recipes.menuItemId], references: [menuItems.id] }),
  lines: many(recipeLines),
}));

export const recipeLinesRelations = relations(recipeLines, ({ one }) => ({
  recipe: one(recipes, { fields: [recipeLines.recipeId], references: [recipes.id] }),
  item: one(items, { fields: [recipeLines.itemId], references: [items.id] }),
}));

export const posOrdersRelations = relations(posOrders, ({ one, many }) => ({
  outlet: one(outlets, { fields: [posOrders.outletId], references: [outlets.id] }),
  items: many(posOrderItems),
}));

export const posOrderItemsRelations = relations(posOrderItems, ({ one }) => ({
  order: one(posOrders, { fields: [posOrderItems.posOrderId], references: [posOrders.id] }),
  menuItem: one(menuItems, { fields: [posOrderItems.menuItemId], references: [menuItems.id] }),
}));

export const wasteLogsRelations = relations(wasteLogs, ({ one }) => ({
  outlet: one(outlets, { fields: [wasteLogs.outletId], references: [outlets.id] }),
  item: one(items, { fields: [wasteLogs.itemId], references: [items.id] }),
}));

export const transfersRelations = relations(transfers, ({ one }) => ({
  item: one(items, { fields: [transfers.itemId], references: [items.id] }),
  fromOutlet: one(outlets, {
    fields: [transfers.fromOutletId],
    references: [outlets.id],
    relationName: "transferFrom",
  }),
  toOutlet: one(outlets, {
    fields: [transfers.toOutletId],
    references: [outlets.id],
    relationName: "transferTo",
  }),
}));

export const supplierPriceHistoryRelations = relations(supplierPriceHistory, ({ one }) => ({
  supplierItem: one(supplierItems, {
    fields: [supplierPriceHistory.supplierItemId],
    references: [supplierItems.id],
  }),
}));
