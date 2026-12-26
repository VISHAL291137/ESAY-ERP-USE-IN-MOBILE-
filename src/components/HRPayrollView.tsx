import React, { useMemo, useState } from 'react';
import { Plus, Download, CheckCircle2 } from 'lucide-react';
import { ERPDataState, Employee } from '../types/erp';
import { createEmployee, updateEmployeeAttendance, createLedgerEntry } from '../lib/erpService';
import { formatINR, computePayrollRow, todayISO, makeDocNo, downloadCSV } from '../lib/formatters';
import {
  SectionHeader,
  EmptyState,
  Modal,
  Field,
  inputCls,
  btnPrimaryCls,
  btnSecondaryCls,
} from './ui';

export function HRPayrollView({
  data,
  onRefresh,
}: {
  data: ERPDataState;
  onRefresh: () => Promise<void>;
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [attModal, setAttModal] = useState<Employee | null>(null);
  const [attPresent, setAttPresent] = useState('30');
  const [attLeave, setAttLeave] = useState('0');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');

  const [form, setForm] = useState({
    empCode: '',
    name: '',
    department: 'Production',
    designation: '',
    basicSalary: '20000',
    hra: '8000',
    pfApplicable: true,
    esiApplicable: false,
    daysInMonth: '30',
    daysPresent: '30',
    leaveDays: '0',
  });

  const totals = useMemo(() => {
    return data.employees
      .filter((e) => e.status === 'active')
      .reduce(
        (acc, emp) => {
          const r = computePayrollRow(emp);
          return {
            gross: acc.gross + r.gross,
            pf: acc.pf + r.pfEmployee,
            esi: acc.esi + r.esiEmployee,
            net: acc.net + r.net,
          };
        },
        { gross: 0, pf: 0, esi: 0, net: 0 }
      );
  }, [data.employees]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.empCode.trim()) return;
    setBusy(true);
    try {
      await createEmployee({
        empCode: form.empCode.toUpperCase(),
        name: form.name,
        department: form.department,
        designation: form.designation || 'Executive',
        basicSalary: Number(form.basicSalary) || 0,
        hra: Number(form.hra) || 0,
        pfApplicable: form.pfApplicable,
        esiApplicable: form.esiApplicable,
        daysInMonth: Number(form.daysInMonth) || 30,
        daysPresent: Number(form.daysPresent) || 0,
        leaveDays: Number(form.leaveDays) || 0,
        status: 'active',
      });
      await onRefresh();
      setModalOpen(false);
      setForm({
        empCode: '', name: '', department: 'Production', designation: '',
        basicSalary: '20000', hra: '8000', pfApplicable: true, esiApplicable: false,
        daysInMonth: '30', daysPresent: '30', leaveDays: '0',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleAttendanceSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!attModal) return;
    setBusy(true);
    try {
      await updateEmployeeAttendance(attModal.id, Number(attPresent) || 0, Number(attLeave) || 0, attModal.empCode);
      await onRefresh();
      setAttModal(null);
    } finally {
      setBusy(false);
    }
  };

  const postPayrollToAccounts = async () => {
    if (totals.net <= 0) return;
    setBusy(true);
    try {
      await createLedgerEntry({
        voucherNo: makeDocNo('PAYROLL'),
        voucherDate: todayISO(),
        voucherType: 'payroll',
        accountHead: 'Salary & Wages Expense',
        partyName: `${data.employees.length} Active Staff`,
        debit: totals.gross,
        credit: 0,
        gstType: 'none',
        taxableValue: 0,
        gstAmount: 0,
        tdsAmount: 0,
        refDocId: '',
        narration: `Monthly payroll posted (PF: ${formatINR(totals.pf)}, ESI: ${formatINR(totals.esi)}, Net: ${formatINR(totals.net)})`,
      });
      await onRefresh();
      setFeedback(`Posted monthly payroll (${formatINR(totals.gross)} gross / ${formatINR(totals.net)} net) to Accounts Ledger.`);
    } finally {
      setBusy(false);
    }
  };

  const exportCSV = () => {
    downloadCSV(
      'bharatflow-payroll.csv',
      ['Code', 'Name', 'Department', 'Designation', 'Days Present', 'Leave', 'Gross Salary', 'PF (12%)', 'ESI (0.75%)', 'Net Pay'],
      data.employees.map((e) => {
        const r = computePayrollRow(e);
        return [e.empCode, e.name, e.department, e.designation, e.daysPresent, e.leaveDays, r.gross, r.pfEmployee, r.esiEmployee, r.net];
      })
    );
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="HR &amp; Payroll"
        subtitle="Employee master, attendance, leave tracking, and monthly PF (12% capped ₹15k) &amp; ESI (0.75% ≤ ₹21k) calculation"
        action={
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={exportCSV} className={`inline-flex items-center gap-1.5 ${btnSecondaryCls}`}>
              <Download className="w-4 h-4" />
              <span>Export Sheet</span>
            </button>
            <button type="button" onClick={postPayrollToAccounts} disabled={busy || totals.net <= 0} className={btnSecondaryCls}>
              Post to Accounts
            </button>
            <button type="button" onClick={() => setModalOpen(true)} className={`inline-flex items-center gap-1.5 ${btnPrimaryCls}`}>
              <Plus className="w-4 h-4" />
              <span>Add Employee</span>
            </button>
          </div>
        }
      />

      {feedback && (
        <div className="flex items-center gap-2 px-4 py-3 text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 rounded-lg bg-white divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-4">
          <p className="text-xs text-slate-500">Gross Payroll</p>
          <p className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-900">{formatINR(totals.gross)}</p>
        </div>
        <div className="p-4">
          <p className="text-xs text-slate-500">Employee PF Total</p>
          <p className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-900">{formatINR(totals.pf)}</p>
        </div>
        <div className="p-4">
          <p className="text-xs text-slate-500">Employee ESI Total</p>
          <p className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-900">{formatINR(totals.esi)}</p>
        </div>
        <div className="p-4">
          <p className="text-xs text-slate-500">Net Take-Home Payable</p>
          <p className="mt-1 text-lg font-semibold font-mono tabular-nums text-teal-700">{formatINR(totals.net)}</p>
        </div>
      </div>

      {data.employees.length === 0 ? (
        <EmptyState
          title="No employees added yet"
          description="Add staff with basic salary, HRA, PF/ESI applicability, and attendance to compute monthly payroll automatically."
          actionLabel="Add First Employee"
          onAction={() => setModalOpen(true)}
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <tr>
                  <th className="text-left font-medium px-4 py-3">Employee</th>
                  <th className="text-left font-medium px-4 py-3">Department</th>
                  <th className="text-right font-medium px-4 py-3">Attendance</th>
                  <th className="text-right font-medium px-4 py-3">Gross</th>
                  <th className="text-right font-medium px-4 py-3">PF / ESI</th>
                  <th className="text-right font-medium px-4 py-3">Net Pay</th>
                  <th className="text-right font-medium px-4 py-3">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.employees.map((emp) => {
                  const p = computePayrollRow(emp);
                  return (
                    <tr key={emp.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{emp.name}</div>
                        <div className="text-xs font-mono text-slate-500">{emp.empCode} · {emp.designation}</div>
                      </td>
                      <td className="px-4 py-3 text-slate-700 whitespace-nowrap">{emp.department}</td>
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                        <div>{emp.daysPresent} / {emp.daysInMonth} days</div>
                        <div className="text-slate-500">Leave: {emp.leaveDays}</div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap">{formatINR(p.gross)}</td>
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
                        PF {formatINR(p.pfEmployee)} · ESI {formatINR(p.esiEmployee)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {formatINR(p.net)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => {
                            setAttModal(emp);
                            setAttPresent(String(emp.daysPresent));
                            setAttLeave(String(emp.leaveDays));
                          }}
                          className="text-xs font-medium text-teal-700 hover:text-teal-900"
                        >
                          Attendance
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal open={modalOpen} title="Add Employee" onClose={() => setModalOpen(false)}>
        <form onSubmit={handleAdd} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Employee Code" required>
              <input
                type="text"
                required
                value={form.empCode}
                onChange={(e) => setForm((f) => ({ ...f, empCode: e.target.value }))}
                className={`${inputCls} font-mono`}
                placeholder="EMP-004"
              />
            </Field>
            <Field label="Full Name" required>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                className={inputCls}
              />
            </Field>
            <Field label="Department">
              <input
                type="text"
                value={form.department}
                onChange={(e) => setForm((f) => ({ ...f, department: e.target.value }))}
                className={inputCls}
              />
            </Field>
            <Field label="Designation">
              <input
                type="text"
                value={form.designation}
                onChange={(e) => setForm((f) => ({ ...f, designation: e.target.value }))}
                className={inputCls}
              />
            </Field>
            <Field label="Monthly Basic Salary (INR)" required>
              <input
                type="number"
                min="0"
                required
                value={form.basicSalary}
                onChange={(e) => setForm((f) => ({ ...f, basicSalary: e.target.value }))}
                className={`${inputCls} font-mono`}
              />
            </Field>
            <Field label="Monthly HRA (INR)">
              <input
                type="number"
                min="0"
                value={form.hra}
                onChange={(e) => setForm((f) => ({ ...f, hra: e.target.value }))}
                className={`${inputCls} font-mono`}
              />
            </Field>
            <Field label="Days Present">
              <input
                type="number"
                min="0"
                max="31"
                value={form.daysPresent}
                onChange={(e) => setForm((f) => ({ ...f, daysPresent: e.target.value }))}
                className={`${inputCls} font-mono`}
              />
            </Field>
            <Field label="Leave Days">
              <input
                type="number"
                min="0"
                max="31"
                value={form.leaveDays}
                onChange={(e) => setForm((f) => ({ ...f, leaveDays: e.target.value }))}
                className={`${inputCls} font-mono`}
              />
            </Field>
          </div>
          <div className="flex items-center gap-6 pt-1 text-sm text-slate-700">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.pfApplicable}
                onChange={(e) => setForm((f) => ({ ...f, pfApplicable: e.target.checked }))}
                className="rounded border-slate-300 text-teal-700"
              />
              <span>PF Applicable (12%)</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={form.esiApplicable}
                onChange={(e) => setForm((f) => ({ ...f, esiApplicable: e.target.checked }))}
                className="rounded border-slate-300 text-teal-700"
              />
              <span>ESI Applicable (0.75%)</span>
            </label>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondaryCls}>
              Cancel
            </button>
            <button type="submit" disabled={busy} className={btnPrimaryCls}>
              {busy ? 'Saving...' : 'Save Employee'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(attModal)}
        title={`Update Attendance — ${attModal?.name || ''}`}
        onClose={() => setAttModal(null)}
      >
        <form onSubmit={handleAttendanceSave} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <Field label="Days Present" required>
              <input
                type="number"
                min="0"
                max="31"
                required
                value={attPresent}
                onChange={(e) => setAttPresent(e.target.value)}
                className={`${inputCls} font-mono`}
              />
            </Field>
            <Field label="Leave Days">
              <input
                type="number"
                min="0"
                max="31"
                value={attLeave}
                onChange={(e) => setAttLeave(e.target.value)}
                className={`${inputCls} font-mono`}
              />
            </Field>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAttModal(null)} className={btnSecondaryCls}>
              Cancel
            </button>
            <button type="submit" disabled={busy} className={btnPrimaryCls}>
              {busy ? 'Saving...' : 'Save Attendance'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
