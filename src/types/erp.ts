import { Timestamp } from 'firebase/firestore';

export type ModuleId =
  | 'dashboard'
  | 'purchase'
  | 'gate'
  | 'store'
  | 'sales'
  | 'production'
  | 'accounts'
  | 'hr'
  | 'projects'
  | 'masters'
  | 'admin';

export type PurchaseStage =
  | 'indent'
  | 'po'
  | 'gate_in'
  | 'qc'
  | 'grn'
  | 'vendor_bill'
  | 'payment';

export type SalesStage =
  | 'lead'
  | 'quotation'
  | 'so'
  | 'dispatch'
  | 'invoice'
  | 'gate_out'
  | 'receipt';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: 'user' | 'manager' | 'storekeeper' | 'accountant' | 'hr' | 'gate_security';
  department: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Workspace {
  id?: string;
  companyName: string;
  gstin: string;
  state: string;
  financialYear: string;
  businessType: 'manufacturing' | 'trading' | 'both';
  address: string;
  ownerId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Item {
  id: string;
  sku: string;
  name: string;
  category: 'raw' | 'finished' | 'trading' | 'consumable';
  hsnCode: string;
  gstRate: number;
  unit: string;
  stockQty: number;
  minStock: number;
  unitCost: number;
  sellingPrice: number;
  batchNo: string;
  ownerId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Party {
  id: string;
  partyType: 'vendor' | 'customer';
  name: string;
  gstin: string;
  state: string;
  phone: string;
  email: string;
  address: string;
  paymentTermsDays: number;
  ownerId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface PurchaseDoc {
  id: string;
  docNo: string;
  flowStage: PurchaseStage;
  parentDocId: string;
  itemId: string;
  itemName: string;
  hsnCode: string;
  unit: string;
  qty: number;
  acceptedQty: number;
  rejectedQty: number;
  unitPrice: number;
  gstRate: number;
  taxableAmount: number;
  gstAmount: number;
  tdsRate: number;
  tdsAmount: number;
  totalAmount: number;
  partyId: string;
  partyName: string;
  partyState: string;
  vehicleNo: string;
  gatePassNo: string;
  batchNo: string;
  status: 'draft' | 'pending' | 'approved' | 'accepted' | 'rejected' | 'completed' | 'paid';
  dueDate: string;
  notes: string;
  ownerId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface SalesDoc {
  id: string;
  docNo: string;
  flowStage: SalesStage;
  parentDocId: string;
  itemId: string;
  itemName: string;
  hsnCode: string;
  unit: string;
  qty: number;
  unitPrice: number;
  gstRate: number;
  taxableAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  totalAmount: number;
  partyId: string;
  partyName: string;
  partyState: string;
  vehicleNo: string;
  challanNo: string;
  gatePassNo: string;
  status: 'open' | 'approved' | 'dispatched' | 'invoiced' | 'completed' | 'received';
  dueDate: string;
  notes: string;
  ownerId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface GateEntry {
  id: string;
  entryNo: string;
  direction: 'inward' | 'outward' | 'visitor';
  passType: 'returnable' | 'non_returnable' | 'visitor';
  vehicleNo: string;
  driverName: string;
  partyName: string;
  itemSummary: string;
  qtySummary: string;
  refDocNo: string;
  purpose: string;
  status: 'open' | 'returned' | 'closed';
  ownerId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface WorkOrder {
  id: string;
  woNo: string;
  finishedItemId: string;
  finishedItemName: string;
  rawItemId: string;
  rawItemName: string;
  qtyPerUnit: number;
  plannedQty: number;
  producedQty: number;
  status: 'planned' | 'in_progress' | 'completed';
  notes: string;
  ownerId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface LedgerEntry {
  id: string;
  voucherNo: string;
  voucherDate: string;
  voucherType: 'purchase' | 'sales' | 'payment' | 'receipt' | 'journal' | 'payroll';
  accountHead: string;
  partyName: string;
  debit: number;
  credit: number;
  gstType: 'cgst_sgst' | 'igst' | 'none';
  taxableValue: number;
  gstAmount: number;
  tdsAmount: number;
  refDocId: string;
  narration: string;
  ownerId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Employee {
  id: string;
  empCode: string;
  name: string;
  department: string;
  designation: string;
  basicSalary: number;
  hra: number;
  pfApplicable: boolean;
  esiApplicable: boolean;
  daysInMonth: number;
  daysPresent: number;
  leaveDays: number;
  status: 'active' | 'inactive';
  ownerId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Project {
  id: string;
  code: string;
  name: string;
  clientName: string;
  assignedTo: string;
  deadline: string;
  budget: number;
  spentCost: number;
  status: 'planning' | 'active' | 'on_hold' | 'completed';
  notes: string;
  ownerId: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AuditLog {
  id: string;
  action: string;
  module: string;
  docNo: string;
  summary: string;
  actorEmail: string;
  ownerId: string;
  createdAt?: Timestamp;
}

export interface ERPDataState {
  workspace: Workspace | null;
  items: Item[];
  parties: Party[];
  purchaseDocs: PurchaseDoc[];
  salesDocs: SalesDoc[];
  gateEntries: GateEntry[];
  workOrders: WorkOrder[];
  ledgerEntries: LedgerEntry[];
  employees: Employee[];
  projects: Project[];
  auditLogs: AuditLog[];
}
