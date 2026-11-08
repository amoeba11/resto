/**
 * Accounting: posting matched supplier bills (spec 5.7).
 *
 * QuickBooks Online and Xero both need an OAuth connection per restaurant, which arrives with
 * the Integrations page. Until then bills go to a mock ledger that behaves the same way.
 */
import type { AccountingSystem, BillToPost } from "@resto/shared";

export class MockAccounting implements AccountingSystem {
  readonly provider = "mock-quickbooks";
  readonly bills: (BillToPost & { externalId: string; at: Date })[] = [];

  async postBill(bill: BillToPost): Promise<{ externalId: string }> {
    const externalId = `mock_bill_${this.bills.length + 1}`;
    this.bills.push({ ...bill, externalId, at: new Date() });
    return { externalId };
  }
}
