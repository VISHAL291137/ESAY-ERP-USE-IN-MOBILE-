import React, { useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';
import { ArrowRight, Building2 } from 'lucide-react';

export function SignInView() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [imgFailed, setImgFailed] = useState(false);

  const handleSignIn = async () => {
    setBusy(true);
    setError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in with Google.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-white">
      <div className="lg:col-span-6 flex flex-col justify-between px-8 py-10 sm:px-14 lg:px-20">
        <div>
          <span className="text-lg font-bold tracking-tight text-slate-900 font-display">
            BharatFlow ERP
          </span>
        </div>

        <div className="max-w-md my-12">
          <p className="text-xs font-medium text-teal-700">
            Manufacturing &amp; Trading Operations · India GST
          </p>
          <h1
            className="mt-3 text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900 leading-tight"
            style={{ textWrap: 'balance' }}
          >
            One connected workspace from gate entry to GST ledger.
          </h1>
          <p className="mt-4 text-sm sm:text-base text-slate-600 leading-relaxed">
            Run Purchase, Quality Check, Store, Sales, Production, Accounts, HR Payroll, and Projects
            without retyping data between stages. Every step carries forward quantities, HSN codes,
            rates, and GST automatically.
          </p>

          <div className="mt-8 space-y-3 border-t border-slate-200 pt-6 text-xs text-slate-600">
            <div className="flex items-start justify-between gap-4">
              <span className="font-medium text-slate-900">Purchase Chain</span>
              <span className="font-mono text-right">Indent → PO → Gate → QC → GRN → Bill → Payment</span>
            </div>
            <div className="flex items-start justify-between gap-4">
              <span className="font-medium text-slate-900">Sales Chain</span>
              <span className="font-mono text-right">Lead → Quote → SO → Dispatch → GST Invoice → Gate → Receipt</span>
            </div>
          </div>

          <div className="mt-8">
            <button
              type="button"
              onClick={handleSignIn}
              disabled={busy}
              className="inline-flex items-center justify-center gap-2.5 w-full sm:w-auto px-6 py-3 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors disabled:opacity-60"
            >
              <span>{busy ? 'Connecting workspace...' : 'Sign in with Google'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            {error && <p className="mt-3 text-xs text-red-700">{error}</p>}
          </div>
        </div>

        <div className="text-xs text-slate-500">
          CGST / SGST / IGST ready · PF &amp; ESI payroll · Append-only audit log
        </div>
      </div>

      <div className="lg:col-span-6 relative min-h-[320px] lg:min-h-screen bg-slate-900 overflow-hidden">
        {!imgFailed ? (
          <img
            src="/src/assets/images/erp_factory_backdrop_1798302905839.jpg"
            alt="Modern precision manufacturing facility and high-bay inventory warehouse"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="w-full h-full bg-gradient-to-br from-slate-800 via-teal-900 to-slate-950 flex flex-col items-center justify-center p-10 text-slate-300">
            <Building2 className="w-14 h-14 text-teal-400 mb-4" />
            <p className="text-base font-medium text-white">Precision Operations Workspace</p>
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-slate-950/15 to-transparent flex items-end p-8 sm:p-12">
          <div className="max-w-md text-white">
            <p className="text-xs text-teal-200 font-medium">Zero re-entry architecture</p>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-100">
              Built for Indian manufacturers and traders tracking raw material batches, returnable gate
              passes, GST tax splits, TDS, and employee payroll under one company workspace.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
