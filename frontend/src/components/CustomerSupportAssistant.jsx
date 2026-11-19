import React, { useContext, useEffect, useState } from 'react';
import axios from 'axios';
import { ArrowUpRight, CircleHelp, LoaderCircle, Mail } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ShopContext } from '../context/ShopContext';

const stopWords = new Set([
  'about', 'all', 'and', 'are', 'can', 'do', 'does', 'find', 'for', 'from',
  'have', 'help', 'how', 'i', 'is', 'it', 'me', 'my', 'of', 'on', 'please',
  'product', 'products', 'show', 'tell', 'the', 'to', 'what', 'where', 'which',
  'with', 'you', 'your', 'price', 'cost', 'looking', 'want', 'need', 'a', 'an',
]);

const getProductImage = (product) => {
  const image = Array.isArray(product?.image) ? product.image[0] : product?.image;
  return typeof image === 'string' ? image : '';
};

const CustomerSupportAssistant = () => {
  const { products, token, backendUrl, currency, delivery_fee } = useContext(ShopContext);
  const [question, setQuestion] = useState('');
  const [orderId, setOrderId] = useState('');
  const [accountOrders, setAccountOrders] = useState([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionType, setActionType] = useState('cancel_order');
  const [actionReason, setActionReason] = useState('');
  const [submittingAction, setSubmittingAction] = useState(false);
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      text: 'Hello! I can help you find a COFIA product, share published store information, or check your order status.',
    },
  ]);

  useEffect(() => {
    let active = true;
    if (!token || !backendUrl) {
      setAccountOrders([]);
      setOrderId('');
      setOrdersLoading(false);
      return () => { active = false; };
    }

    setOrdersLoading(true);
    axios.post(`${backendUrl}/api/order/userorders`, {}, { headers: { token } })
      .then((response) => {
        if (!active) return;
        const orders = response.data?.success && Array.isArray(response.data.orders)
          ? response.data.orders
          : [];
        setAccountOrders(orders);
        setOrderId((currentId) => orders.some((order) => String(order._id) === currentId)
          ? currentId
          : '');
      })
      .catch(() => {
        if (active) setAccountOrders([]);
      })
      .finally(() => {
        if (active) setOrdersLoading(false);
      });

    return () => { active = false; };
  }, [backendUrl, token]);

  const ask = async (rawQuestion) => {
    const text = String(rawQuestion || '').trim();
    if (text.length < 3 || busy) return;

    setMessages((previous) => [...previous, { role: 'customer', text }]);
    setQuestion('');

    const embeddedOrderId = text.match(/\b[a-f\d]{24}\b/i)?.[0];
    const asksOrderStatus = /\b(track|tracking|order status|order progress|where is my order|order update|delivery status)\b/i.test(text);
    const orderNumber = embeddedOrderId || (asksOrderStatus ? orderId : '');
    const requestsAction = /\b(cancel my order|cancel the order|please cancel|refund my|issue a refund|process (?:a )?refund|replace my order|send (?:this )?message)\b/i.test(text);

    if (requestsAction) {
      setMessages((previous) => [...previous, {
        role: 'assistant',
        text: 'You can submit a cancellation, refund, or replacement request using the form beside this assistant. Sign in and select the order from your account list; you do not need to type its ID. An authorized COFIA admin must review the request, and it does not change the order immediately.',
      }]);
      return;
    }

    if (orderNumber) {
      if (!token) {
        setMessages((previous) => [...previous, {
          role: 'assistant',
          text: 'Sign in to the account that placed the order before checking its status.',
          signIn: true,
        }]);
        return;
      }
      if (!backendUrl) {
        setMessages((previous) => [...previous, {
          role: 'assistant',
          text: 'Order tracking is unavailable because the store API is not configured. Please contact support@cofia.in.',
        }]);
        return;
      }

      setBusy(true);
      try {
        const response = await axios.get(
          `${backendUrl}/api/order/track/${encodeURIComponent(orderNumber)}`,
          { headers: { token } },
        );
        if (!response.data.success || !response.data.tracking) {
          throw new Error(response.data.message || 'Order tracking is unavailable.');
        }
        const tracking = response.data.tracking;
        setMessages((previous) => [...previous, {
          role: 'assistant',
          text: `Your order is currently “${tracking.status}”. The order record shows ${tracking.payment ? 'payment received' : 'payment not received'} via ${tracking.paymentMethod}.`,
          order: {
            orderId: tracking.orderId,
            status: tracking.status,
            amount: tracking.amount,
            date: tracking.date,
            itemCount: Array.isArray(tracking.items) ? tracking.items.length : 0,
          },
        }]);
      } catch (error) {
        const message = error.response?.status === 404
          ? 'I couldn’t find that order in your account. Check the ID and make sure you are signed in with the account that placed it.'
          : error.response?.data?.message || 'I couldn’t load the order status. Please try again or contact support@cofia.in.';
        setMessages((previous) => [...previous, { role: 'assistant', text: message }]);
      } finally {
        setBusy(false);
      }
      return;
    }

    const lower = text.toLowerCase();
    let policyAnswer = '';
    if (/\b(return|returns|exchange|exchanges)\b/.test(lower)) {
      policyAnswer = 'COFIA’s storefront lists a 7-day free return policy and easy exchanges. It does not describe eligibility rules or the steps to start a return, so please confirm those details with support@cofia.in.';
    } else if (/\b(refund|refunds|payment)\b/.test(lower)) {
      policyAnswer = 'COFIA’s Contact page accepts payment and refund questions, but it does not publish refund eligibility or processing steps. Please contact support@cofia.in; no refund will be initiated from this assistant.';
    } else if (/\b(delivery|shipping|deliver|shipment)\b/.test(lower)) {
      policyAnswer = `Checkout currently adds a ${currency}${delivery_fee} delivery fee. Order records show the current status but do not include an estimated delivery date. Enter your order ID above to check its latest status.`;
    } else if (/\b(contact|support|help|email|phone|hours)\b/.test(lower)) {
      policyAnswer = 'The Contact page lists support@cofia.in and hours of Monday–Saturday, 9:00 AM–6:00 PM IST. The storefront policy section also says 24/7 support, so confirm response hours with the team.';
    }

    if (policyAnswer) {
      setMessages((previous) => [...previous, { role: 'assistant', text: policyAnswer }]);
      return;
    }

    const keywords = [...new Set(
      lower.match(/[a-z0-9]{3,}/g)?.filter((word) => !stopWords.has(word)) || []
    )].slice(0, 6);
    const matchingProducts = (Array.isArray(products) ? products : [])
      .filter((product) => {
        const productText = [product.name, product.category, product.subcategory, product.description]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        return keywords.some((keyword) => productText.includes(keyword));
      })
      .slice(0, 4)
      .map((product) => ({
        id: String(product._id || product.id || product.name),
        name: product.name,
        category: product.category,
        price: Number(product.price || 0),
        sizes: Array.isArray(product.sizes) ? product.sizes : [],
        image: getProductImage(product),
      }));

    setMessages((previous) => [...previous, matchingProducts.length
      ? {
        role: 'assistant',
        text: `I found ${matchingProducts.length} matching item${matchingProducts.length === 1 ? '' : 's'} in the COFIA catalogue. Prices and sizes below come from the product listings.`,
        products: matchingProducts,
      }
      : {
        role: 'assistant',
        text: 'I couldn’t find a matching item in the current catalogue. Try a product name or category, or contact support@cofia.in.',
      }]);
  };

  const submitQuestion = (event) => {
    event.preventDefault();
    ask(question);
  };

  const askQuickQuestion = (text) => ask(text);

  const submitActionRequest = async (event) => {
    event.preventDefault();
    if (submittingAction) return;

    if (!token) {
      setMessages((previous) => [...previous, {
        role: 'assistant',
        text: 'Sign in to the account that placed this order before submitting a request.',
        signIn: true,
      }]);
      return;
    }
    if (!backendUrl) {
      setMessages((previous) => [...previous, { role: 'assistant', text: 'Support requests are unavailable because the store API is not configured. Please email support@cofia.in.' }]);
      return;
    }
    if (!orderId) {
      setMessages((previous) => [...previous, { role: 'assistant', text: 'Select the order you need help with from your account orders first.' }]);
      return;
    }

    setSubmittingAction(true);
    try {
      const response = await axios.post(
        `${backendUrl}/api/support/customer-actions`,
        { action: actionType, orderId: orderId.trim(), reason: actionReason.trim() },
        { headers: { token } },
      );
      setMessages((previous) => [...previous, {
        role: 'assistant',
        text: response.data.message || 'Your request is waiting for COFIA support review. No order change has been made.',
      }]);
      setActionReason('');
    } catch (error) {
      setMessages((previous) => [...previous, {
        role: 'assistant',
        text: error.response?.data?.message || 'We could not submit your request. Please try again or email support@cofia.in.',
      }]);
    } finally {
      setSubmittingAction(false);
    }
  };

  return (
    <section id="support-agent" className="my-14 scroll-mt-8 overflow-hidden rounded-3xl border border-emerald-900/10 bg-white shadow-[0_20px_60px_-40px_rgba(20,50,34,0.45)]">
      <div className="bg-gradient-to-r from-emerald-950 via-emerald-900 to-[#826b3f] px-5 py-6 text-white sm:px-8 sm:py-8">
        <div className="flex items-start gap-4">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/10 text-amber-200 ring-1 ring-white/20">
            <CircleHelp size={25} />
          </span>
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-amber-200">COFIA customer care</p>
            <h2 className="mt-1 text-2xl font-semibold">How can we help?</h2>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-white/80">Ask about products or store information without an order ID. For tracking or order requests, select an order from your account list.</p>
          </div>
        </div>
      </div>

      <div className="grid gap-0 lg:grid-cols-[minmax(0,1.25fr)_minmax(250px,0.75fr)]">
        <div className="border-b border-slate-100 lg:border-b-0 lg:border-r">
          <div className="max-h-[380px] min-h-52 space-y-4 overflow-y-auto bg-[#fbfaf7] px-4 py-5 sm:px-6" aria-live="polite">
            {messages.map((message, index) => (
              <article key={`${message.role}-${index}`} className={`flex ${message.role === 'customer' ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[95%] rounded-2xl px-4 py-3 text-sm leading-6 ${message.role === 'customer' ? 'rounded-br-sm bg-emerald-900 text-white' : 'rounded-bl-sm border border-slate-200 bg-white text-slate-700 shadow-sm'}`}>
                  <p>{message.text}</p>
                  {message.signIn && (
                    <Link to="/login" className="mt-2 inline-flex items-center gap-1 font-semibold text-emerald-900 underline underline-offset-2">
                      Sign in to check your order <ArrowUpRight size={14} />
                    </Link>
                  )}
                  {message.order && (
                    <div className="mt-3 rounded-xl bg-slate-50 p-3 text-xs text-slate-600 ring-1 ring-slate-200">
                      <p className="font-semibold text-slate-800">Order {message.order.orderId}</p>
                      <p className="mt-1">Status: <strong>{message.order.status}</strong></p>
                      <p>Total: {currency}{Number(message.order.amount || 0).toLocaleString('en-IN')} · {message.order.itemCount} line item(s)</p>
                      <p>Placed: {new Date(message.order.date).toLocaleDateString()}</p>
                    </div>
                  )}
                  {message.products?.length > 0 && (
                    <div className="mt-3 grid gap-2 sm:grid-cols-2">
                      {message.products.map((product) => (
                        <div key={product.id} className="flex min-w-0 items-center gap-3 rounded-xl border border-slate-200 bg-white p-2.5">
                          {product.image && <img src={product.image} alt="" className="h-14 w-12 shrink-0 rounded-lg bg-slate-100 object-cover" />}
                          <div className="min-w-0">
                            <p className="truncate text-xs font-semibold text-slate-800">{product.name}</p>
                            <p className="text-[11px] text-slate-500">{product.category}</p>
                            <p className="text-xs font-semibold text-emerald-900">{currency}{product.price.toLocaleString('en-IN')}</p>
                            {product.sizes.length > 0 && <p className="text-[10px] text-slate-500">Sizes: {product.sizes.join(', ')}</p>}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </article>
            ))}
            {busy && <p className="flex items-center gap-2 text-xs text-slate-500"><LoaderCircle size={14} className="animate-spin" /> Checking your order securely…</p>}
          </div>

          <form onSubmit={submitQuestion} className="space-y-3 p-4 sm:p-5">
            <label htmlFor="customer-support-order" className="block text-xs font-semibold uppercase tracking-wide text-slate-500">Choose one of your orders <span className="font-normal normal-case">(optional)</span></label>
            <select
              id="customer-support-order"
              value={orderId}
              onChange={(event) => setOrderId(event.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none transition focus:border-emerald-800 focus:ring-2 focus:ring-emerald-100"
            >
              <option value="">{ordersLoading ? 'Loading your orders…' : token ? 'Select an order (no ID to type)' : 'Sign in to select an order'}</option>
              {accountOrders.map((order) => (
                <option key={order._id} value={order._id}>
                  {`Order ${order._id} · ${new Date(order.date).toLocaleDateString()} · ${currency}${Number(order.amount || 0).toLocaleString('en-IN')} · ${order.status || 'Order Placed'}`}
                </option>
              ))}
            </select>
            {token && !ordersLoading && accountOrders.length === 0 && (
              <p className="text-xs text-slate-500">No orders were found for this account. You can still ask product and store questions without an order ID.</p>
            )}
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                value={question}
                onChange={(event) => setQuestion(event.target.value)}
                placeholder="Ask about a product, returns, delivery…"
                maxLength={500}
                required
                className="min-w-0 flex-1 rounded-xl border border-slate-200 px-3 py-3 text-sm outline-none transition focus:border-emerald-800 focus:ring-2 focus:ring-emerald-100"
              />
              <button disabled={busy} className="rounded-xl bg-emerald-900 px-5 py-3 text-sm font-semibold text-white transition hover:bg-emerald-800 disabled:cursor-wait disabled:opacity-60">
                {busy ? 'Checking…' : 'Ask for help'}
              </button>
            </div>
          </form>
        </div>

        <aside className="flex flex-col justify-between gap-6 bg-white p-5 sm:p-6">
          <div>
            <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-800">Quick questions</h3>
            <div className="mt-3 flex flex-wrap gap-2">
              {['Return & exchange policy', 'Delivery information', 'Refund questions'].map((item) => (
                <button key={item} type="button" onClick={() => askQuickQuestion(item)} className="rounded-full border border-emerald-900/15 px-3 py-2 text-xs text-emerald-950 transition hover:border-emerald-900 hover:bg-emerald-50">
                  {item}
                </button>
              ))}
            </div>
            <p className="mt-4 text-xs leading-5 text-slate-500">Product, policy, and general questions need no order ID. For cancellations, refunds, replacements, or order tracking, choose an order above. Requests are checked against your account and reviewed by an admin.</p>
          </div>
          <form onSubmit={submitActionRequest} className="space-y-3 rounded-2xl bg-[#fbfaf7] p-4 ring-1 ring-slate-100">
            <h3 className="text-sm font-semibold text-slate-800">Request help with an order</h3>
            <label htmlFor="customer-support-action" className="sr-only">Request type</label>
            <select id="customer-support-action" value={actionType} onChange={(event) => setActionType(event.target.value)} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm">
              <option value="cancel_order">Request cancellation</option>
              <option value="refund">Request refund review</option>
              <option value="replacement">Request replacement</option>
            </select>
            <label htmlFor="customer-support-reason" className="sr-only">Reason for your request</label>
            <textarea
              id="customer-support-reason"
              value={actionReason}
              onChange={(event) => setActionReason(event.target.value)}
              required
              minLength={5}
              maxLength={500}
              rows={3}
              placeholder="Briefly explain what you need help with"
              className="w-full resize-y rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none focus:border-emerald-800 focus:ring-2 focus:ring-emerald-100"
            />
            <button disabled={submittingAction} className="w-full rounded-xl bg-amber-700 px-4 py-3 text-sm font-semibold text-white transition hover:bg-amber-800 disabled:opacity-60">
              {submittingAction ? 'Sending for review…' : 'Submit for human review'}
            </button>
          </form>
          <a href="mailto:support@cofia.in" className="inline-flex items-center gap-2 text-sm font-semibold text-emerald-950 underline underline-offset-4">
            <Mail size={17} /> Email support@cofia.in
          </a>
        </aside>
      </div>
    </section>
  );
};

export default CustomerSupportAssistant;
