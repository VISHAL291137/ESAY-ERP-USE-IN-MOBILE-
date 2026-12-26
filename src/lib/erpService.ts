import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  limit,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { db, auth, handleFirestoreError, OperationType } from './firebase';
import {
  ERPDataState,
  Workspace,
  Item,
  Party,
  PurchaseDoc,
  SalesDoc,
  GateEntry,
  WorkOrder,
  LedgerEntry,
  Employee,
  Project,
  AuditLog,
  UserProfile,
} from '../types/erp';
import { sanitizeString, safeNonNegNumber, todayISO, addDaysISO, makeDocNo } from './formatters';

function getUid(): string {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('User must be signed in.');
  return uid;
}

export async function ensureUserProfile(): Promise<UserProfile> {
  const user = auth.currentUser;
  if (!user) throw new Error('No authenticated user.');
  const ref = doc(db, 'users', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
    const profile: UserProfile = {
      uid: user.uid,
      email: sanitizeString(user.email || 'user@company.in', 160),
      displayName: sanitizeString(user.displayName || 'ERP User', 120),
      role: 'manager',
      department: 'Management',
    };
    await setDoc(ref, {
      ...profile,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return profile;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
  }
}

export async function fetchAllERPData(): Promise<ERPDataState> {
  const uid = getUid();
  const fetchCol = async <T,>(name: string): Promise<T[]> => {
    try {
      const q = query(collection(db, name), where('ownerId', '==', uid), limit(100));
      const snap = await getDocs(q);
      return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<T, 'id'>) }) as T);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, name);
    }
  };

  let workspace: Workspace | null = null;
  try {
    const wsRef = doc(db, 'workspaces', uid);
    const wsSnap = await getDoc(wsRef);
    if (wsSnap.exists()) {
      workspace = { id: wsSnap.id, ...(wsSnap.data() as Omit<Workspace, 'id'>) };
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `workspaces/${uid}`);
  }

  const [
    items,
    parties,
    purchaseDocs,
    salesDocs,
    gateEntries,
    workOrders,
    ledgerEntries,
    employees,
    projects,
    auditLogs,
  ] = await Promise.all([
    fetchCol<Item>('items'),
    fetchCol<Party>('parties'),
    fetchCol<PurchaseDoc>('purchaseDocs'),
    fetchCol<SalesDoc>('salesDocs'),
    fetchCol<GateEntry>('gateEntries'),
    fetchCol<WorkOrder>('workOrders'),
    fetchCol<LedgerEntry>('ledgerEntries'),
    fetchCol<Employee>('employees'),
    fetchCol<Project>('projects'),
    fetchCol<AuditLog>('auditLogs'),
  ]);

  const byCreatedDesc = <T extends { createdAt?: { toMillis?: () => number } }>(arr: T[]) =>
    arr.slice().sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));

  return {
    workspace,
    items: byCreatedDesc(items),
    parties: byCreatedDesc(parties),
    purchaseDocs: byCreatedDesc(purchaseDocs),
    salesDocs: byCreatedDesc(salesDocs),
    gateEntries: byCreatedDesc(gateEntries),
    workOrders: byCreatedDesc(workOrders),
    ledgerEntries: byCreatedDesc(ledgerEntries),
    employees: byCreatedDesc(employees),
    projects: byCreatedDesc(projects),
    auditLogs: byCreatedDesc(auditLogs),
  };
}

export async function logAudit(module: string, action: string, docNo: string, summary: string) {
  const user = auth.currentUser;
  if (!user) return;
  try {
    await addDoc(collection(db, 'auditLogs'), {
      action: sanitizeString(action, 60),
      module: sanitizeString(module, 40),
      docNo: sanitizeString(docNo, 40),
      summary: sanitizeString(summary, 240),
      actorEmail: sanitizeString(user.email || '', 160),
      ownerId: user.uid,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'auditLogs');
  }
}

export async function saveWorkspace(input: Omit<Workspace, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>, exists: boolean) {
  const uid = getUid();
  const ref = doc(db, 'workspaces', uid);
  const clean = {
    companyName: sanitizeString(input.companyName, 140),
    gstin: sanitizeString(input.gstin.toUpperCase(), 20),
    state: sanitizeString(input.state, 60),
    financialYear: sanitizeString(input.financialYear, 20),
    businessType: input.businessType,
    address: sanitizeString(input.address, 240),
  };
  try {
    if (exists) {
      await updateDoc(ref, { ...clean, updatedAt: serverTimestamp() });
    } else {
      await setDoc(ref, { ...clean, ownerId: uid, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
    }
    await logAudit('Admin', exists ? 'Updated Company Settings' : 'Created Workspace', clean.gstin || 'SETUP', clean.companyName);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `workspaces/${uid}`);
  }
}

export async function createItem(input: Omit<Item, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>): Promise<string> {
  const uid = getUid();
  try {
    const ref = await addDoc(collection(db, 'items'), {
      sku: sanitizeString(input.sku, 40),
      name: sanitizeString(input.name, 120),
      category: input.category,
      hsnCode: sanitizeString(input.hsnCode, 16),
      gstRate: Math.min(28, safeNonNegNumber(input.gstRate)),
      unit: sanitizeString(input.unit, 20),
      stockQty: safeNonNegNumber(input.stockQty),
      minStock: safeNonNegNumber(input.minStock),
      unitCost: safeNonNegNumber(input.unitCost),
      sellingPrice: safeNonNegNumber(input.sellingPrice),
      batchNo: sanitizeString(input.batchNo, 40),
      ownerId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logAudit('Store', 'Added Item', input.sku, `${input.name} (${input.stockQty} ${input.unit})`);
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'items');
  }
}

export async function updateItemStock(itemId: string, newQty: number, batchNo?: string) {
  try {
    const ref = doc(db, 'items', itemId);
    const payload: Record<string, unknown> = {
      stockQty: safeNonNegNumber(newQty),
      updatedAt: serverTimestamp(),
    };
    if (batchNo !== undefined) {
      payload.batchNo = sanitizeString(batchNo, 40);
    }
    await updateDoc(ref, payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `items/${itemId}`);
  }
}

export async function updateItem(itemId: string, input: Omit<Item, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) {
  try {
    await updateDoc(doc(db, 'items', itemId), {
      name: sanitizeString(input.name, 120),
      category: input.category,
      hsnCode: sanitizeString(input.hsnCode, 16),
      gstRate: Math.min(28, safeNonNegNumber(input.gstRate)),
      unit: sanitizeString(input.unit, 20),
      stockQty: safeNonNegNumber(input.stockQty),
      minStock: safeNonNegNumber(input.minStock),
      unitCost: safeNonNegNumber(input.unitCost),
      sellingPrice: safeNonNegNumber(input.sellingPrice),
      batchNo: sanitizeString(input.batchNo, 40),
      updatedAt: serverTimestamp(),
    });
    await logAudit('Store', 'Updated Item', input.sku, input.name);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `items/${itemId}`);
  }
}

export async function deleteDocByPath(colName: string, id: string, moduleName: string, docNo: string) {
  try {
    await deleteDoc(doc(db, colName, id));
    await logAudit(moduleName, 'Deleted Record', docNo, `Removed ${docNo} from ${moduleName}`);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${colName}/${id}`);
  }
}

export async function createParty(input: Omit<Party, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>): Promise<string> {
  const uid = getUid();
  try {
    const ref = await addDoc(collection(db, 'parties'), {
      partyType: input.partyType,
      name: sanitizeString(input.name, 140),
      gstin: sanitizeString(input.gstin.toUpperCase(), 20),
      state: sanitizeString(input.state, 60),
      phone: sanitizeString(input.phone, 24),
      email: sanitizeString(input.email, 120),
      address: sanitizeString(input.address, 240),
      paymentTermsDays: Math.min(365, safeNonNegNumber(input.paymentTermsDays)),
      ownerId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logAudit('Masters', `Added ${input.partyType}`, input.gstin || input.partyType.toUpperCase(), input.name);
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'parties');
  }
}

export async function createPurchaseDoc(input: Omit<PurchaseDoc, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>): Promise<string> {
  const uid = getUid();
  try {
    const ref = await addDoc(collection(db, 'purchaseDocs'), {
      docNo: sanitizeString(input.docNo, 40),
      flowStage: input.flowStage,
      parentDocId: sanitizeString(input.parentDocId, 128),
      itemId: sanitizeString(input.itemId, 128),
      itemName: sanitizeString(input.itemName, 120),
      hsnCode: sanitizeString(input.hsnCode, 16),
      unit: sanitizeString(input.unit, 20),
      qty: safeNonNegNumber(input.qty),
      acceptedQty: safeNonNegNumber(input.acceptedQty),
      rejectedQty: safeNonNegNumber(input.rejectedQty),
      unitPrice: safeNonNegNumber(input.unitPrice),
      gstRate: Math.min(28, safeNonNegNumber(input.gstRate)),
      taxableAmount: safeNonNegNumber(input.taxableAmount),
      gstAmount: safeNonNegNumber(input.gstAmount),
      tdsRate: Math.min(30, safeNonNegNumber(input.tdsRate)),
      tdsAmount: safeNonNegNumber(input.tdsAmount),
      totalAmount: safeNonNegNumber(input.totalAmount),
      partyId: sanitizeString(input.partyId, 128),
      partyName: sanitizeString(input.partyName, 140),
      partyState: sanitizeString(input.partyState, 60),
      vehicleNo: sanitizeString(input.vehicleNo.toUpperCase(), 30),
      gatePassNo: sanitizeString(input.gatePassNo, 40),
      batchNo: sanitizeString(input.batchNo, 40),
      status: input.status,
      dueDate: sanitizeString(input.dueDate, 20),
      notes: sanitizeString(input.notes, 400),
      ownerId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logAudit('Purchase', `Created ${input.flowStage.toUpperCase()}`, input.docNo, `${input.itemName} · ${input.partyName || 'Internal'}`);
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'purchaseDocs');
  }
}

export async function updatePurchaseDocStatus(id: string, status: PurchaseDoc['status'], docNo: string) {
  try {
    await updateDoc(doc(db, 'purchaseDocs', id), {
      status,
      updatedAt: serverTimestamp(),
    });
    await logAudit('Purchase', `Status → ${status}`, docNo, `Updated ${docNo} to ${status}`);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `purchaseDocs/${id}`);
  }
}

export async function createSalesDoc(input: Omit<SalesDoc, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>): Promise<string> {
  const uid = getUid();
  try {
    const ref = await addDoc(collection(db, 'salesDocs'), {
      docNo: sanitizeString(input.docNo, 40),
      flowStage: input.flowStage,
      parentDocId: sanitizeString(input.parentDocId, 128),
      itemId: sanitizeString(input.itemId, 128),
      itemName: sanitizeString(input.itemName, 120),
      hsnCode: sanitizeString(input.hsnCode, 16),
      unit: sanitizeString(input.unit, 20),
      qty: safeNonNegNumber(input.qty),
      unitPrice: safeNonNegNumber(input.unitPrice),
      gstRate: Math.min(28, safeNonNegNumber(input.gstRate)),
      taxableAmount: safeNonNegNumber(input.taxableAmount),
      cgstAmount: safeNonNegNumber(input.cgstAmount),
      sgstAmount: safeNonNegNumber(input.sgstAmount),
      igstAmount: safeNonNegNumber(input.igstAmount),
      totalAmount: safeNonNegNumber(input.totalAmount),
      partyId: sanitizeString(input.partyId, 128),
      partyName: sanitizeString(input.partyName, 140),
      partyState: sanitizeString(input.partyState, 60),
      vehicleNo: sanitizeString(input.vehicleNo.toUpperCase(), 30),
      challanNo: sanitizeString(input.challanNo, 40),
      gatePassNo: sanitizeString(input.gatePassNo, 40),
      status: input.status,
      dueDate: sanitizeString(input.dueDate, 20),
      notes: sanitizeString(input.notes, 400),
      ownerId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logAudit('Sales', `Created ${input.flowStage.toUpperCase()}`, input.docNo, `${input.itemName} · ${input.partyName}`);
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'salesDocs');
  }
}

export async function updateSalesDocStatus(id: string, status: SalesDoc['status'], docNo: string) {
  try {
    await updateDoc(doc(db, 'salesDocs', id), {
      status,
      updatedAt: serverTimestamp(),
    });
    await logAudit('Sales', `Status → ${status}`, docNo, `Updated ${docNo} to ${status}`);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `salesDocs/${id}`);
  }
}

export async function createGateEntry(input: Omit<GateEntry, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>): Promise<string> {
  const uid = getUid();
  try {
    const ref = await addDoc(collection(db, 'gateEntries'), {
      entryNo: sanitizeString(input.entryNo, 40),
      direction: input.direction,
      passType: input.passType,
      vehicleNo: sanitizeString(input.vehicleNo.toUpperCase(), 30),
      driverName: sanitizeString(input.driverName, 80),
      partyName: sanitizeString(input.partyName, 140),
      itemSummary: sanitizeString(input.itemSummary, 160),
      qtySummary: sanitizeString(input.qtySummary, 60),
      refDocNo: sanitizeString(input.refDocNo, 40),
      purpose: sanitizeString(input.purpose, 200),
      status: input.status,
      ownerId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logAudit('Gate Entry', `Logged ${input.direction}`, input.entryNo, `${input.partyName} · ${input.vehicleNo || 'Visitor'}`);
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'gateEntries');
  }
}

export async function updateGateStatus(id: string, status: GateEntry['status'], entryNo: string) {
  try {
    await updateDoc(doc(db, 'gateEntries', id), {
      status,
      updatedAt: serverTimestamp(),
    });
    await logAudit('Gate Entry', `Pass → ${status}`, entryNo, `Marked gate entry ${entryNo} as ${status}`);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `gateEntries/${id}`);
  }
}

export async function createWorkOrder(input: Omit<WorkOrder, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>): Promise<string> {
  const uid = getUid();
  try {
    const ref = await addDoc(collection(db, 'workOrders'), {
      woNo: sanitizeString(input.woNo, 40),
      finishedItemId: sanitizeString(input.finishedItemId, 128),
      finishedItemName: sanitizeString(input.finishedItemName, 120),
      rawItemId: sanitizeString(input.rawItemId, 128),
      rawItemName: sanitizeString(input.rawItemName, 120),
      qtyPerUnit: safeNonNegNumber(input.qtyPerUnit),
      plannedQty: safeNonNegNumber(input.plannedQty),
      producedQty: safeNonNegNumber(input.producedQty),
      status: input.status,
      notes: sanitizeString(input.notes, 300),
      ownerId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logAudit('Production', 'Created Work Order', input.woNo, `${input.finishedItemName} × ${input.plannedQty}`);
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'workOrders');
  }
}

export async function completeWorkOrder(wo: WorkOrder, rawItem: Item | undefined, finishedItem: Item | undefined) {
  try {
    const consumedRaw = Math.round(wo.plannedQty * wo.qtyPerUnit * 100) / 100;
    const batch = writeBatch(db);
    batch.update(doc(db, 'workOrders', wo.id), {
      producedQty: wo.plannedQty,
      status: 'completed',
      updatedAt: serverTimestamp(),
    });
    if (rawItem) {
      batch.update(doc(db, 'items', rawItem.id), {
        stockQty: Math.max(0, Math.round((rawItem.stockQty - consumedRaw) * 100) / 100),
        updatedAt: serverTimestamp(),
      });
    }
    if (finishedItem) {
      batch.update(doc(db, 'items', finishedItem.id), {
        stockQty: Math.round((finishedItem.stockQty + wo.plannedQty) * 100) / 100,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    await logAudit('Production', 'Completed Work Order', wo.woNo, `Produced ${wo.plannedQty} ${finishedItem?.unit || 'units'}, consumed ${consumedRaw} ${rawItem?.name || ''}`);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `workOrders/${wo.id}`);
  }
}

export async function createLedgerEntry(input: Omit<LedgerEntry, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>): Promise<string> {
  const uid = getUid();
  try {
    const ref = await addDoc(collection(db, 'ledgerEntries'), {
      voucherNo: sanitizeString(input.voucherNo, 40),
      voucherDate: sanitizeString(input.voucherDate, 20),
      voucherType: input.voucherType,
      accountHead: sanitizeString(input.accountHead, 80),
      partyName: sanitizeString(input.partyName, 140),
      debit: safeNonNegNumber(input.debit),
      credit: safeNonNegNumber(input.credit),
      gstType: input.gstType,
      taxableValue: safeNonNegNumber(input.taxableValue),
      gstAmount: safeNonNegNumber(input.gstAmount),
      tdsAmount: safeNonNegNumber(input.tdsAmount),
      refDocId: sanitizeString(input.refDocId, 128),
      narration: sanitizeString(input.narration, 240),
      ownerId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logAudit('Accounts', `Posted ${input.voucherType}`, input.voucherNo, input.narration || input.accountHead);
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'ledgerEntries');
  }
}

export async function createEmployee(input: Omit<Employee, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>): Promise<string> {
  const uid = getUid();
  try {
    const ref = await addDoc(collection(db, 'employees'), {
      empCode: sanitizeString(input.empCode, 24),
      name: sanitizeString(input.name, 100),
      department: sanitizeString(input.department, 60),
      designation: sanitizeString(input.designation, 80),
      basicSalary: safeNonNegNumber(input.basicSalary),
      hra: safeNonNegNumber(input.hra),
      pfApplicable: Boolean(input.pfApplicable),
      esiApplicable: Boolean(input.esiApplicable),
      daysInMonth: Math.min(31, Math.max(1, safeNonNegNumber(input.daysInMonth))),
      daysPresent: Math.min(31, safeNonNegNumber(input.daysPresent)),
      leaveDays: Math.min(31, safeNonNegNumber(input.leaveDays)),
      status: input.status,
      ownerId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logAudit('HR', 'Added Employee', input.empCode, `${input.name} · ${input.department}`);
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'employees');
  }
}

export async function updateEmployeeAttendance(id: string, daysPresent: number, leaveDays: number, empCode: string) {
  try {
    await updateDoc(doc(db, 'employees', id), {
      daysPresent: Math.min(31, safeNonNegNumber(daysPresent)),
      leaveDays: Math.min(31, safeNonNegNumber(leaveDays)),
      updatedAt: serverTimestamp(),
    });
    await logAudit('HR', 'Updated Attendance', empCode, `Present: ${daysPresent}, Leave: ${leaveDays}`);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `employees/${id}`);
  }
}

export async function createProject(input: Omit<Project, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>): Promise<string> {
  const uid = getUid();
  try {
    const ref = await addDoc(collection(db, 'projects'), {
      code: sanitizeString(input.code, 32),
      name: sanitizeString(input.name, 120),
      clientName: sanitizeString(input.clientName, 120),
      assignedTo: sanitizeString(input.assignedTo, 100),
      deadline: sanitizeString(input.deadline, 20),
      budget: safeNonNegNumber(input.budget),
      spentCost: safeNonNegNumber(input.spentCost),
      status: input.status,
      notes: sanitizeString(input.notes, 300),
      ownerId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logAudit('Projects', 'Created Project', input.code, input.name);
    return ref.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, 'projects');
  }
}

export async function updateProject(id: string, patch: Partial<Pick<Project, 'status' | 'spentCost' | 'notes'>>, code: string) {
  try {
    await updateDoc(doc(db, 'projects', id), {
      ...patch,
      updatedAt: serverTimestamp(),
    });
    await logAudit('Projects', 'Updated Project', code, `Updated ${code}`);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `projects/${id}`);
  }
}

export async function seedSampleERPData() {
  const uid = getUid();
  const userEmail = auth.currentUser?.email || 'owner@company.in';
  const ts = serverTimestamp();
  const batch = writeBatch(db);

  // Workspace
  batch.set(doc(db, 'workspaces', uid), {
    companyName: 'Shreeji Precision Works Pvt. Ltd.',
    gstin: '27AABCS1429B1Z5',
    state: 'Maharashtra',
    financialYear: '2026-27',
    businessType: 'both',
    address: 'Plot B-14, Bhosari MIDC, Pune, Maharashtra 411026',
    ownerId: uid,
    createdAt: ts,
    updatedAt: ts,
  });

  // Items
  const rawSteelRef = doc(collection(db, 'items'));
  batch.set(rawSteelRef, {
    sku: 'RM-MS-101', name: 'MS Round Bar 40mm (EN8)', category: 'raw', hsnCode: '7214',
    gstRate: 18, unit: 'Kg', stockQty: 420, minStock: 500, unitCost: 78, sellingPrice: 95,
    batchNo: 'B2612-A', ownerId: uid, createdAt: ts, updatedAt: ts,
  });
  const rawAluRef = doc(collection(db, 'items'));
  batch.set(rawAluRef, {
    sku: 'RM-AL-204', name: 'Aluminium Billet 6061-T6', category: 'raw', hsnCode: '7604',
    gstRate: 18, unit: 'Kg', stockQty: 860, minStock: 300, unitCost: 265, sellingPrice: 310,
    batchNo: 'B2612-B', ownerId: uid, createdAt: ts, updatedAt: ts,
  });
  const fgFlangeRef = doc(collection(db, 'items'));
  batch.set(fgFlangeRef, {
    sku: 'FG-FL-500', name: 'CNC Hydraulic Flange 4"', category: 'finished', hsnCode: '7307',
    gstRate: 18, unit: 'Nos', stockQty: 145, minStock: 60, unitCost: 840, sellingPrice: 1450,
    batchNo: 'FG-2612', ownerId: uid, createdAt: ts, updatedAt: ts,
  });
  const trBearingRef = doc(collection(db, 'items'));
  batch.set(trBearingRef, {
    sku: 'TR-BR-6205', name: 'Industrial Ball Bearing 6205-2RS', category: 'trading', hsnCode: '8482',
    gstRate: 18, unit: 'Nos', stockQty: 38, minStock: 80, unitCost: 210, sellingPrice: 340,
    batchNo: 'TR-881', ownerId: uid, createdAt: ts, updatedAt: ts,
  });

  // Parties
  const vendorRef = doc(collection(db, 'parties'));
  batch.set(vendorRef, {
    partyType: 'vendor', name: 'Kalyani Steel Distributors', gstin: '27AAACK4120E1Z2',
    state: 'Maharashtra', phone: '+91 98220 44110', email: 'dispatch@kalyanisteel.example',
    address: 'Chakan Industrial Area, Pune', paymentTermsDays: 30, ownerId: uid, createdAt: ts, updatedAt: ts,
  });
  const customerRef = doc(collection(db, 'parties'));
  batch.set(customerRef, {
    partyType: 'customer', name: 'Apex Automation Gujarat LLP', gstin: '24AAFFA2198K1Z8',
    state: 'Gujarat', phone: '+91 98791 33015', email: 'purchase@apexauto.example',
    address: 'GIDC Vatva, Ahmedabad, Gujarat', paymentTermsDays: 45, ownerId: uid, createdAt: ts, updatedAt: ts,
  });

  // Purchase Chain: Indent + Open PO
  const indRef = doc(collection(db, 'purchaseDocs'));
  batch.set(indRef, {
    docNo: 'IND-2612-1041', flowStage: 'indent', parentDocId: '', itemId: rawSteelRef.id,
    itemName: 'MS Round Bar 40mm (EN8)', hsnCode: '7214', unit: 'Kg', qty: 1000,
    acceptedQty: 0, rejectedQty: 0, unitPrice: 78, gstRate: 18, taxableAmount: 78000,
    gstAmount: 14040, tdsRate: 0, tdsAmount: 0, totalAmount: 92040, partyId: vendorRef.id,
    partyName: 'Kalyani Steel Distributors', partyState: 'Maharashtra', vehicleNo: '',
    gatePassNo: '', batchNo: '', status: 'approved', dueDate: addDaysISO(15),
    notes: 'Replenish below minimum stock level of 500 Kg', ownerId: uid, createdAt: ts, updatedAt: ts,
  });
  const poRef = doc(collection(db, 'purchaseDocs'));
  batch.set(poRef, {
    docNo: 'PO-2612-2044', flowStage: 'po', parentDocId: indRef.id, itemId: rawAluRef.id,
    itemName: 'Aluminium Billet 6061-T6', hsnCode: '7604', unit: 'Kg', qty: 500,
    acceptedQty: 0, rejectedQty: 0, unitPrice: 265, gstRate: 18, taxableAmount: 132500,
    gstAmount: 23850, tdsRate: 0.1, tdsAmount: 132.5, totalAmount: 156217.5, partyId: vendorRef.id,
    partyName: 'Kalyani Steel Distributors', partyState: 'Maharashtra', vehicleNo: '',
    gatePassNo: '', batchNo: 'B2612-C', status: 'approved', dueDate: addDaysISO(30),
    notes: 'Urgent order for Q4 flange batch', ownerId: uid, createdAt: ts, updatedAt: ts,
  });

  // Sales Chain: Quotation + Active Invoice
  const qtRef = doc(collection(db, 'salesDocs'));
  batch.set(qtRef, {
    docNo: 'QT-2612-3012', flowStage: 'quotation', parentDocId: '', itemId: fgFlangeRef.id,
    itemName: 'CNC Hydraulic Flange 4"', hsnCode: '7307', unit: 'Nos', qty: 120,
    unitPrice: 1450, gstRate: 18, taxableAmount: 174000, cgstAmount: 0, sgstAmount: 0,
    igstAmount: 31320, totalAmount: 205320, partyId: customerRef.id,
    partyName: 'Apex Automation Gujarat LLP', partyState: 'Gujarat', vehicleNo: '',
    challanNo: '', gatePassNo: '', status: 'approved', dueDate: addDaysISO(20),
    notes: 'Inter-state supply (IGST 18%)', ownerId: uid, createdAt: ts, updatedAt: ts,
  });
  const invRef = doc(collection(db, 'salesDocs'));
  batch.set(invRef, {
    docNo: 'INV-2612-4088', flowStage: 'invoice', parentDocId: '', itemId: fgFlangeRef.id,
    itemName: 'CNC Hydraulic Flange 4"', hsnCode: '7307', unit: 'Nos', qty: 80,
    unitPrice: 1450, gstRate: 18, taxableAmount: 116000, cgstAmount: 0, sgstAmount: 0,
    igstAmount: 20880, totalAmount: 136880, partyId: customerRef.id,
    partyName: 'Apex Automation Gujarat LLP', partyState: 'Gujarat', vehicleNo: 'MH-12-PQ-4421',
    challanNo: 'DC-2612-881', gatePassNo: 'GP-OUT-210', status: 'invoiced', dueDate: addDaysISO(30),
    notes: 'E-way bill attached at dispatch gate', ownerId: uid, createdAt: ts, updatedAt: ts,
  });

  // Gate Entries
  batch.set(doc(collection(db, 'gateEntries')), {
    entryNo: 'GE-2612-501', direction: 'inward', passType: 'non_returnable',
    vehicleNo: 'MH-14-HG-9021', driverName: 'Ramesh Pawar', partyName: 'Kalyani Steel Distributors',
    itemSummary: 'MS Round Bar 40mm', qtySummary: '600 Kg', refDocNo: 'PO-2612-2044',
    purpose: 'Raw material delivery', status: 'closed', ownerId: uid, createdAt: ts, updatedAt: ts,
  });
  batch.set(doc(collection(db, 'gateEntries')), {
    entryNo: 'GP-RET-118', direction: 'outward', passType: 'returnable',
    vehicleNo: 'MH-12-TR-1102', driverName: 'Santosh Shinde', partyName: 'Deccan Heat Treatment',
    itemSummary: 'Machined Shafts (Job Work)', qtySummary: '45 Nos', refDocNo: 'JW-2612-09',
    purpose: 'Induction hardening returnable job work', status: 'open', ownerId: uid, createdAt: ts, updatedAt: ts,
  });

  // Work Order
  batch.set(doc(collection(db, 'workOrders')), {
    woNo: 'WO-2612-07', finishedItemId: fgFlangeRef.id, finishedItemName: 'CNC Hydraulic Flange 4"',
    rawItemId: rawSteelRef.id, rawItemName: 'MS Round Bar 40mm (EN8)',
    qtyPerUnit: 3.5, plannedQty: 50, producedQty: 0, status: 'in_progress',
    notes: 'Machine Bay 2 — Shift A', ownerId: uid, createdAt: ts, updatedAt: ts,
  });

  // Ledger Entries
  batch.set(doc(collection(db, 'ledgerEntries')), {
    voucherNo: 'INV-2612-4088', voucherDate: todayISO(), voucherType: 'sales',
    accountHead: 'Sales Account', partyName: 'Apex Automation Gujarat LLP',
    debit: 136880, credit: 0, gstType: 'igst', taxableValue: 116000, gstAmount: 20880, tdsAmount: 0,
    refDocId: invRef.id, narration: 'GST Tax Invoice against CNC Hydraulic Flanges',
    ownerId: uid, createdAt: ts, updatedAt: ts,
  });
  batch.set(doc(collection(db, 'ledgerEntries')), {
    voucherNo: 'BILL-2612-109', voucherDate: todayISO(), voucherType: 'purchase',
    accountHead: 'Purchase Account', partyName: 'Kalyani Steel Distributors',
    debit: 0, credit: 92040, gstType: 'cgst_sgst', taxableValue: 78000, gstAmount: 14040, tdsAmount: 78,
    refDocId: poRef.id, narration: 'Raw material procurement with CGST/SGST input',
    ownerId: uid, createdAt: ts, updatedAt: ts,
  });

  // Employees
  batch.set(doc(collection(db, 'employees')), {
    empCode: 'EMP-001', name: 'Rajesh Kulkarni', department: 'Production',
    designation: 'CNC Supervisor', basicSalary: 28000, hra: 11200, pfApplicable: true, esiApplicable: false,
    daysInMonth: 30, daysPresent: 28, leaveDays: 2, status: 'active', ownerId: uid, createdAt: ts, updatedAt: ts,
  });
  batch.set(doc(collection(db, 'employees')), {
    empCode: 'EMP-002', name: 'Priya Deshmukh', department: 'Accounts',
    designation: 'Senior Accountant', basicSalary: 32000, hra: 12800, pfApplicable: true, esiApplicable: false,
    daysInMonth: 30, daysPresent: 30, leaveDays: 0, status: 'active', ownerId: uid, createdAt: ts, updatedAt: ts,
  });
  batch.set(doc(collection(db, 'employees')), {
    empCode: 'EMP-003', name: 'Mahesh Jadhav', department: 'Store & Gate',
    designation: 'Storekeeper', basicSalary: 14000, hra: 5600, pfApplicable: true, esiApplicable: true,
    daysInMonth: 30, daysPresent: 27, leaveDays: 3, status: 'active', ownerId: uid, createdAt: ts, updatedAt: ts,
  });

  // Projects
  batch.set(doc(collection(db, 'projects')), {
    code: 'PRJ-2601', name: 'Hydraulic Manifold Line — Ahmedabad',
    clientName: 'Apex Automation Gujarat LLP', assignedTo: 'Rajesh Kulkarni',
    deadline: addDaysISO(45), budget: 650000, spentCost: 412000, status: 'active',
    notes: 'Phase 2 machining and QC certification in progress', ownerId: uid, createdAt: ts, updatedAt: ts,
  });

  // Audit Log
  batch.set(doc(collection(db, 'auditLogs')), {
    action: 'Loaded Sample ERP Data', module: 'Admin', docNo: makeDocNo('SEED'),
    summary: 'Initialized Shreeji Precision Works demo workspace',
    actorEmail: userEmail, ownerId: uid, createdAt: ts,
  });

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'batch-seed');
  }
}
