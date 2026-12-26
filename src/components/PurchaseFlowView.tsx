import React, { useMemo, useState } from 'react';
import { ArrowRight, Plus, CheckCircle2 } from 'lucide-react';
import { ERPDataState, PurchaseDoc, PurchaseStage } from '../types/erp';
import {
  createPurchaseDoc,
  updatePurchaseDocStatus,
  updateItemStock,
  createGateEntry,
  createLedgerEntry,
} from '../lib/erpService';
import {
  formatINR,
  formatNumber,
  makeDocNo,
  todayISO,
  addDaysISO,
  GST_RATES,
  INDIAN_STATES,
} from '../lib/formatters';
import {
  SectionHeader,
  EmptyState,
  Modal,
  Field,
  inputCls,
  btnPrimaryCls,
  btnSecondaryCls,
  statusTextClass,
  formatLabel,
} from './ui';

const STAGES: { id: PurchaseStage; label: string; prefix: string }[] = [
  { id: 'indent', label: 'Indent', prefix: 'IND' },
  { id: 'po', label: 'PO', prefix: 'PO' },
  { id: 'gate_in', label: 'Gate In', prefix: 'GIN' },
  { id: 'qc', label: 'QC Check', prefix: 'QC' },
  { id: 'grn', label: 'GRN', prefix: 'GRN' },
  { id: 'vendor_bill', label: 'Vendor Bill', prefix: 'BILL' },
  { id: 'payment', label: 'Payment', prefix: 'PAY' },
];

const NEXT_STAGE_MAP: Partial<Record<PurchaseStage, { next: PurchaseStage; label: string }>> = {
  indent: { next: 'po', label: 'Convert to PO' },
  po: { next: 'gate_in', label: 'Record Gate In' },
  gate_in: { next: 'qc', label: 'Run QC Check' },
  qc: { next: 'grn', label: 'Generate GRN' },
  grn: { next: 'vendor_bill', label: 'Post Vendor Bill' },
  vendor_bill: { next: 'payment', label: 'Record Payment' },
};

export function PurchaseFlowView({
  data,
  onRefresh,
}: {
  data: ERPDataState;
  onRefresh: () => Promise<void>;
}) {
  const [activeStage, setActiveStage] = useState<'all' | PurchaseStage>('all');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [sourceDoc, setSourceDoc] = useState<PurchaseDoc | null>(null);
  const [targetStage, setTargetStage] = useState<PurchaseStage>('indent');

  const vendors = useMemo(() => data.parties.filter((p) => p.partyType === 'vendor'), [data.parties]);

  const [form, setForm] = useState({
    itemId: '',
    itemName: '',
    hsnCode: '',
    unit: 'Nos',
    qty: '10',
    acceptedQty: '10',
    rejectedQty: '0',
    unitPrice: '0',
    gstRate: '18',
    tdsRate: '0',
    partyId: '',
    partyName: '',
    partyState: data.workspace?.state || 'Maharashtra',
    vehicleNo: '',
    gatePassNo: '',
    batchNo: '',
    dueDate: addDaysISO(30),
    notes: '',
  });

  const openNewIndent = () => {
    setSourceDoc(null);
    setTargetStage('indent');
    const firstItem = data.items[0];
    const firstVendor = vendors[0];
    setForm({
      itemId: firstItem?.id || '',
      itemName: firstItem?.name || '',
      hsnCode: firstItem?.hsnCode || '',
      unit: firstItem?.unit || 'Nos',
      qty: '10',
      acceptedQty: '10',
      rejectedQty: '0',
      unitPrice: String(firstItem?.unitCost || 0),
      gstRate: String(firstItem?.gstRate ?? 18),
      tdsRate: '0',
      partyId: firstVendor?.id || '',
      partyName: firstVendor?.name || '',
      partyState: firstVendor?.state || data.workspace?.state || 'Maharashtra',
      vehicleNo: '',
      gatePassNo: '',
      batchNo: makeDocNo('B').slice(0, 10),
      dueDate: addDaysISO(30),
      notes: '',
    });
    setModalOpen(true);
  };

  const openAdvanceModal = (doc: PurchaseDoc) => {
    const nextMeta = NEXT_STAGE_MAP[doc.flowStage];
    if (!nextMeta) return;
    setSourceDoc(doc);
    setTargetStage(nextMeta.next);
    const defaultAccepted = doc.flowStage === 'qc' ? doc.acceptedQty : doc.qty;
    setForm({
      itemId: doc.itemId,
      itemName: doc.itemName,
      hsnCode: doc.hsnCode,
      unit: doc.unit,
      qty: String(doc.qty),
      acceptedQty: String(defaultAccepted),
      rejectedQty: String(doc.rejectedQty || 0),
      unitPrice: String(doc.unitPrice),
      gstRate: String(doc.gstRate),
      tdsRate: String(nextMeta.next === 'vendor_bill' ? (doc.tdsRate || 0.1) : doc.tdsRate),
      partyId: doc.partyId,
      partyName: doc.partyName,
      partyState: doc.partyState || data.workspace?.state || 'Maharashtra',
      vehicleNo: doc.vehicleNo,
      gatePassNo: nextMeta.next === 'gate_in' ? makeDocNo('GP-IN') : doc.gatePassNo,
      batchNo: doc.batchNo || makeDocNo('B').slice(0, 10),
      dueDate: doc.dueDate || addDaysISO(30),
      notes: '',
    });
    setModalOpen(true);
  };

  const handleItemChange = (itemId: string) => {
    const item = data.items.find((i) => i.id === itemId);
    if (!item) {
      setForm((f) => ({ ...f, itemId }));
      return;
    }
    setForm((f) => ({
      ...f,
      itemId: item.id,
      itemName: item.name,
      hsnCode: item.hsnCode,
      unit: item.unit,
      unitPrice: String(item.unitCost),
      gstRate: String(item.gstRate),
    }));
  };

  const handleVendorChange = (partyId: string) => {
    const v = vendors.find((p) => p.id === partyId);
    if (!v) return;
    setForm((f) => ({
      ...f,
      partyId: v.id,
      partyName: v.name,
      partyState: v.state,
      dueDate: addDaysISO(v.paymentTermsDays || 30),
    }));
  };

  const stageMeta = STAGES.find((s) => s.id === targetStage)!;
  const qtyNum = Number(form.qty) || 0;
  const acceptedNum = targetStage === 'qc' || targetStage === 'grn' ? (Number(form.acceptedQty) || 0) : qtyNum;
  const rejectedNum = Math.max(0, qtyNum - acceptedNum);
  const priceNum = Number(form.unitPrice) || 0;
  const gstRateNum = Number(form.gstRate) || 0;
  const tdsRateNum = Number(form.tdsRate) || 0;
  const billQty = targetStage === 'grn' || targetStage === 'vendor_bill' || targetStage === 'payment' ? (sourceDoc?.acceptedQty || acceptedNum || qtyNum) : qtyNum;
  const taxable = Math.round(billQty * priceNum * 100) / 100;
  const gstAmount = Math.round(((taxable * gstRateNum) / 100) * 100) / 100;
  const tdsAmount = Math.round(((taxable * tdsRateNum) / 100) * 100) / 100;
  const totalAmount = Math.round((taxable + gstAmount) * 100) / 100;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.itemName.trim()) return;
    setBusy(true);
    setFeedback('');
    try {
      const docNo = makeDocNo(stageMeta.prefix);
      const statusMap: Record<PurchaseStage, PurchaseDoc['status']> = {
        indent: 'approved',
        po: 'approved',
        gate_in: 'completed',
        qc: acceptedNum > 0 ? 'accepted' : 'rejected',
        grn: 'completed',
        vendor_bill: 'pending',
        payment: 'paid',
      };

      const newId = await createPurchaseDoc({
        docNo,
        flowStage: targetStage,
        parentDocId: sourceDoc?.id || '',
        itemId: form.itemId,
        itemName: form.itemName,
        hsnCode: form.hsnCode,
        unit: form.unit,
        qty: qtyNum,
        acceptedQty: targetStage === 'qc' ? acceptedNum : sourceDoc?.acceptedQty || acceptedNum,
        rejectedQty: targetStage === 'qc' ? rejectedNum : sourceDoc?.rejectedQty || 0,
        unitPrice: priceNum,
        gstRate: gstRateNum,
        taxableAmount: taxable,
        gstAmount,
        tdsRate: tdsRateNum,
        tdsAmount,
        totalAmount,
        partyId: form.partyId,
        partyName: form.partyName || 'Unassigned Vendor',
        partyState: form.partyState,
        vehicleNo: form.vehicleNo,
        gatePassNo: form.gatePassNo,
        batchNo: form.batchNo,
        status: statusMap[targetStage],
        dueDate: form.dueDate,
        notes: form.notes,
      });

      // Mark previous stage completed/paid
      if (sourceDoc) {
        const nextParentStatus = targetStage === 'payment' ? 'paid' : 'completed';
        await updatePurchaseDocStatus(sourceDoc.id, nextParentStatus, sourceDoc.docNo);
      }

      // Automatic cross-module actions (zero retyping!)
      if (targetStage === 'gate_in') {
        await createGateEntry({
          entryNo: form.gatePassNo || makeDocNo('GE'),
          direction: 'inward',
          passType: 'non_returnable',
          vehicleNo: form.vehicleNo,
          driverName: 'Vendor Transport',
          partyName: form.partyName || 'Vendor',
          itemSummary: form.itemName,
          qtySummary: `${qtyNum} ${form.unit}`,
          refDocNo: sourceDoc?.docNo || docNo,
          purpose: 'Purchase material inward',
          status: 'closed',
        });
      }

      if (targetStage === 'grn' && form.itemId) {
        const item = data.items.find((i) => i.id === form.itemId);
        if (item) {
          const addQty = acceptedNum > 0 ? acceptedNum : qtyNum;
          await updateItemStock(item.id, item.stockQty + addQty, form.batchNo || item.batchNo);
        }
      }

      if (targetStage === 'vendor_bill') {
        const isIntra =
          (data.workspace?.state || 'Maharashtra').toLowerCase() === form.partyState.toLowerCase();
        await createLedgerEntry({
          voucherNo: docNo,
          voucherDate: todayISO(),
          voucherType: 'purchase',
          accountHead: 'Purchase Account',
          partyName: form.partyName || 'Vendor',
          debit: 0,
          credit: Math.max(0, totalAmount - tdsAmount),
          gstType: isIntra ? 'cgst_sgst' : 'igst',
          taxableValue: taxable,
          gstAmount,
          tdsAmount,
          refDocId: newId,
          narration: `Vendor bill for ${form.itemName} (TDS ${tdsRateNum}%)`,
        });
      }

      if (targetStage === 'payment') {
        await createLedgerEntry({
          voucherNo: docNo,
          voucherDate: todayISO(),
          voucherType: 'payment',
          accountHead: 'Bank / Cash Payment',
          partyName: form.partyName || 'Vendor',
          debit: Math.max(0, totalAmount - tdsAmount),
          credit: 0,
          gstType: 'none',
          taxableValue: 0,
          gstAmount: 0,
          tdsAmount: 0,
          refDocId: newId,
          narration: `Payment settled against ${sourceDoc?.docNo || docNo}`,
        });
      }

      await onRefresh();
      setModalOpen(false);
      setFeedback(`Saved ${docNo} (${stageMeta.label}) and synced linked registers.`);
    } finally {
      setBusy(false);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.purchaseDocs.filter((d) => {
      if (activeStage !== 'all' && d.flowStage !== activeStage) return false;
      if (!q) return true;
      return (
        d.docNo.toLowerCase().includes(q) ||
        d.itemName.toLowerCase().includes(q) ||
        d.partyName.toLowerCase().includes(q)
      );
    });
  }, [data.purchaseDocs, activeStage, search]);

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Purchase &amp; Quality Check"
        subtitle="Indent → PO → Gate In → QC → GRN (auto adds stock) → Vendor Bill (GST &amp; TDS) → Payment"
        action={
          <button type="button" onClick={openNewIndent} className={`inline-flex items-center gap-1.5 ${btnPrimaryCls}`}>
            <Plus className="w-4 h-4" />
            <span>New Indent</span>
          </button>
        }
      />

      {feedback && (
        <div className="flex items-center gap-2 px-4 py-3 text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {/* Interactive Stage Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setActiveStage('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeStage === 'all' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            All ({data.purchaseDocs.length})
          </button>
          {STAGES.map((st) => {
            const count = data.purchaseDocs.filter((d) => d.flowStage === st.id).length;
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => setActiveStage(st.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  activeStage === st.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {st.label} ({count})
              </button>
            );
          })}
        </div>

        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search doc no, item, or vendor..."
          className="px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-md w-full lg:w-64 focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
        />
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No purchase documents in this stage"
          description="Start with a Material Indent and advance each step without retyping quantities, rates, or vendor details."
          actionLabel="Create First Indent"
          onAction={openNewIndent}
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <tr>
                  <th className="text-left font-medium px-4 py-3">Document</th>
                  <th className="text-left font-medium px-4 py-3">Stage</th>
                  <th className="text-left font-medium px-4 py-3">Item &amp; Vendor</th>
                  <th className="text-right font-medium px-4 py-3">Qty</th>
                  <th className="text-right font-medium px-4 py-3">Total (incl. GST)</th>
                  <th className="text-left font-medium px-4 py-3">Status</th>
                  <th className="text-right font-medium px-4 py-3">Next Step</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((doc) => {
                  const next = NEXT_STAGE_MAP[doc.flowStage];
                  const canAdvance = Boolean(next) && doc.status !== 'completed' && doc.status !== 'paid' && doc.status !== 'rejected';
                  return (
                    <tr key={doc.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-mono text-xs font-medium text-slate-900">{doc.docNo}</div>
                        <div className="text-xs text-slate-500">
                          {doc.dueDate ? `Due ${doc.dueDate}` : 'No due date'}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                        {STAGES.find((s) => s.id === doc.flowStage)?.label}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{doc.itemName}</div>
                        <div className="text-xs text-slate-500">
                          {doc.partyName || 'Internal'} · HSN {doc.hsnCode || '—'} · GST {doc.gstRate}%
                          {doc.vehicleNo ? ` · ${doc.vehicleNo}` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <div>{formatNumber(doc.qty)} {doc.unit}</div>
                        {doc.flowStage === 'qc' && (
                          <div className="text-xs text-slate-500">
                            OK {doc.acceptedQty} / Rej {doc.rejectedQty}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="font-medium text-slate-900">{formatINR(doc.totalAmount)}</div>
                        {doc.tdsAmount > 0 && (
                          <div className="text-xs text-slate-500">TDS -{formatINR(doc.tdsAmount)}</div>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className={statusTextClass(doc.status)}>{formatLabel(doc.status)}</span>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {canAdvance && next ? (
                          <button
                            type="button"
                            onClick={() => openAdvanceModal(doc)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-900"
                          >
                            <span>{next.label}</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">Closed</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal
        open={modalOpen}
        title={sourceDoc ? `Advance ${sourceDoc.docNo} → ${stageMeta.label}` : 'Create Material Indent'}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {sourceDoc && (
            <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-md px-3 py-2">
              Auto-filled from <span className="font-mono font-medium">{sourceDoc.docNo}</span> ({sourceDoc.itemName}, {sourceDoc.qty} {sourceDoc.unit}, {sourceDoc.partyName}).
              {targetStage === 'grn' && ' Submitting GRN will automatically add accepted quantity to Store inventory.'}
              {targetStage === 'gate_in' && ' Submitting Gate In will automatically log an entry in the Gate Register.'}
              {targetStage === 'vendor_bill' && ' Submitting Vendor Bill will automatically post GST & TDS to the Accounts Ledger.'}
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Select Item (from Store Master)">
              <select
                value={form.itemId}
                onChange={(e) => handleItemChange(e.target.value)}
                className={inputCls}
                disabled={Boolean(sourceDoc)}
              >
                <option value="">Custom item entry</option>
                {data.items.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} ({item.sku})
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Item Name" required>
              <input
                type="text"
                required
                value={form.itemName}
                onChange={(e) => setForm((f) => ({ ...f, itemName: e.target.value }))}
                className={inputCls}
                placeholder="e.g. MS Round Bar 40mm"
              />
            </Field>

            <Field label="Vendor">
              <select
                value={form.partyId}
                onChange={(e) => handleVendorChange(e.target.value)}
                className={inputCls}
              >
                <option value="">Select vendor...</option>
                {vendors.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} ({v.state})
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Vendor State (for GST)">
              <select
                value={form.partyState}
                onChange={(e) => setForm((f) => ({ ...f, partyState: e.target.value }))}
                className={inputCls}
              >
                {INDIAN_STATES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </Field>

            <Field label={`Quantity (${form.unit})`} required>
              <input
                type="number"
                min="0.01"
                step="any"
                required
                value={form.qty}
                onChange={(e) => setForm((f) => ({ ...f, qty: e.target.value, acceptedQty: e.target.value }))}
                className={`${inputCls} font-mono`}
              />
            </Field>

            <Field label="Unit Price (INR)" required>
              <input
                type="number"
                min="0"
                step="any"
                required
                value={form.unitPrice}
                onChange={(e) => setForm((f) => ({ ...f, unitPrice: e.target.value }))}
                className={`${inputCls} font-mono`}
              />
            </Field>

            {(targetStage === 'qc' || targetStage === 'grn') && (
              <Field label="Accepted Quantity (QC Pass)">
                <input
                  type="number"
                  min="0"
                  max={qtyNum}
                  step="any"
                  value={form.acceptedQty}
                  onChange={(e) => setForm((f) => ({ ...f, acceptedQty: e.target.value }))}
                  className={`${inputCls} font-mono`}
                />
              </Field>
            )}

            <Field label="HSN Code">
              <input
                type="text"
                value={form.hsnCode}
                onChange={(e) => setForm((f) => ({ ...f, hsnCode: e.target.value }))}
                className={`${inputCls} font-mono`}
                placeholder="e.g. 7214"
              />
            </Field>

            <Field label="GST Rate (%)">
              <select
                value={form.gstRate}
                onChange={(e) => setForm((f) => ({ ...f, gstRate: e.target.value }))}
                className={`${inputCls} font-mono`}
              >
                {GST_RATES.map((r) => (
                  <option key={r} value={r}>{r}%</option>
                ))}
              </select>
            </Field>

            {(targetStage === 'vendor_bill' || targetStage === 'payment') && (
              <Field label="TDS Rate (%)">
                <input
                  type="number"
                  min="0"
                  max="30"
                  step="0.1"
                  value={form.tdsRate}
                  onChange={(e) => setForm((f) => ({ ...f, tdsRate: e.target.value }))}
                  className={`${inputCls} font-mono`}
                />
              </Field>
            )}

            {(targetStage === 'gate_in' || targetStage === 'grn') && (
              <>
                <Field label="Vehicle Number">
                  <input
                    type="text"
                    value={form.vehicleNo}
                    onChange={(e) => setForm((f) => ({ ...f, vehicleNo: e.target.value }))}
                    className={`${inputCls} font-mono`}
                    placeholder="MH-12-AB-1234"
                  />
                </Field>
                <Field label="Batch / Lot Number">
                  <input
                    type="text"
                    value={form.batchNo}
                    onChange={(e) => setForm((f) => ({ ...f, batchNo: e.target.value }))}
                    className={`${inputCls} font-mono`}
                  />
                </Field>
              </>
            )}

            <Field label="Due Date">
              <input
                type="date"
                value={form.dueDate}
                onChange={(e) => setForm((f) => ({ ...f, dueDate: e.target.value }))}
                className={inputCls}
              />
            </Field>
          </div>

          <Field label="Notes / Inspection Remarks">
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
              className={inputCls}
              placeholder="Optional delivery or QC notes"
            />
          </Field>

          <div className="bg-slate-50 border border-slate-200 rounded-md px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
            <span className="text-slate-600 font-mono tabular-nums">
              Taxable: {formatINR(taxable)} · GST ({gstRateNum}%): {formatINR(gstAmount)}
              {tdsAmount > 0 ? ` · TDS: -${formatINR(tdsAmount)}` : ''}
            </span>
            <span className="text-sm font-semibold text-slate-900 font-mono tabular-nums">
              Total: {formatINR(totalAmount)}
            </span>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondaryCls}>
              Cancel
            </button>
            <button type="submit" disabled={busy} className={btnPrimaryCls}>
              {busy ? 'Saving...' : `Save ${stageMeta.label}`}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
