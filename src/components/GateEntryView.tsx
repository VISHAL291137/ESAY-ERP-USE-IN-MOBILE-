import React, { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { ERPDataState, GateEntry } from '../types/erp';
import { createGateEntry, updateGateStatus } from '../lib/erpService';
import { makeDocNo } from '../lib/formatters';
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

export function GateEntryView({
  data,
  onRefresh,
}: {
  data: ERPDataState;
  onRefresh: () => Promise<void>;
}) {
  const [filter, setFilter] = useState<'all' | 'inward' | 'outward' | 'visitor' | 'returnable'>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    direction: 'inward' as GateEntry['direction'],
    passType: 'non_returnable' as GateEntry['passType'],
    vehicleNo: '',
    driverName: '',
    partyName: '',
    itemSummary: '',
    qtySummary: '',
    refDocNo: '',
    purpose: '',
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.partyName.trim()) return;
    setBusy(true);
    try {
      const prefix = form.passType === 'returnable' ? 'GP-RET' : form.direction === 'visitor' ? 'VIS' : 'GE';
      await createGateEntry({
        entryNo: makeDocNo(prefix),
        direction: form.direction,
        passType: form.passType,
        vehicleNo: form.vehicleNo,
        driverName: form.driverName,
        partyName: form.partyName,
        itemSummary: form.itemSummary,
        qtySummary: form.qtySummary,
        refDocNo: form.refDocNo,
        purpose: form.purpose,
        status: form.passType === 'returnable' || form.direction === 'visitor' ? 'open' : 'closed',
      });
      await onRefresh();
      setModalOpen(false);
      setForm({
        direction: 'inward',
        passType: 'non_returnable',
        vehicleNo: '',
        driverName: '',
        partyName: '',
        itemSummary: '',
        qtySummary: '',
        refDocNo: '',
        purpose: '',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleStatusChange = async (entry: GateEntry, next: GateEntry['status']) => {
    await updateGateStatus(entry.id, next, entry.entryNo);
    await onRefresh();
  };

  const filtered = useMemo(() => {
    return data.gateEntries.filter((g) => {
      if (filter === 'all') return true;
      if (filter === 'returnable') return g.passType === 'returnable';
      return g.direction === filter;
    });
  }, [data.gateEntries, filter]);

  return (
    <div className="space-y-6">
      <SectionHeader
        title="Gate Entry &amp; Gate Pass"
        subtitle="Material inward/outward, returnable and non-returnable gate passes, vehicle and visitor register"
        action={
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className={`inline-flex items-center gap-1.5 ${btnPrimaryCls}`}
          >
            <Plus className="w-4 h-4" />
            <span>New Gate Entry</span>
          </button>
        }
      />

      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
        {(['all', 'inward', 'outward', 'returnable', 'visitor'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setFilter(tab)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              filter === tab ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {formatLabel(tab)}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          title="No gate entries recorded"
          description="Log material movements, vehicle numbers, visitor passes, and returnable job-work challans."
          actionLabel="Log First Gate Entry"
          onAction={() => setModalOpen(true)}
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                <tr>
                  <th className="text-left font-medium px-4 py-3">Pass No</th>
                  <th className="text-left font-medium px-4 py-3">Movement</th>
                  <th className="text-left font-medium px-4 py-3">Party &amp; Driver</th>
                  <th className="text-left font-medium px-4 py-3">Vehicle / Material</th>
                  <th className="text-left font-medium px-4 py-3">Ref Doc</th>
                  <th className="text-left font-medium px-4 py-3">Status</th>
                  <th className="text-right font-medium px-4 py-3">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((g) => (
                  <tr key={g.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono text-xs font-medium text-slate-900 whitespace-nowrap">
                      {g.entryNo}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-slate-700">
                      {formatLabel(g.direction)} · {formatLabel(g.passType)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{g.partyName}</div>
                      <div className="text-xs text-slate-500">{g.driverName || '—'}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-mono text-xs text-slate-800">{g.vehicleNo || 'Walk-in'}</div>
                      <div className="text-xs text-slate-500">
                        {g.itemSummary || g.purpose || '—'} {g.qtySummary ? `· ${g.qtySummary}` : ''}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600 whitespace-nowrap">
                      {g.refDocNo || '—'}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className={statusTextClass(g.status)}>{formatLabel(g.status)}</span>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      {g.status === 'open' ? (
                        <button
                          type="button"
                          onClick={() => handleStatusChange(g, g.passType === 'returnable' ? 'returned' : 'closed')}
                          className="text-xs font-medium text-teal-700 hover:text-teal-900"
                        >
                          {g.passType === 'returnable' ? 'Mark Returned' : 'Close Pass'}
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">Done</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal open={modalOpen} title="Log Gate Entry / Gate Pass" onClose={() => setModalOpen(false)}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Movement Type">
              <select
                value={form.direction}
                onChange={(e) => {
                  const dir = e.target.value as GateEntry['direction'];
                  setForm((f) => ({
                    ...f,
                    direction: dir,
                    passType: dir === 'visitor' ? 'visitor' : f.passType === 'visitor' ? 'non_returnable' : f.passType,
                  }));
                }}
                className={inputCls}
              >
                <option value="inward">Material Inward</option>
                <option value="outward">Material Outward</option>
                <option value="visitor">Visitor Entry</option>
              </select>
            </Field>
            <Field label="Pass Category">
              <select
                value={form.passType}
                onChange={(e) => setForm((f) => ({ ...f, passType: e.target.value as GateEntry['passType'] }))}
                className={inputCls}
              >
                <option value="non_returnable">Non-Returnable</option>
                <option value="returnable">Returnable (RGP)</option>
                <option value="visitor">Visitor Pass</option>
              </select>
            </Field>
            <Field label="Party / Visitor Organization" required>
              <input
                type="text"
                required
                value={form.partyName}
                onChange={(e) => setForm((f) => ({ ...f, partyName: e.target.value }))}
                className={inputCls}
              />
            </Field>
            <Field label="Vehicle Number">
              <input
                type="text"
                value={form.vehicleNo}
                onChange={(e) => setForm((f) => ({ ...f, vehicleNo: e.target.value }))}
                className={`${inputCls} font-mono`}
                placeholder="MH-14-HG-9021"
              />
            </Field>
            <Field label="Driver / Visitor Name">
              <input
                type="text"
                value={form.driverName}
                onChange={(e) => setForm((f) => ({ ...f, driverName: e.target.value }))}
                className={inputCls}
              />
            </Field>
            <Field label="Reference PO / Invoice / Job Work No">
              <input
                type="text"
                value={form.refDocNo}
                onChange={(e) => setForm((f) => ({ ...f, refDocNo: e.target.value }))}
                className={`${inputCls} font-mono`}
              />
            </Field>
            <Field label="Material Summary">
              <input
                type="text"
                value={form.itemSummary}
                onChange={(e) => setForm((f) => ({ ...f, itemSummary: e.target.value }))}
                className={inputCls}
              />
            </Field>
            <Field label="Quantity Summary">
              <input
                type="text"
                value={form.qtySummary}
                onChange={(e) => setForm((f) => ({ ...f, qtySummary: e.target.value }))}
                className={inputCls}
                placeholder="e.g. 45 Nos"
              />
            </Field>
          </div>
          <Field label="Purpose / Remarks">
            <input
              type="text"
              value={form.purpose}
              onChange={(e) => setForm((f) => ({ ...f, purpose: e.target.value }))}
              className={inputCls}
            />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setModalOpen(false)} className={btnSecondaryCls}>
              Cancel
            </button>
            <button type="submit" disabled={busy} className={btnPrimaryCls}>
              {busy ? 'Saving...' : 'Save Gate Entry'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
