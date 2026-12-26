import React, { useMemo } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';
import { ERPDataState, ModuleId } from '../types/erp';
import { formatINR, formatNumber, computePayrollRow } from '../lib/formatters';
import { btnPrimaryCls, btnSecondaryCls, formatLabel, statusTextClass } from './ui';

interface DashboardProps {
  data: ERPDataState;
  onNavigate: (mod: ModuleId) => void;
  onSeedDemo: () => void;
  seeding: boolean;
}

export function DashboardView({ data, onNavigate, onSeedDemo, seeding }: DashboardProps) {
  const isEmpty =
    data.items.length === 0 &&
    data.purchaseDocs.length === 0 &&
    data.salesDocs.length === 0 &&
    data.gateEntries.length === 0;

  const stats = useMemo(() => {
    const lowStock = data.items.filter((i) => i.stockQty <= i.minStock);
    const stockValue = data.items.reduce((sum, i) => sum + i.stockQty * i.unitCost, 0);
    const openPurchase = data.purchaseDocs.filter((p) => p.flowStage === 'po' && p.status !== 'completed' && p.status !== 'paid');
    const receivables = data.salesDocs
      .filter((s) => s.flowStage === 'invoice' && s.status !== 'received')
      .reduce((sum, s) => sum + s.totalAmount, 0);
    const payables = data.purchaseDocs
      .filter((p) => p.flowStage === 'vendor_bill' && p.status !== 'paid')
      .reduce((sum, p) => sum + (p.totalAmount - p.tdsAmount), 0);
    const openReturnables = data.gateEntries.filter((g) => g.passType === 'returnable' && g.status === 'open').length;
    const totalSales = data.salesDocs
      .filter((s) => s.flowStage === 'invoice')
      .reduce((sum, s) => sum + s.taxableAmount, 0);
    const totalPurchases = data.purchaseDocs
      .filter((p) => p.flowStage === 'po' || p.flowStage === 'vendor_bill')
      .reduce((sum, p) => sum + p.taxableAmount, 0);
    const outputGst = data.salesDocs
      .filter((s) => s.flowStage === 'invoice')
      .reduce((sum, s) => sum + s.cgstAmount + s.sgstAmount + s.igstAmount, 0);
    const inputGst = data.purchaseDocs
      .filter((p) => p.flowStage === 'vendor_bill')
      .reduce((sum, p) => sum + p.gstAmount, 0);
    const monthlyPayroll = data.employees
      .filter((e) => e.status === 'active')
      .reduce((sum, e) => sum + computePayrollRow(e).net, 0);

    return {
      lowStock,
      stockValue,
      openPurchaseCount: openPurchase.length,
      receivables,
      payables,
      openReturnables,
      totalSales,
      totalPurchases,
      netGstPayable: outputGst - inputGst,
      outputGst,
      inputGst,
      monthlyPayroll,
    };
  }, [data]);

  const flowChartData = useMemo(() => {
    return [
      { stage: 'Purchase Orders', amount: Math.round(stats.totalPurchases) },
      { stage: 'GST Invoices', amount: Math.round(stats.totalSales) },
      { stage: 'Stock Value', amount: Math.round(stats.stockValue) },
      { stage: 'Receivables', amount: Math.round(stats.receivables) },
      { stage: 'Monthly Payroll', amount: Math.round(stats.monthlyPayroll) },
    ];
  }, [stats]);

  const recentAudit = data.auditLogs.slice(0, 6);

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <p className="text-xs text-slate-500">
            {data.workspace?.companyName || 'New Company Workspace'}
            {data.workspace?.gstin ? ` · GSTIN ${data.workspace.gstin}` : ''}
            {data.workspace?.financialYear ? ` · FY ${data.workspace.financialYear}` : ''}
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
            Executive Overview
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {isEmpty && (
            <button
              type="button"
              onClick={onSeedDemo}
              disabled={seeding}
              className={btnPrimaryCls}
            >
              {seeding ? 'Loading sample data...' : 'Load Sample Indian Factory Data'}
            </button>
          )}
          <button type="button" onClick={() => onNavigate('purchase')} className={btnSecondaryCls}>
            New Purchase Indent
          </button>
          <button type="button" onClick={() => onNavigate('sales')} className={btnPrimaryCls}>
            New Sales Lead / Invoice
          </button>
        </div>
      </div>

      {/* Primary KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 border border-slate-200 rounded-lg bg-white divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-5">
          <p className="text-xs text-slate-500">Inventory Valuation</p>
          <p className="mt-2 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {formatINR(stats.stockValue)}
          </p>
          <p className="mt-1 text-xs text-slate-600">
            {data.items.length} SKUs ·{' '}
            <span className={stats.lowStock.length > 0 ? 'text-amber-700 font-medium' : 'text-emerald-700'}>
              {stats.lowStock.length} low stock
            </span>
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs text-slate-500">Receivables (Invoices Open)</p>
          <p className="mt-2 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {formatINR(stats.receivables)}
          </p>
          <p className="mt-1 text-xs text-slate-600">
            Output GST {formatINR(stats.outputGst)}
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs text-slate-500">Payables (Bills Due)</p>
          <p className="mt-2 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {formatINR(stats.payables)}
          </p>
          <p className="mt-1 text-xs text-slate-600">
            {stats.openPurchaseCount} open POs · Input ITC {formatINR(stats.inputGst)}
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs text-slate-500">Net GST Position</p>
          <p className="mt-2 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
            {formatINR(Math.abs(stats.netGstPayable))}
          </p>
          <p className="mt-1 text-xs text-slate-600">
            {stats.netGstPayable >= 0 ? 'Output tax payable' : 'Input credit balance'} ·{' '}
            {stats.openReturnables} open gate passes
          </p>
        </div>
      </div>

      {/* Connected Flow Guide + Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-lg p-6 flex flex-col">
          <div className="flex items-center justify-between pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Value Summary (INR)</h2>
              <p className="text-xs text-slate-500">Live aggregation across Store, Purchase, Sales, and HR</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('accounts')}
              className="text-xs font-medium text-teal-700 hover:underline whitespace-nowrap"
            >
              Open GST Ledger
            </button>
          </div>
          <div className="h-64 mt-4 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={flowChartData} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" vertical={false} />
                <XAxis
                  dataKey="stage"
                  tick={{ fill: '#475569', fontSize: 11 }}
                  axisLine={{ stroke: '#CBD5E1' }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: '#475569', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => (v >= 100000 ? `${(v / 100000).toFixed(1)}L` : `${Math.round(v / 1000)}k`)}
                />
                <Tooltip
                  formatter={(value: unknown) => [formatINR(Number(value)), 'Amount']}
                  contentStyle={{
                    borderColor: '#E2E8F0',
                    borderRadius: '6px',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="amount" fill="#0F766E" radius={[4, 4, 0, 0]} maxBarSize={48} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-lg p-6 flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Connected ERP Workflows</h2>
            <p className="mt-1 text-xs text-slate-500">
              Each stage automatically carries forward data from the previous document.
            </p>

            <div className="mt-5 space-y-5">
              <div>
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-900">Purchase-to-Pay</span>
                  <button
                    type="button"
                    onClick={() => onNavigate('purchase')}
                    className="text-teal-700 hover:underline font-medium"
                  >
                    Open module
                  </button>
                </div>
                <p className="mt-1.5 text-xs font-mono text-slate-600 leading-relaxed">
                  Indent → PO → Gate In → QC → GRN (+Stock) → Vendor Bill (GST/TDS) → Payment
                </p>
                <p className="mt-1 text-xs text-slate-500 tabular-nums">
                  {data.purchaseDocs.length} documents recorded
                </p>
              </div>

              <div className="border-t border-slate-100 pt-4">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-900">Lead-to-Cash</span>
                  <button
                    type="button"
                    onClick={() => onNavigate('sales')}
                    className="text-teal-700 hover:underline font-medium"
                  >
                    Open module
                  </button>
                </div>
                <p className="mt-1.5 text-xs font-mono text-slate-600 leading-relaxed">
                  Lead → Quotation → Sales Order → Dispatch (-Stock) → GST Invoice → Gate Out → Receipt
                </p>
                <p className="mt-1 text-xs text-slate-500 tabular-nums">
                  {data.salesDocs.length} documents recorded
                </p>
              </div>

              <div className="border-t border-slate-100 pt-4">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-900">Shop Floor &amp; People</span>
                  <button
                    type="button"
                    onClick={() => onNavigate('production')}
                    className="text-teal-700 hover:underline font-medium"
                  >
                    Production
                  </button>
                </div>
                <p className="mt-1.5 text-xs text-slate-600 tabular-nums">
                  {data.workOrders.length} Work Orders · {data.employees.length} Employees · {data.projects.length} Active Projects
                </p>
              </div>
            </div>
          </div>

          <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between text-xs">
            <span className="text-slate-500">Monthly net payroll estimate</span>
            <span className="font-mono font-medium text-slate-900 tabular-nums">
              {formatINR(stats.monthlyPayroll)}
            </span>
          </div>
        </div>
      </div>

      {/* Low Stock Alerts + Recent Audit Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Minimum Stock Alerts</h2>
            <button
              type="button"
              onClick={() => onNavigate('store')}
              className="text-xs font-medium text-teal-700 hover:underline"
            >
              View inventory
            </button>
          </div>
          {stats.lowStock.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">
              {data.items.length === 0
                ? 'No items added yet. Load sample data or create an item in Store.'
                : 'All inventory items are currently above minimum stock levels.'}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                  <tr>
                    <th className="text-left font-medium px-5 py-2.5">Item</th>
                    <th className="text-right font-medium px-4 py-2.5">On Hand</th>
                    <th className="text-right font-medium px-5 py-2.5">Min Level</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {stats.lowStock.map((item) => (
                    <tr key={item.id} className="hover:bg-slate-50">
                      <td className="px-5 py-2.5">
                        <div className="font-medium text-slate-900">{item.name}</div>
                        <div className="text-xs text-slate-500 font-mono">
                          {item.sku} · HSN {item.hsnCode || '—'}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-red-700 font-medium">
                        {formatNumber(item.stockQty)} {item.unit}
                      </td>
                      <td className="px-5 py-2.5 text-right font-mono tabular-nums text-slate-600">
                        {formatNumber(item.minStock)} {item.unit}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Recent Audit Log</h2>
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className="text-xs font-medium text-teal-700 hover:underline"
            >
              Full log
            </button>
          </div>
          {recentAudit.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">
              Actions across Purchase, Sales, Gate, Store, and Accounts will be recorded here automatically.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                  <tr>
                    <th className="text-left font-medium px-5 py-2.5">Module / Action</th>
                    <th className="text-left font-medium px-4 py-2.5">Summary</th>
                    <th className="text-right font-medium px-5 py-2.5">Reference</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {recentAudit.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50">
                      <td className="px-5 py-2.5 whitespace-nowrap">
                        <span className="text-slate-900 font-medium">{log.module}</span>
                        <span className="text-slate-400 mx-1.5">·</span>
                        <span className={statusTextClass('completed')}>{formatLabel(log.action)}</span>
                      </td>
                      <td className="px-4 py-2.5 text-slate-600 truncate max-w-[200px]">{log.summary}</td>
                      <td className="px-5 py-2.5 text-right font-mono text-xs text-slate-500 whitespace-nowrap">
                        {log.docNo || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
