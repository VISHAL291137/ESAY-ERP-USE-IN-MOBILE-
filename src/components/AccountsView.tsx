import React, { useMemo, useState } from 'react';
import { Plus, Download } from 'lucide-react';
import { ERPDataState, LedgerEntry } from '../types/erp';
import { createLedgerEntry } from '../lib/erpService';
import { formatINR, todayISO, makeDocNo, downloadCSV } from '../lib/formatters';
import {
  SectionHeader,
  EmptyState,
  Modal,
  Field,
  inputCls,
  btnPrimaryCls,
  btnSecondaryCls,
  formatLabel,
} from './ui';

export function AccountsView({
  data,
  onRefresh,
}: {
  data: ERPDataState;
  onRefresh: () => Promise<void>;
}) {
  const [tab, setTab] = useState<'ledger' | 'gst' | 'pnl'>('ledger');
  const [modalOpen, setModalOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    voucherDate: todayISO(),
    voucherType: 'journal' as LedgerEntry['voucherType'],
    accountHead: 'Office Expenses',
    partyName: '',
    debit: '0',
    credit: '0',
    gstType: 'none' as LedgerEntry['gstType'],
    taxableValue: '0',
    gstAmount: '0',
    tdsAmount: '0',
    narration: '',
  });

  const summary = useMemo(() => {
    const salesTaxable = data.salesDocs
      .filter((s) => s.flowStage === 'invoice')
      .reduce((s, d) => s + d.taxableAmount, 0);
    const cgstOut = data.salesDocs
      .filter((s) => s.flowStage === 'invoice')
      .reduce((s, d) => s + d.cgstAmount, 0);
    const sgstOut = data.salesDocs
      .filter((s) => s.flowStage === 'invoice')
      .reduce((s, d) => s + d.sgstAmount, 0);
    const igstOut = data.salesDocs
      .filter((s) => s.flowStage === 'invoice')
      .reduce((s, d) => s + d.igstAmount, 0);
    const purchaseTaxable = data.purchaseDocs
      .filter((p) => p.flowStage === 'vendor_bill')
      .reduce((s, d) => s + d.taxableAmount, 0);
    const inputGst = data.purchaseDocs
      .filter((p) => p.flowStage === 'vendor_bill')
      .reduce((s, d) => s + d.gstAmount, 0);
    const tdsDeducted = data.purchaseDocs
      .filter((p) => p.flowStage === 'vendor_bill')
      .reduce((s, d) => s + d.tdsAmount, 0) +
      data.ledgerEntries.reduce((s, l) => s + (l.voucherType === 'journal' ? l.tdsAmount : 0), 0);

    const stockValue = data.items.reduce((s, i) => s + i.stockQty * i.unitCost, 0);
    const receivables = data.salesDocs
      .filter((s) => s.flowStage === 'invoice' && s.status !== 'received')
      .reduce((s, d) => s + d.totalAmount, 0);
    const payables = data.purchaseDocs
      .filter((p) => p.flowStage === 'vendor_bill' && p.status !== 'paid')
      .reduce((s, d) => s + (d.totalAmount - d.tdsAmount), 0);
    const payrollExpense = data.ledgerEntries
      .filter((l) => l.voucherType === 'payroll')
      .reduce((s, l) => s + l.debit, 0);

    const otherExpenses = data.ledgerEntries
      .filter((l) => l.voucherType === 'journal')
      .reduce((s, l) => s + l.debit, 0);

    const grossProfit = salesTaxable - purchaseTaxable;
    const netProfit = grossProfit - payrollExpense - otherExpenses;

    return {
      salesTaxable,
      cgstOut,
      sgstOut,
      igstOut,
      outputGst: cgstOut + sgstOut + igstOut,
      purchaseTaxable,
      inputGst,
      netGst: cgstOut + sgstOut + igstOut - inputGst,
      tdsDeducted,
      stockValue,
      receivables,
      payables,
      payrollExpense,
      otherExpenses,
      grossProfit,
      netProfit,
    };
  }, [data]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await createLedgerEntry({
        voucherNo: makeDocNo('VCH'),
        voucherDate: form.voucherDate,
        voucherType: form.voucherType,
        accountHead: form.accountHead,
        partyName: form.partyName,
        debit: Number(form.debit) || 0,
        credit: Number(form.credit) || 0,
        gstType: form.gstType,
        taxableValue: Number(form.taxableValue) || 0,
        gstAmount: Number(form.gstAmount) || 0,
        tdsAmount: Number(form.tdsAmount) || 0,
        refDocId: '',
        narration: form.narration,
      });
      await onRefresh();
      setModalOpen(false);
    } finally {
      setBusy(false);
    }
  };

  const exportCSV = () => {
    downloadCSV(
      'bharatflow-ledger.csv',
      ['Date', 'Voucher No', 'Type', 'Account Head', 'Party', 'Debit', 'Credit', 'GST Type', 'GST Amount', 'TDS', 'Narration'],
      data.ledgerEntries.map((l) => [
        l.voucherDate, l.voucherNo, l.voucherType, l.accountHead, l.partyName, l.debit, l.credit, l.gstType, l.gstAmount, l.tdsAmount, l.narration,
      ])
    );
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Accounts, GST &amp; TDS"
        subtitle="Double-entry ledger, GSTR summary (CGST/SGST/IGST/ITC), TDS, P&amp;L, and Balance Sheet snapshot"
        action={
          <div className="flex items-center gap-2">
            <button type="button" onClick={exportCSV} className={`inline-flex items-center gap-1.5 ${btnSecondaryCls}`}>
              <Download className="w-4 h-4" />
              <span>Export CSV</span>
            </button>
            <button type="button" onClick={() => setModalOpen(true)} className={`inline-flex items-center gap-1.5 ${btnPrimaryCls}`}>
              <Plus className="w-4 h-4" />
              <span>Post Voucher</span>
            </button>
          </div>
        }
      />

      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
        {[
          { id: 'ledger', label: 'Voucher Ledger' },
          { id: 'gst', label: 'GST & TDS Summary' },
          { id: 'pnl', label: 'P&L & Balance Sheet' },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id as typeof tab)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              tab === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'ledger' && (
        data.ledgerEntries.length === 0 ? (
          <EmptyState
            title="No accounting entries yet"
            description="Posting Vendor Bills, Sales Invoices, Payments, or Payroll automatically populates this ledger."
            actionLabel="Post Manual Voucher"
            onAction={() => setModalOpen(true)}
          />
        ) : (
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                  <tr>
                    <th className="text-left font-medium px-4 py-3">Date / Voucher</th>
                    <th className="text-left font-medium px-4 py-3">Type / Head</th>
                    <th className="text-left font-medium px-4 py-3">Party &amp; Narration</th>
                    <th className="text-right font-medium px-4 py-3">GST / TDS</th>
                    <th className="text-right font-medium px-4 py-3">Debit</th>
                    <th className="text-right font-medium px-4 py-3">Credit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.ledgerEntries.map((entry) => (
                    <tr key={entry.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-mono text-xs font-medium text-slate-900">{entry.voucherNo}</div>
                        <div className="text-xs text-slate-500 font-mono">{entry.voucherDate}</div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-medium text-slate-900">{entry.accountHead}</div>
                        <div className="text-xs text-slate-500">{formatLabel(entry.voucherType)}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-slate-800">{entry.partyName || '—'}</div>
                        <div className="text-xs text-slate-500 truncate max-w-xs">{entry.narration || '—'}</div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
                        <div>{entry.gstAmount > 0 ? `GST ${formatINR(entry.gstAmount)}` : '—'}</div>
                        {entry.tdsAmount > 0 && <div>TDS {formatINR(entry.tdsAmount)}</div>}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                        {entry.debit > 0 ? formatINR(entry.debit) : '—'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900 whitespace-nowrap">
                        {entry.credit > 0 ? formatINR(entry.credit) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}

      {tab === 'gst' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">GSTR-1 Output Tax Summary</h3>
            <div className="divide-y divide-slate-100 text-sm">
              <div className="flex justify-between py-2.5">
                <span className="text-slate-600">Taxable Sales Value</span>
                <span className="font-mono tabular-nums font-medium">{formatINR(summary.salesTaxable)}</span>
              </div>
              <div className="flex justify-between py-2.5">
                <span className="text-slate-600">CGST Output</span>
                <span className="font-mono tabular-nums">{formatINR(summary.cgstOut)}</span>
              </div>
              <div className="flex justify-between py-2.5">
                <span className="text-slate-600">SGST Output</span>
                <span className="font-mono tabular-nums">{formatINR(summary.sgstOut)}</span>
              </div>
              <div className="flex justify-between py-2.5">
                <span className="text-slate-600">IGST Output</span>
                <span className="font-mono tabular-nums">{formatINR(summary.igstOut)}</span>
              </div>
              <div className="flex justify-between py-2.5 font-semibold text-slate-900">
                <span>Total Output GST</span>
                <span className="font-mono tabular-nums">{formatINR(summary.outputGst)}</span>
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">ITC &amp; TDS Summary</h3>
            <div className="divide-y divide-slate-100 text-sm">
              <div className="flex justify-between py-2.5">
                <span className="text-slate-600">Taxable Purchase Bills</span>
                <span className="font-mono tabular-nums font-medium">{formatINR(summary.purchaseTaxable)}</span>
              </div>
              <div className="flex justify-between py-2.5">
                <span className="text-slate-600">Input Tax Credit (ITC)</span>
                <span className="font-mono tabular-nums text-emerald-700">{formatINR(summary.inputGst)}</span>
              </div>
              <div className="flex justify-between py-2.5 font-semibold text-slate-900">
                <span>{summary.netGst >= 0 ? 'Net GST Payable' : 'Excess ITC Carry Forward'}</span>
                <span className="font-mono tabular-nums">{formatINR(Math.abs(summary.netGst))}</span>
              </div>
              <div className="flex justify-between py-2.5">
                <span className="text-slate-600">TDS Deducted Payable</span>
                <span className="font-mono tabular-nums">{formatINR(summary.tdsDeducted)}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'pnl' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">Profit &amp; Loss (Operational Snapshot)</h3>
            <div className="divide-y divide-slate-100 text-sm">
              <div className="flex justify-between py-2.5">
                <span className="text-slate-600">Sales Revenue (excl. GST)</span>
                <span className="font-mono tabular-nums">{formatINR(summary.salesTaxable)}</span>
              </div>
              <div className="flex justify-between py-2.5">
                <span className="text-slate-600">Purchase Bills (excl. GST)</span>
                <span className="font-mono tabular-nums">-{formatINR(summary.purchaseTaxable)}</span>
              </div>
              <div className="flex justify-between py-2.5 font-medium text-slate-900">
                <span>Gross Margin</span>
                <span className="font-mono tabular-nums">{formatINR(summary.grossProfit)}</span>
              </div>
              <div className="flex justify-between py-2.5">
                <span className="text-slate-600">Payroll Posted</span>
                <span className="font-mono tabular-nums">-{formatINR(summary.payrollExpense)}</span>
              </div>
              <div className="flex justify-between py-2.5">
                <span className="text-slate-600">Other Journal Expenses</span>
                <span className="font-mono tabular-nums">-{formatINR(summary.otherExpenses)}</span>
              </div>
              <div className="flex justify-between py-2.5 font-semibold text-slate-900">
                <span>Net Operating Profit</span>
                <span className={`font-mono tabular-nums ${summary.netProfit >= 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                  {formatINR(summary.netProfit)}
                </span>
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">Balance Sheet Snapshot</h3>
            <div className="divide-y divide-slate-100 text-sm">
              <div className="flex justify-between py-2.5">
                <span className="text-slate-600">Closing Inventory Value</span>
                <span className="font-mono tabular-nums">{formatINR(summary.stockValue)}</span>
              </div>
              <div className="flex justify-between py-2.5">
                <span className="text-slate-600">Accounts Receivable (Debtors)</span>
                <span className="font-mono tabular-nums">{formatINR(summary.receivables)}</span>
              </div>
              <div className="flex justify-between py-2.5 font-medium text-slate-900">
                <span>Current Assets Tracked</span>
                <span className="font-mono tabular-nums">{formatINR(summary.stockValue + summary.receivables)}</span>
              </div>
              <div className="flex justify-between py-2.5">
                <span className="text-slate-600">Accounts Payable (Creditors)</span>
                <span className="font-mono tabular-nums">{formatINR(summary.payables)}</span>
              </div>
              <div className="flex justify-between py-2.5">
                <span className="text-slate-600">Statutory Liabilities (GST + TDS)</span>
                <span className="font-mono tabular-nums">{formatINR(Math.max(0, summary.netGst) + summary.tdsDeducted)}</span>
              </div>
            </div>
            <p className="text-xs text-slate-500 pt-2">
              Verify final statutory books, GSTR-3B, and TDS filings with your Chartered Accountant.
            </p>
          </div>
        </div>
      )}

      <Modal open={modalOpen} title="Post Accounting Voucher" onClose={() => setModalOpen(false)}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Voucher Date" required>
              <input
                type="date"
                required
                value={form.voucherDate}
                onChange={(e) => setForm((f) => ({ ...f, voucherDate: e.target.value }))}
                className={inputCls}
              />
            </Field>
            <Field label="Voucher Type">
              <select
                value={form.voucherType}
                onChange={(e) => setForm((f) => ({ ...f, voucherType: e.target.value as LedgerEntry['voucherType'] }))}
                className={inputCls}
              >
                <option value="journal">Journal / Expense</option>
                <option value="payment">Bank Payment</option>
                <option value="receipt">Bank Receipt</option>
                <option value="payroll">Payroll Posting</option>
              </select>
            </Field>
            <Field label="Account Head" required>
              <input
                type="text"
                required
                value={form.accountHead}
                onChange={(e) => setForm((f) => ({ ...f, accountHead: e.target.value }))}
                className={inputCls}
              />
            </Field>
            <Field label="Party Name">
              <input
                type="text"
                value={form.partyName}
                onChange={(e) => setForm((f) => ({ ...f, partyName: e.target.value }))}
                className={inputCls}
              />
            </Field>
            <Field label="Debit Amount (INR)">
              <input
                type="number"
                min="0"
                step="any"
                value={form.debit}
                onChange={(e) => setForm((f) => ({ ...f, debit: e.target.value }))}
                className={`${inputCls} font-mono`}
              />
            </Field>
            <Field label="Credit Amount (INR)">
              <input
                type="number"
                min="0"
                step="any"
                value={form.credit}
                onChange={(e) => setForm((f) => ({ ...f, credit: e.target.value }))}
                className={`${inputCls} font-mono`}
              />
            </Field>
            <Field label="GST Amount (if any)">
              <input
                type="number"
                min="0"
                step="any"
                value={form.gstAmount}
                onChange={(e) => setForm((f) => ({ ...f, gstAmount: e.target.value }))}
                className={`${inputCls} font-mono`}
              />
            </Field>
            <Field label="TDS Amount (if any)">
              <input
                type="number"
                min="0"
                step="any"
                value={form.tdsAmount}
                onChange={(e) => setForm((f) => ({ ...f, tdsAmount: e.target.value }))}
                className={`${inputCls} font-mono`}
              />
            </Field>
          </div>
          <Field label="Narration">
            <input
              type="text"
              value={form.narration}
              onChange={(e) => setForm((f) => ({ ...f, narration: e.target.value }))}
              className={inputCls}
            />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondaryCls}>
              Cancel
            </button>
            <button type="submit" disabled={busy} className={btnPrimaryCls}>
              {busy ? 'Posting...' : 'Post Voucher'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
