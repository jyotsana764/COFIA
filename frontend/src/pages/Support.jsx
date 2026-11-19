import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, CircleHelp } from 'lucide-react';
import CustomerSupportAssistant from '../components/CustomerSupportAssistant';

const Support = () => (
  <main className="min-h-[55vh]">
    <Link to="/contact" className="inline-flex items-center gap-2 pt-5 text-sm font-medium text-emerald-900 hover:underline">
      <ArrowLeft size={16} /> Back to Contact Us
    </Link>
    <div className="mx-auto max-w-5xl py-5 sm:py-8">
      <div className="mb-6 flex items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-900">
          <CircleHelp size={23} />
        </span>
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-emerald-800">COFIA customer care</p>
          <h1 className="text-2xl font-semibold text-slate-900 sm:text-3xl">Support Centre</h1>
        </div>
      </div>
      <CustomerSupportAssistant />
    </div>
  </main>
);

export default Support;
