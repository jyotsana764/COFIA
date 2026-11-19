import React, { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import { toast } from 'react-toastify';
import { backendUrl, currency } from '../App';

const actionLabels = {
  cancel_order: 'Cancel order',
  refund: 'Refund',
  replacement: 'Replacement',
  customer_message: 'Customer message',
};

const statusStyles = {
  pending: 'bg-amber-50 text-amber-800 ring-amber-200',
  completed: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  approved_manual_action: 'bg-sky-50 text-sky-800 ring-sky-200',
  rejected: 'bg-rose-50 text-rose-800 ring-rose-200',
  blocked: 'bg-slate-100 text-slate-700 ring-slate-200',
};

const formatDate = (date) => date ? new Date(date).toLocaleString() : '—';

const Support = ({ token }) => {
  const [question, setQuestion] = useState('');
  const [orderLookupId, setOrderLookupId] = useState('');
  const [chat, setChat] = useState([
    {
      role: 'assistant',
      text: 'Ask about a COFIA product or published store policy. To check an order, enter its order ID. I use live catalogue and order records; I do not make up missing details.',
    },
  ]);
  const [asking, setAsking] = useState(false);
  const [actionType, setActionType] = useState('cancel_order');
  const [actionOrderId, setActionOrderId] = useState('');
  const [reason, setReason] = useState('');
  const [messageDraft, setMessageDraft] = useState('');
  const [savingAction, setSavingAction] = useState(false);
  const [actions, setActions] = useState([]);
  const [auditEvents, setAuditEvents] = useState([]);
  const [loadingQueue, setLoadingQueue] = useState(true);

  const loadQueue = useCallback(async () => {
    if (!token) return;
    setLoadingQueue(true);
    try {
      const [actionResponse, auditResponse] = await Promise.all([
        axios.get(`${backendUrl}/api/support/actions?status=all`, { headers: { token } }),
        axios.get(`${backendUrl}/api/support/audit?limit=30`, { headers: { token } }),
      ]);
      setActions(actionResponse.data.actions || []);
      setAuditEvents(auditResponse.data.events || []);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Unable to load the support queue.');
    } finally {
      setLoadingQueue(false);
    }
  }, [token]);

  useEffect(() => {
    loadQueue();
  }, [loadQueue]);

  const askAgent = async (event) => {
    event.preventDefault();
    if (asking) return;
    const askedQuestion = question.trim();
    if (askedQuestion.length < 3) return;

    setChat((current) => [...current, { role: 'human', text: askedQuestion }]);
    setQuestion('');
    setAsking(true);
    try {
      const response = await axios.post(`${backendUrl}/api/support/ask`, {
        message: askedQuestion,
        orderId: orderLookupId.trim(),
      }, { headers: { token } });
      setChat((current) => [...current, {
        role: 'assistant',
        text: response.data.answer,
        order: response.data.order,
        products: response.data.products || [],
        sources: response.data.sources || [],
        requestId: response.data.requestId,
      }]);
      await loadQueue();
    } catch (error) {
      const message = error.response?.data?.message || 'The support agent could not answer. Check the API connection.';
      toast.error(message);
      setChat((current) => [...current, { role: 'assistant', text: message }]);
    } finally {
      setAsking(false);
    }
  };

  const submitAction = async (event) => {
    event.preventDefault();
    if (savingAction) return;
    setSavingAction(true);
    try {
      const response = await axios.post(`${backendUrl}/api/support/actions`, {
        action: actionType,
        orderId: actionOrderId.trim(),
        reason: reason.trim(),
        messageDraft: actionType === 'customer_message' ? messageDraft.trim() : '',
      }, { headers: { token } });
      toast.success('Approval request added to the queue. Nothing was executed.');
      setReason('');
      setMessageDraft('');
      await loadQueue();
      setChat((current) => [...current, {
        role: 'assistant',
        text: `${actionLabels[actionType]} request ${response.data.action._id} is waiting for an authorized admin decision. No action has been executed yet.`,
      }]);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Unable to create the approval request.');
    } finally {
      setSavingAction(false);
    }
  };

  const reviewAction = async (action, decision) => {
    let rejectionReason = '';
    if (decision === 'approve') {
      const confirmed = window.confirm(
        `Approve ${actionLabels[action.action]?.toLowerCase()}? The server will execute only supported actions. Other approved actions will be marked for manual follow-up.`
      );
      if (!confirmed) return;
    } else {
      rejectionReason = window.prompt('Reason for rejecting this request:')?.trim() || '';
      if (rejectionReason.length < 3) {
        toast.info('Enter a rejection reason of at least 3 characters.');
        return;
      }
    }

    try {
      const path = decision === 'approve' ? 'approve' : 'reject';
      const response = await axios.post(
        `${backendUrl}/api/support/actions/${action._id}/${path}`,
        decision === 'reject' ? { reason: rejectionReason } : {},
        { headers: { token } },
      );
      const outcome = response.data.action?.outcome || response.data.action?.status;
      toast.success(decision === 'approve' ? `Approval recorded. ${outcome}` : 'Request rejected and logged.');
      await loadQueue();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Unable to review this request.');
    }
  };

  return (
    <main className="mx-auto max-w-7xl space-y-6 text-slate-800">
      <header className="overflow-hidden rounded-2xl bg-gradient-to-r from-emerald-950 via-emerald-900 to-amber-800 px-6 py-7 text-white shadow-sm sm:px-8">
        <p className="text-xs font-semibold uppercase tracking-[0.24em] text-amber-200">COFIA · Operations</p>
        <div className="mt-3 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h1 className="text-2xl font-semibold sm:text-3xl">Support Agent</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-emerald-50/85">
              Answer customer questions using COFIA’s catalogue, order records, and published store information.
            </p>
          </div>
          <span className="w-fit rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-medium text-white">
            Admin approval required for actions
          </span>
        </div>
      </header>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.1fr)_minmax(340px,0.9fr)]">
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-slate-100 px-5 py-4 sm:px-6">
            <h2 className="font-semibold">Customer question</h2>
            <p className="mt-1 text-sm text-slate-500">Product and policy replies use existing COFIA data. Order lookups show only the details needed for support.</p>
          </div>
          <div className="max-h-[440px] space-y-4 overflow-y-auto bg-slate-50/70 px-4 py-5 sm:px-6" aria-live="polite">
            {chat.map((entry, index) => (
              <article key={`${entry.requestId || entry.role}-${index}`} className={`flex ${entry.role === 'human' ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[92%] rounded-2xl px-4 py-3 text-sm leading-6 shadow-sm ${entry.role === 'human' ? 'rounded-br-sm bg-emerald-900 text-white' : 'rounded-bl-sm border border-slate-200 bg-white text-slate-700'}`}>
                  <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide opacity-70">{entry.role === 'human' ? 'Support staff' : 'COFIA assistant'}</p>
                  <p>{entry.text}</p>
                  {entry.order && (
                    <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-slate-700">
                      <p className="font-semibold">Order {entry.order.orderId}</p>
                      <p>Status: <strong>{entry.order.status}</strong></p>
                      <p>Payment: {entry.order.paymentReceived ? 'Received' : 'Not received'} · {entry.order.paymentMethod}</p>
                      <p>Total: {currency}{Number(entry.order.amount || 0).toLocaleString('en-IN')}</p>
                      {entry.order.items.map((item, itemIndex) => (
                        <p key={`${item.name}-${itemIndex}`} className="text-xs text-slate-500">{item.name} × {item.quantity}{item.size ? ` · ${item.size}` : ''}</p>
                      ))}
                    </div>
                  )}
                  {entry.products?.length > 0 && (
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      {entry.products.map((product) => (
                        <div key={product.id} className="flex items-center gap-3 rounded-xl border border-slate-200 p-2.5">
                          {product.image && <img src={product.image} alt="" className="h-14 w-12 rounded-md bg-slate-100 object-cover" />}
                          <div className="min-w-0">
                            <p className="truncate font-medium">{product.name}</p>
                            <p className="text-xs text-slate-500">{product.category}{product.subcategory ? ` · ${product.subcategory}` : ''}</p>
                            <p className="text-xs font-semibold text-emerald-900">{currency}{Number(product.price || 0).toLocaleString('en-IN')}</p>
                            {product.sizes?.length > 0 && <p className="text-[11px] text-slate-500">Sizes: {product.sizes.join(', ')}</p>}
                            {product.description && <p className="mt-1 line-clamp-2 text-[11px] leading-4 text-slate-500">{product.description}</p>}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  {entry.sources?.length > 0 && (
                    <p className="mt-2 text-[11px] text-slate-400">Source: {entry.sources.map((source) => source.label).join(', ')}</p>
                  )}
                </div>
              </article>
            ))}
            {asking && <p className="text-sm text-slate-500">Checking COFIA records…</p>}
          </div>
          <form onSubmit={askAgent} className="space-y-3 border-t border-slate-100 p-4 sm:p-5">
            <label className="block text-xs font-semibold uppercase tracking-wide text-slate-500" htmlFor="support-order-id">Order ID (for order lookups)</label>
            <input
              id="support-order-id"
              value={orderLookupId}
              onChange={(event) => setOrderLookupId(event.target.value)}
              placeholder="Paste the COFIA order ID to check its status"
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none transition focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100"
            />
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                value={question}
                onChange={(event) => setQuestion(event.target.value)}
                placeholder="Ask about an item, return policy, or delivery status…"
                maxLength={500}
                className="min-w-0 flex-1 rounded-xl border border-slate-200 px-3 py-3 text-sm outline-none transition focus:border-emerald-700 focus:ring-2 focus:ring-emerald-100"
                required
              />
              <button disabled={asking} className="rounded-xl bg-emerald-900 px-5 py-3 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60">
                {asking ? 'Checking…' : 'Ask agent'}
              </button>
            </div>
          </form>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-amber-700">Human review</p>
            <h2 className="mt-1 text-lg font-semibold">Request a consequential action</h2>
            <p className="mt-2 text-sm leading-6 text-slate-500">Requests are recorded as pending. They cannot execute until an authenticated admin approves them.</p>
          </div>
          <form onSubmit={submitAction} className="mt-5 space-y-4">
            <label className="block text-sm font-medium" htmlFor="support-action-type">Action</label>
            <select id="support-action-type" value={actionType} onChange={(event) => setActionType(event.target.value)} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm">
              {Object.entries(actionLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
            <div>
                <label className="mb-1.5 block text-sm font-medium" htmlFor="action-order-id">COFIA order ID (required)</label>
              <input id="action-order-id" value={actionOrderId} onChange={(event) => setActionOrderId(event.target.value)} required placeholder="Order ID" className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm" />
            </div>
            {actionType === 'customer_message' && (
              <div>
                <label className="mb-1.5 block text-sm font-medium" htmlFor="action-message">Message draft</label>
                <textarea id="action-message" value={messageDraft} onChange={(event) => setMessageDraft(event.target.value)} required minLength={3} maxLength={2000} rows={4} placeholder="Draft the message for admin review" className="w-full resize-y rounded-xl border border-slate-200 px-3 py-2.5 text-sm" />
              </div>
            )}
            <div>
              <label className="mb-1.5 block text-sm font-medium" htmlFor="action-reason">Reason for request</label>
              <textarea id="action-reason" value={reason} onChange={(event) => setReason(event.target.value)} required minLength={5} maxLength={500} rows={3} placeholder="Summarize the customer's request and relevant context" className="w-full resize-y rounded-xl border border-slate-200 px-3 py-2.5 text-sm" />
            </div>
            <p className="rounded-xl bg-amber-50 px-3 py-2.5 text-xs leading-5 text-amber-900 ring-1 ring-amber-100">
              {actionType === 'cancel_order'
                ? 'An approved unpaid Cash on Delivery cancellation can update the COFIA order status. Paid orders require manual payment handling.'
                : 'Approval is logged, but this action needs manual follow-up because COFIA has no configured execution service for it.'}
            </p>
            <button disabled={savingAction} className="w-full rounded-xl bg-amber-700 px-4 py-3 text-sm font-semibold text-white transition hover:bg-amber-800 disabled:opacity-60">
              {savingAction ? 'Submitting…' : 'Submit for admin approval'}
            </button>
          </form>
        </section>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:flex-row sm:items-center sm:px-6">
          <div>
            <h2 className="font-semibold">Approval queue</h2>
            <p className="mt-1 text-sm text-slate-500">The server rechecks each request and records the reviewer and outcome.</p>
          </div>
          <button onClick={loadQueue} className="w-fit rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold hover:bg-slate-50">Refresh queue</button>
        </div>
        <div className="divide-y divide-slate-100">
          {loadingQueue && <p className="px-5 py-8 text-center text-sm text-slate-500">Loading approval queue…</p>}
          {!loadingQueue && actions.length === 0 && <p className="px-5 py-8 text-center text-sm text-slate-500">No support action requests yet.</p>}
          {actions.map((action) => (
            <article key={action._id} className="grid gap-4 px-5 py-5 lg:grid-cols-[minmax(0,1fr)_auto] lg:px-6">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-semibold">{actionLabels[action.action] || action.action}</h3>
                  <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ${statusStyles[action.status] || statusStyles.blocked}`}>{action.status.replaceAll('_', ' ')}</span>
                </div>
                <p className="mt-2 text-sm text-slate-600">{action.reason}</p>
                {action.orderId && <p className="mt-1 text-xs text-slate-500">Order: {action.orderId}</p>}
                {action.messageDraft && <blockquote className="mt-2 border-l-2 border-amber-300 pl-3 text-sm text-slate-600">{action.messageDraft}</blockquote>}
                {action.outcome && <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-600">{action.outcome}</p>}
                {action.rejectionReason && <p className="mt-2 text-xs text-rose-700">Rejected: {action.rejectionReason}</p>}
                <p className="mt-2 text-[11px] text-slate-400">Requested by {action.requestedBy} · {formatDate(action.createdAt)}{action.reviewedBy ? ` · Reviewed by ${action.reviewedBy}` : ''}</p>
              </div>
              {action.status === 'pending' && (
                <div className="flex items-start gap-2 lg:justify-end">
                  <button onClick={() => reviewAction(action, 'approve')} className="rounded-lg bg-emerald-800 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-900">Approve</button>
                  <button onClick={() => reviewAction(action, 'reject')} className="rounded-lg border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50">Reject</button>
                </div>
              )}
            </article>
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 px-5 py-4 sm:px-6">
          <h2 className="font-semibold">Recent support audit</h2>
          <p className="mt-1 text-sm text-slate-500">Requests, data lookups, approvals, rejections, and execution outcomes.</p>
        </div>
        <div className="divide-y divide-slate-100">
          {auditEvents.length === 0 && <p className="px-5 py-6 text-sm text-slate-500">Audit entries will appear after the first support request.</p>}
          {auditEvents.map((entry) => (
            <div key={entry._id} className="flex flex-col justify-between gap-1 px-5 py-3 text-xs sm:flex-row sm:items-center sm:px-6">
              <p><span className="font-semibold text-slate-700">{entry.event.replaceAll('_', ' ')}</span>{entry.details?.tool ? ` · ${entry.details.tool}` : ''}{entry.details?.result ? ` · ${entry.details.result}` : ''}{entry.details?.status ? ` · ${entry.details.status.replaceAll('_', ' ')}` : ''}</p>
              <p className="text-slate-400">{entry.actor} · {formatDate(entry.createdAt)}</p>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
};

export default Support;
