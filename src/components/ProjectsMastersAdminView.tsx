import React, { useState } from 'react';
import { Plus, CheckCircle2 } from 'lucide-react';
import { ERPDataState, Party, Project, Workspace } from '../types/erp';
import { createParty, createProject, updateProject, saveWorkspace } from '../lib/erpService';
import { formatINR, INDIAN_STATES, addDaysISO, makeDocNo, formatShortDate } from '../lib/formatters';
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

export function ProjectsView({
  data,
  onRefresh,
}: {
  data: ERPDataState;
  onRefresh: () => Promise<void>;
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    name: '',
    clientName: '',
    assignedTo: '',
    deadline: addDaysISO(30),
    budget: '100000',
    spentCost: '0',
    notes: '',
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    setBusy(true);
    try {
      await createProject({
        code: makeDocNo('PRJ'),
        name: form.name,
        clientName: form.clientName,
        assignedTo: form.assignedTo,
        deadline: form.deadline,
        budget: Number(form.budget) || 0,
        spentCost: Number(form.spentCost) || 0,
        status: 'active',
        notes: form.notes,
      });
      await onRefresh();
      setModalOpen(false);
      setForm({ name: '', clientName: '', assignedTo: '', deadline: addDaysISO(30), budget: '100000', spentCost: '0', notes: '' });
    } finally {
      setBusy(false);
    }
  };

  const markCompleted = async (p: Project) => {
    await updateProject(p.id, { status: 'completed' }, p.code);
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Projects &amp; Team"
        subtitle="Project assignments, deadlines, budgets, and project-wise cost tracking"
        action={
          <button type="button" onClick={() => setModalOpen(true)} className={`inline-flex items-center gap-1.5 ${btnPrimaryCls}`}>
            <Plus className="w-4 h-4" />
            <span>New Project</span>
          </button>
        }
      />

      {data.projects.length === 0 ? (
        <EmptyState
          title="No projects tracked yet"
          description="Create customer projects or internal plant initiatives to track deadlines and actual cost vs budget."
          actionLabel="Create First Project"
          onAction={() => setModalOpen(true)}
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <tr>
                  <th className="text-left font-medium px-4 py-3">Project</th>
                  <th className="text-left font-medium px-4 py-3">Client / Owner</th>
                  <th className="text-left font-medium px-4 py-3">Deadline</th>
                  <th className="text-right font-medium px-4 py-3">Spent / Budget</th>
                  <th className="text-left font-medium px-4 py-3">Status</th>
                  <th className="text-right font-medium px-4 py-3">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.projects.map((p) => {
                  const pct = p.budget > 0 ? Math.min(100, Math.round((p.spentCost / p.budget) * 100)) : 0;
                  return (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">{p.name}</div>
                        <div className="text-xs font-mono text-slate-500">{p.code}</div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="text-slate-800">{p.clientName || 'Internal'}</div>
                        <div className="text-xs text-slate-500">Lead: {p.assignedTo || 'Unassigned'}</div>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-600 whitespace-nowrap">
                        {p.deadline || '—'}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs tabular-nums whitespace-nowrap">
                        <div className="text-slate-900 font-medium">
                          {formatINR(p.spentCost)} / {formatINR(p.budget)}
                        </div>
                        <div className={pct > 90 ? 'text-amber-700' : 'text-slate-500'}>{pct}% utilized</div>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <span className={statusTextClass(p.status)}>{formatLabel(p.status)}</span>
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {p.status !== 'completed' ? (
                          <button
                            type="button"
                            onClick={() => markCompleted(p)}
                            className="text-xs font-medium text-teal-700 hover:text-teal-900"
                          >
                            Mark Completed
                          </button>
                        ) : (
                          <span className="text-xs text-slate-400">Done</span>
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

      <Modal open={modalOpen} title="Create Project" onClose={() => setModalOpen(false)}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Project Name" required>
              <input type="text" required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} className={inputCls} />
            </Field>
            <Field label="Client Name">
              <input type="text" value={form.clientName} onChange={(e) => setForm((f) => ({ ...f, clientName: e.target.value }))} className={inputCls} />
            </Field>
            <Field label="Assigned Team Lead">
              <input type="text" value={form.assignedTo} onChange={(e) => setForm((f) => ({ ...f, assignedTo: e.target.value }))} className={inputCls} />
            </Field>
            <Field label="Deadline">
              <input type="date" value={form.deadline} onChange={(e) => setForm((f) => ({ ...f, deadline: e.target.value }))} className={inputCls} />
            </Field>
            <Field label="Budget (INR)">
              <input type="number" min="0" value={form.budget} onChange={(e) => setForm((f) => ({ ...f, budget: e.target.value }))} className={`${inputCls} font-mono`} />
            </Field>
            <Field label="Spent Cost (INR)">
              <input type="number" min="0" value={form.spentCost} onChange={(e) => setForm((f) => ({ ...f, spentCost: e.target.value }))} className={`${inputCls} font-mono`} />
            </Field>
          </div>
          <Field label="Scope / Notes">
            <input type="text" value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} className={inputCls} />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" disabled={busy} className={btnPrimaryCls}>{busy ? 'Saving...' : 'Create Project'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function MastersView({
  data,
  onRefresh,
}: {
  data: ERPDataState;
  onRefresh: () => Promise<void>;
}) {
  const [partyFilter, setPartyFilter] = useState<'all' | 'vendor' | 'customer'>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    partyType: 'vendor' as Party['partyType'],
    name: '',
    gstin: '',
    state: data.workspace?.state || 'Maharashtra',
    phone: '',
    email: '',
    address: '',
    paymentTermsDays: '30',
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    setBusy(true);
    try {
      await createParty({
        partyType: form.partyType,
        name: form.name,
        gstin: form.gstin,
        state: form.state,
        phone: form.phone,
        email: form.email,
        address: form.address,
        paymentTermsDays: Number(form.paymentTermsDays) || 30,
      });
      await onRefresh();
      setModalOpen(false);
      setForm({
        partyType: 'vendor', name: '', gstin: '', state: data.workspace?.state || 'Maharashtra',
        phone: '', email: '', address: '', paymentTermsDays: '30',
      });
    } finally {
      setBusy(false);
    }
  };

  const filtered = data.parties.filter((p) => partyFilter === 'all' || p.partyType === partyFilter);

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Vendors &amp; Customers Master"
        subtitle="Central directory with GSTIN, state (used for automatic CGST/SGST vs IGST), and credit terms"
        action={
          <button type="button" onClick={() => setModalOpen(true)} className={`inline-flex items-center gap-1.5 ${btnPrimaryCls}`}>
            <Plus className="w-4 h-4" />
            <span>Add Party</span>
          </button>
        }
      />

      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
        {(['all', 'vendor', 'customer'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setPartyFilter(tab)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              partyFilter === tab ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {tab === 'all' ? 'All Parties' : `${formatLabel(tab)}s`}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No vendors or customers yet"
          description="Add your suppliers and buyers once so every PO, Quotation, and GST Invoice auto-fills their GSTIN and state."
          actionLabel="Add First Party"
          onAction={() => setModalOpen(true)}
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <tr>
                  <th className="text-left font-medium px-4 py-3">Legal Name</th>
                  <th className="text-left font-medium px-4 py-3">Type</th>
                  <th className="text-left font-medium px-4 py-3">GSTIN / State</th>
                  <th className="text-left font-medium px-4 py-3">Contact</th>
                  <th className="text-right font-medium px-4 py-3">Credit Terms</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{p.name}</div>
                      <div className="text-xs text-slate-500">{p.address || '—'}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-700 whitespace-nowrap">{formatLabel(p.partyType)}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-700 whitespace-nowrap">
                      <div>{p.gstin || 'Unregistered'}</div>
                      <div className="font-sans text-slate-500">{p.state}</div>
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      <div>{p.phone || '—'}</div>
                      <div>{p.email || '—'}</div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                      {p.paymentTermsDays} days
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal open={modalOpen} title="Add Vendor or Customer" onClose={() => setModalOpen(false)}>
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Party Type">
              <select
                value={form.partyType}
                onChange={(e) => setForm((f) => ({ ...f, partyType: e.target.value as Party['partyType'] }))}
                className={inputCls}
              >
                <option value="vendor">Vendor (Supplier)</option>
                <option value="customer">Customer (Buyer)</option>
              </select>
            </Field>
            <Field label="Company / Party Name" required>
              <input type="text" required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} className={inputCls} />
            </Field>
            <Field label="GSTIN">
              <input type="text" value={form.gstin} onChange={(e) => setForm((f) => ({ ...f, gstin: e.target.value }))} className={`${inputCls} font-mono`} placeholder="27AAACK4120E1Z2" />
            </Field>
            <Field label="State">
              <select value={form.state} onChange={(e) => setForm((f) => ({ ...f, state: e.target.value }))} className={inputCls}>
                {INDIAN_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </Field>
            <Field label="Phone">
              <input type="text" value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} className={inputCls} />
            </Field>
            <Field label="Email">
              <input type="email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} className={inputCls} />
            </Field>
            <Field label="Payment Terms (Days)">
              <input type="number" min="0" max="365" value={form.paymentTermsDays} onChange={(e) => setForm((f) => ({ ...f, paymentTermsDays: e.target.value }))} className={`${inputCls} font-mono`} />
            </Field>
          </div>
          <Field label="Address">
            <input type="text" value={form.address} onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))} className={inputCls} />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondaryCls}>Cancel</button>
            <button type="submit" disabled={busy} className={btnPrimaryCls}>{busy ? 'Saving...' : 'Save Party'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function AdminSettingsView({
  data,
  onRefresh,
  userEmail,
}: {
  data: ERPDataState;
  onRefresh: () => Promise<void>;
  userEmail: string;
}) {
  const [busy, setBusy] = useState(false);
  const [savedMsg, setSavedMsg] = useState('');
  const [form, setForm] = useState({
    companyName: data.workspace?.companyName || '',
    gstin: data.workspace?.gstin || '',
    state: data.workspace?.state || 'Maharashtra',
    financialYear: data.workspace?.financialYear || '2026-27',
    businessType: (data.workspace?.businessType || 'both') as Workspace['businessType'],
    address: data.workspace?.address || '',
  });

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.companyName.trim()) return;
    setBusy(true);
    setSavedMsg('');
    try {
      await saveWorkspace(form, Boolean(data.workspace));
      await onRefresh();
      setSavedMsg('Company GST settings updated successfully.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-8">
      <SectionHeader
        title="Admin, Company Settings &amp; Audit Log"
        subtitle="Configure legal GST entity, home state (drives CGST/SGST vs IGST), and review immutable audit trails"
      />

      {savedMsg && (
        <div className="flex items-center gap-2 px-4 py-3 text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{savedMsg}</span>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <h3 className="text-sm font-semibold text-slate-900">Company &amp; GST Configuration</h3>
          <span className="text-xs text-slate-500">Signed in as {userEmail}</span>
        </div>
        <form onSubmit={handleSave} className="mt-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <Field label="Company Legal Name" required>
              <input
                type="text"
                required
                value={form.companyName}
                onChange={(e) => setForm((f) => ({ ...f, companyName: e.target.value }))}
                className={inputCls}
                placeholder="e.g. Shreeji Precision Works Pvt. Ltd."
              />
            </Field>
            <Field label="Company GSTIN">
              <input
                type="text"
                value={form.gstin}
                onChange={(e) => setForm((f) => ({ ...f, gstin: e.target.value }))}
                className={`${inputCls} font-mono`}
                placeholder="27AABCS1429B1Z5"
              />
            </Field>
            <Field label="Registered State">
              <select
                value={form.state}
                onChange={(e) => setForm((f) => ({ ...f, state: e.target.value }))}
                className={inputCls}
              >
                {INDIAN_STATES.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </Field>
            <Field label="Financial Year">
              <input
                type="text"
                value={form.financialYear}
                onChange={(e) => setForm((f) => ({ ...f, financialYear: e.target.value }))}
                className={`${inputCls} font-mono`}
              />
            </Field>
            <Field label="Business Type">
              <select
                value={form.businessType}
                onChange={(e) => setForm((f) => ({ ...f, businessType: e.target.value as Workspace['businessType'] }))}
                className={inputCls}
              >
                <option value="manufacturing">Manufacturing</option>
                <option value="trading">Trading</option>
                <option value="both">Manufacturing &amp; Trading</option>
              </select>
            </Field>
          </div>
          <Field label="Registered Factory / Office Address">
            <input
              type="text"
              value={form.address}
              onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
              className={inputCls}
            />
          </Field>
          <div className="flex justify-end">
            <button type="submit" disabled={busy} className={btnPrimaryCls}>
              {busy ? 'Saving...' : 'Save Company Settings'}
            </button>
          </div>
        </form>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900">Immutable Audit Log</h3>
          <p className="text-xs text-slate-500 mt-0.5">Append-only record of every ERP transaction and status change</p>
        </div>
        {data.auditLogs.length === 0 ? (
          <p className="p-6 text-sm text-slate-500">No audit entries recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <tr>
                  <th className="text-left font-medium px-4 py-2.5">Date</th>
                  <th className="text-left font-medium px-4 py-2.5">Module</th>
                  <th className="text-left font-medium px-4 py-2.5">Action</th>
                  <th className="text-left font-medium px-4 py-2.5">Reference</th>
                  <th className="text-left font-medium px-4 py-2.5">Summary</th>
                  <th className="text-left font-medium px-4 py-2.5">User</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.auditLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-500 whitespace-nowrap">
                      {formatShortDate(log.createdAt)}
                    </td>
                    <td className="px-4 py-2.5 text-slate-800 whitespace-nowrap">{log.module}</td>
                    <td className="px-4 py-2.5 font-medium text-slate-900 whitespace-nowrap">{log.action}</td>
                    <td className="px-4 py-2.5 font-mono text-xs text-slate-600 whitespace-nowrap">{log.docNo || '—'}</td>
                    <td className="px-4 py-2.5 text-slate-600">{log.summary}</td>
                    <td className="px-4 py-2.5 text-xs text-slate-500 whitespace-nowrap">{log.actorEmail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
