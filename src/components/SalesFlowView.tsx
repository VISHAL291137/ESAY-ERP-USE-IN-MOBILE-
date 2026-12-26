import React, { useMemo, useState } from 'react';
import { ArrowRight, Plus, CheckCircle2, Printer } from 'lucide-react';
import { ERPDataState, SalesDoc, SalesStage } from '../types/erp';
import {
  createSalesDoc,
  updateSalesDocStatus,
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
  computeGSTBreakup,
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

const STAGES: { id: SalesStage; label: string; prefix: string }[] = [
  { id: 'lead', label: 'Lead', prefix: 'LD' },
  { id: 'quotation', label: 'Quotation', prefix: 'QT' },
  { id: 'so', label: 'Sales Order', prefix: 'SO' },
  { id: 'dispatch', label: 'Dispatch', prefix: 'DC' },
  { id: 'invoice', label: 'GST Invoice', prefix: 'INV' },
  { id: 'gate_out', label: 'Gate Out', prefix: 'GP-OUT' },
  { id: 'receipt', label: 'Receipt', prefix: 'RCT' },
];

const NEXT_STAGE_MAP: Partial<Record<SalesStage, { next: SalesStage; label: string }>> = {
  lead: { next: 'quotation', label: 'Create Quotation' },
  quotation: { next: 'so', label: 'Confirm SO' },
  so: { next: 'dispatch', label: 'Dispatch Challan' },
  dispatch: { next: 'invoice', label: 'Generate GST Invoice' },
  invoice: { next: 'gate_out', label: 'Issue Gate Pass' },
  gate_out: { next: 'receipt', label: 'Record Receipt' },
};

export function SalesFlowView({
  data,
  onRefresh,
}: {
  data: ERPDataState;
  onRefresh: () => Promise<void>;
}) {
  const [activeStage, setActiveStage] = useState<'all' | SalesStage>('all');
  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<SalesDoc | null>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [sourceDoc, setSourceDoc] = useState<SalesDoc | null>(null);
  const [targetStage, setTargetStage] = useState<SalesStage>('lead');

  const customers = useMemo(() => data.parties.filter((p) => p.partyType === 'customer'), [data.parties]);
  const companyState = data.workspace?.state || 'Maharashtra';

  const [form, setForm] = useState({
    itemId: '',
    itemName: '',
    hsnCode: '',
    unit: 'Nos',
    qty: '10',
    unitPrice: '0',
    gstRate: '18',
    partyId: '',
    partyName: '',
    partyState: companyState,
    vehicleNo: '',
    challanNo: '',
    gatePassNo: '',
    dueDate: addDaysISO(30),
    notes: '',
  });

  const openNewLead = () => {
    setSourceDoc(null);
    setTargetStage('lead');
    const firstItem = data.items.find((i) => i.category === 'finished' || i.category === 'trading') || data.items[0];
    const firstCust = customers[0];
    setForm({
      itemId: firstItem?.id || '',
      itemName: firstItem?.name || '',
      hsnCode: firstItem?.hsnCode || '',
      unit: firstItem?.unit || 'Nos',
      qty: '10',
      unitPrice: String(firstItem?.sellingPrice || 0),
      gstRate: String(firstItem?.gstRate ?? 18),
      partyId: firstCust?.id || '',
      partyName: firstCust?.name || '',
      partyState: firstCust?.state || companyState,
      vehicleNo: '',
      challanNo: '',
      gatePassNo: '',
      dueDate: addDaysISO(30),
      notes: '',
    });
    setModalOpen(true);
  };

  const openAdvance = (doc: SalesDoc) => {
    const next = NEXT_STAGE_MAP[doc.flowStage];
    if (!next) return;
    setSourceDoc(doc);
    setTargetStage(next.next);
    setForm({
      itemId: doc.itemId,
      itemName: doc.itemName,
      hsnCode: doc.hsnCode,
      unit: doc.unit,
      qty: String(doc.qty),
      unitPrice: String(doc.unitPrice),
      gstRate: String(doc.gstRate),
      partyId: doc.partyId,
      partyName: doc.partyName,
      partyState: doc.partyState || companyState,
      vehicleNo: doc.vehicleNo,
      challanNo: next.next === 'dispatch' ? makeDocNo('DC') : doc.challanNo,
      gatePassNo: next.next === 'gate_out' ? makeDocNo('GP-OUT') : doc.gatePassNo,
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
      unitPrice: String(item.sellingPrice),
      gstRate: String(item.gstRate),
    }));
  };

  const handleCustomerChange = (partyId: string) => {
    const c = customers.find((p) => p.id === partyId);
    if (!c) return;
    setForm((f) => ({
      ...f,
      partyId: c.id,
      partyName: c.name,
      partyState: c.state,
      dueDate: addDaysISO(c.paymentTermsDays || 30),
    }));
  };

  const stageMeta = STAGES.find((s) => s.id === targetStage)!;
  const qtyNum = Number(form.qty) || 0;
  const priceNum = Number(form.unitPrice) || 0;
  const gstRateNum = Number(form.gstRate) || 0;
  const taxable = Math.round(qtyNum * priceNum * 100) / 100;
  const gst = computeGSTBreakup(taxable, gstRateNum, companyState, form.partyState);
  const totalAmount = Math.round((taxable + gst.totalGst) * 100) / 100;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.itemName.trim() || !form.partyName.trim()) return;
    setBusy(true);
    setFeedback('');
    try {
      const docNo = makeDocNo(stageMeta.prefix);
      const statusMap: Record<SalesStage, SalesDoc['status']> = {
        lead: 'open',
        quotation: 'approved',
        so: 'approved',
        dispatch: 'dispatched',
        invoice: 'invoiced',
        gate_out: 'completed',
        receipt: 'received',
      };

      const newId = await createSalesDoc({
        docNo,
        flowStage: targetStage,
        parentDocId: sourceDoc?.id || '',
        itemId: form.itemId,
        itemName: form.itemName,
        hsnCode: form.hsnCode,
        unit: form.unit,
        qty: qtyNum,
        unitPrice: priceNum,
        gstRate: gstRateNum,
        taxableAmount: taxable,
        cgstAmount: gst.cgst,
        sgstAmount: gst.sgst,
        igstAmount: gst.igst,
        totalAmount,
        partyId: form.partyId,
        partyName: form.partyName,
        partyState: form.partyState,
        vehicleNo: form.vehicleNo,
        challanNo: form.challanNo,
        gatePassNo: form.gatePassNo,
        status: statusMap[targetStage],
        dueDate: form.dueDate,
        notes: form.notes,
      });

      if (sourceDoc) {
        await updateSalesDocStatus(
          sourceDoc.id,
          targetStage === 'receipt' ? 'received' : 'completed',
          sourceDoc.docNo
        );
      }

      if (targetStage === 'dispatch' && form.itemId) {
        const item = data.items.find((i) => i.id === form.itemId);
        if (item) {
          await updateItemStock(item.id, Math.max(0, item.stockQty - qtyNum));
        }
      }

      if (targetStage === 'invoice') {
        await createLedgerEntry({
          voucherNo: docNo,
          voucherDate: todayISO(),
          voucherType: 'sales',
          accountHead: 'Sales Account',
          partyName: form.partyName,
          debit: totalAmount,
          credit: 0,
          gstType: gst.isIntraState ? 'cgst_sgst' : 'igst',
          taxableValue: taxable,
          gstAmount: gst.totalGst,
          tdsAmount: 0,
          refDocId: newId,
          narration: `GST Invoice for ${form.itemName} (${gst.isIntraState ? 'CGST+SGST' : 'IGST'})`,
        });
      }

      if (targetStage === 'gate_out') {
        await createGateEntry({
          entryNo: form.gatePassNo || makeDocNo('GP-OUT'),
          direction: 'outward',
          passType: 'non_returnable',
          vehicleNo: form.vehicleNo,
          driverName: 'Dispatch Carrier',
          partyName: form.partyName,
          itemSummary: form.itemName,
          qtySummary: `${qtyNum} ${form.unit}`,
          refDocNo: sourceDoc?.docNo || docNo,
          purpose: 'Customer sales dispatch',
          status: 'closed',
        });
      }

      if (targetStage === 'receipt') {
        await createLedgerEntry({
          voucherNo: docNo,
          voucherDate: todayISO(),
          voucherType: 'receipt',
          accountHead: 'Bank / Cash Receipt',
          partyName: form.partyName,
          debit: 0,
          credit: totalAmount,
          gstType: 'none',
          taxableValue: 0,
          gstAmount: 0,
          tdsAmount: 0,
          refDocId: newId,
          narration: `Customer payment received against ${sourceDoc?.docNo || docNo}`,
        });
      }

      await onRefresh();
      setModalOpen(false);
      setFeedback(`Saved ${docNo} (${stageMeta.label}) and updated connected modules.`);
    } finally {
      setBusy(false);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.salesDocs.filter((d) => {
      if (activeStage !== 'all' && d.flowStage !== activeStage) return false;
      if (!q) return true;
      return (
        d.docNo.toLowerCase().includes(q) ||
        d.itemName.toLowerCase().includes(q) ||
        d.partyName.toLowerCase().includes(q)
      );
    });
  }, [data.salesDocs, activeStage, search]);

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Sales, CRM &amp; GST Billing"
        subtitle="Lead → Quotation → SO → Dispatch (-Stock) → GST Invoice (CGST/SGST or IGST) → Gate Out → Receipt"
        action={
          <button type="button" onClick={openNewLead} className={`inline-flex items-center gap-1.5 ${btnPrimaryCls}`}>
            <Plus className="w-4 h-4" />
            <span>New Lead</span>
          </button>
        }
      />

      {feedback && (
        <div className="flex items-center gap-2 px-4 py-3 text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setActiveStage('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              activeStage === 'all' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            All ({data.salesDocs.length})
          </button>
          {STAGES.map((st) => {
            const count = data.salesDocs.filter((d) => d.flowStage === st.id).length;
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
          placeholder="Search doc no, item, or customer..."
          className="px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-md w-full lg:w-64 focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
        />
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No sales documents in this stage"
          description="Create a Lead or Quotation and advance it directly into a GST Tax Invoice, Dispatch Challan, Gate Pass, and Receipt."
          actionLabel="Create First Lead"
          onAction={openNewLead}
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <tr>
                  <th className="text-left font-medium px-4 py-3">Document</th>
                  <th className="text-left font-medium px-4 py-3">Stage</th>
                  <th className="text-left font-medium px-4 py-3">Customer &amp; Item</th>
                  <th className="text-right font-medium px-4 py-3">Tax Split</th>
                  <th className="text-right font-medium px-4 py-3">Total (INR)</th>
                  <th className="text-left font-medium px-4 py-3">Status</th>
                  <th className="text-right font-medium px-4 py-3">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((doc) => {
                  const next = NEXT_STAGE_MAP[doc.flowStage];
                  const canAdvance = Boolean(next) && doc.status !== 'completed' && doc.status !== 'received';
                  return (
                    <tr key={doc.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-mono text-xs font-medium text-slate-900">{doc.docNo}</div>
                        <div className="text-xs text-slate-500">{doc.dueDate ? `Due ${doc.dueDate}` : '—'}</div>
                      </td>
                      <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                        {STAGES.find((s) => s.id === doc.flowStage)?.label}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{doc.partyName}</div>
                        <div className="text-xs text-slate-500">
                          {doc.itemName} · {formatNumber(doc.qty)} {doc.unit} · {doc.partyState}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
                        {doc.igstAmount > 0
                          ? `IGST ${formatINR(doc.igstAmount)}`
                          : `CGST ${formatINR(doc.cgstAmount)} + SGST ${formatINR(doc.sgstAmount)}`}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-medium text-slate-900 whitespace-nowrap">
                        {formatINR(doc.totalAmount)}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className={statusTextClass(doc.status)}>{formatLabel(doc.status)}</span>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-3">
                          {doc.flowStage === 'invoice' && (
                            <button
                              type="button"
                              onClick={() => setPreviewDoc(doc)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-slate-700 hover:text-slate-900"
                            >
                              <Printer className="w-3.5 h-3.5" />
                              <span>Print</span>
                            </button>
                          )}
                          {canAdvance && next ? (
                            <button
                              type="button"
                              onClick={() => openAdvance(doc)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-900"
                            >
                              <span>{next.label}</span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                          ) : (
                            <span className="text-xs text-slate-400">Closed</span>
                          )}
                        </div>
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
        title={sourceDoc ? `Advance ${sourceDoc.docNo} → ${stageMeta.label}` : 'Create Sales Lead'}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {sourceDoc && (
            <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-md px-3 py-2">
              Auto-filled from <span className="font-mono font-medium">{sourceDoc.docNo}</span>.
              {targetStage === 'dispatch' && ' Dispatching will automatically deduct quantity from Store inventory.'}
              {targetStage === 'invoice' && ' Generating Invoice will post the tax entry to the GST Ledger.'}
              {targetStage === 'gate_out' && ' Issuing Gate Pass will record an outward entry in the Gate Register.'}
            </p>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Customer (from Master)">
              <select
                value={form.partyId}
                onChange={(e) => handleCustomerChange(e.target.value)}
                className={inputCls}
              >
                <option value="">Custom customer</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.state})
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Customer Name" required>
              <input
                type="text"
                required
                value={form.partyName}
                onChange={(e) => setForm((f) => ({ ...f, partyName: e.target.value }))}
                className={inputCls}
                placeholder="Customer legal name"
              />
            </Field>

            <Field label="Place of Supply (State)">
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

            <Field label="Select Item">
              <select
                value={form.itemId}
                onChange={(e) => handleItemChange(e.target.value)}
                className={inputCls}
              >
                <option value="">Custom item</option>
                {data.items.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} (Stock: {item.stockQty} {item.unit})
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
              />
            </Field>

            <Field label="HSN Code">
              <input
                type="text"
                value={form.hsnCode}
                onChange={(e) => setForm((f) => ({ ...f, hsnCode: e.target.value }))}
                className={`${inputCls} font-mono`}
              />
            </Field>

            <Field label={`Quantity (${form.unit})`} required>
              <input
                type="number"
                min="0.01"
                step="any"
                required
                value={form.qty}
                onChange={(e) => setForm((f) => ({ ...f, qty: e.target.value }))}
                className={`${inputCls} font-mono`}
              />
            </Field>

            <Field label="Selling Rate (INR)" required>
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

            <Field label="Payment Due Date">
              <input
                type="date"
                value={form.dueDate}
                onChange={(e) => setForm((f) => ({ ...f, dueDate: e.target.value }))}
                className={inputCls}
              />
            </Field>

            {(targetStage === 'dispatch' || targetStage === 'gate_out') && (
              <>
                <Field label="Vehicle Number">
                  <input
                    type="text"
                    value={form.vehicleNo}
                    onChange={(e) => setForm((f) => ({ ...f, vehicleNo: e.target.value }))}
                    className={`${inputCls} font-mono`}
                    placeholder="MH-12-PQ-4421"
                  />
                </Field>
                <Field label={targetStage === 'dispatch' ? 'Challan No' : 'Gate Pass No'}>
                  <input
                    type="text"
                    value={targetStage === 'dispatch' ? form.challanNo : form.gatePassNo}
                    onChange={(e) =>
                      setForm((f) =>
                        targetStage === 'dispatch'
                          ? { ...f, challanNo: e.target.value }
                          : { ...f, gatePassNo: e.target.value }
                      )
                    }
                    className={`${inputCls} font-mono`}
                  />
                </Field>
              </>
            )}
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-md px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
            <span className="text-slate-600 font-mono tabular-nums">
              Taxable: {formatINR(taxable)} ·{' '}
              {gst.isIntraState
                ? `CGST: ${formatINR(gst.cgst)} + SGST: ${formatINR(gst.sgst)}`
                : `IGST: ${formatINR(gst.igst)}`}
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

      {/* Printable GST Tax Invoice Modal */}
      <Modal
        open={Boolean(previewDoc)}
        title={`Tax Invoice Preview — ${previewDoc?.docNo || ''}`}
        onClose={() => setPreviewDoc(null)}
      >
        {previewDoc && (
          <div className="space-y-5 text-sm">
            <div className="flex items-start justify-between border-b border-slate-200 pb-4">
              <div>
                <h4 className="text-base font-semibold text-slate-900">
                  {data.workspace?.companyName || 'Company Name'}
                </h4>
                <p className="text-xs text-slate-600 mt-0.5">{data.workspace?.address || 'Configure address in Admin Settings'}</p>
                <p className="text-xs font-mono text-slate-700 mt-1">
                  GSTIN: {data.workspace?.gstin || '—'} · State: {companyState}
                </p>
              </div>
              <div className="text-right font-mono text-xs">
                <p className="font-semibold text-slate-900">TAX INVOICE</p>
                <p className="mt-1">{previewDoc.docNo}</p>
                <p className="text-slate-500">Due: {previewDoc.dueDate || '—'}</p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 text-xs">
              <div>
                <p className="text-slate-500">Billed To</p>
                <p className="mt-0.5 font-medium text-slate-900">{previewDoc.partyName}</p>
                <p className="text-slate-600">Place of Supply: {previewDoc.partyState}</p>
              </div>
              <div className="text-right">
                <p className="text-slate-500">Logistics</p>
                <p className="mt-0.5 font-mono text-slate-800">Vehicle: {previewDoc.vehicleNo || '—'}</p>
                <p className="font-mono text-slate-600">Challan: {previewDoc.challanNo || '—'}</p>
              </div>
            </div>

            <table className="w-full text-xs border border-slate-200">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="text-left p-2.5">Description</th>
                  <th className="text-left p-2.5">HSN</th>
                  <th className="text-right p-2.5">Qty</th>
                  <th className="text-right p-2.5">Rate</th>
                  <th className="text-right p-2.5">Taxable</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="p-2.5 font-medium">{previewDoc.itemName}</td>
                  <td className="p-2.5 font-mono">{previewDoc.hsnCode || '—'}</td>
                  <td className="p-2.5 text-right font-mono tabular-nums">
                    {formatNumber(previewDoc.qty)} {previewDoc.unit}
                  </td>
                  <td className="p-2.5 text-right font-mono tabular-nums">{formatINR(previewDoc.unitPrice)}</td>
                  <td className="p-2.5 text-right font-mono tabular-nums">{formatINR(previewDoc.taxableAmount)}</td>
                </tr>
              </tbody>
            </table>

            <div className="flex justify-end">
              <div className="w-64 space-y-1.5 text-xs font-mono tabular-nums">
                <div className="flex justify-between">
                  <span className="text-slate-600">Taxable Value</span>
                  <span>{formatINR(previewDoc.taxableAmount)}</span>
                </div>
                {previewDoc.igstAmount > 0 ? (
                  <div className="flex justify-between">
                    <span className="text-slate-600">IGST ({previewDoc.gstRate}%)</span>
                    <span>{formatINR(previewDoc.igstAmount)}</span>
                  </div>
                ) : (
                  <>
                    <div className="flex justify-between">
                      <span className="text-slate-600">CGST ({previewDoc.gstRate / 2}%)</span>
                      <span>{formatINR(previewDoc.cgstAmount)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">SGST ({previewDoc.gstRate / 2}%)</span>
                      <span>{formatINR(previewDoc.sgstAmount)}</span>
                    </div>
                  </>
                )}
                <div className="flex justify-between pt-2 border-t border-slate-200 text-sm font-semibold text-slate-900">
                  <span>Invoice Total</span>
                  <span>{formatINR(previewDoc.totalAmount)}</span>
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 no-print">
              <button type="button" onClick={() => setPreviewDoc(null)} className={btnSecondaryCls}>
                Close
              </button>
              <button type="button" onClick={() => window.print()} className={btnPrimaryCls}>
                Print Invoice
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
