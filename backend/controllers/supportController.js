import { randomUUID } from 'node:crypto';
import orderModel from '../models/orderModel.js';
import productModel from '../models/productModel.js';
import supportActionModel from '../models/supportActionModel.js';
import supportAuditModel from '../models/supportAuditModel.js';
import supportPolicy from '../data/supportPolicy.js';

const ACTIONS = ['cancel_order', 'refund', 'replacement', 'customer_message'];
const ACTION_STATUSES = ['pending', 'processing', 'completed', 'approved_manual_action', 'rejected', 'blocked'];

const actorIdentity = (req) => req.admin?.email
  ? `admin:${req.admin.email}`
  : req.userId
    ? `customer:${req.userId}`
    : 'unknown';
const isObjectId = (value) => /^[a-f\d]{24}$/i.test(String(value || ''));

const audit = (req, requestId, event, details = {}, actionId = '') => (
  new supportAuditModel({
    requestId,
    actionId,
    actor: actorIdentity(req),
    event,
    details,
  }).save()
);

const normalized = (value) => String(value || '').trim();

const safeError = (res, error, label) => {
  console.error(`${label}:`, error.message);
  return res.status(500).json({
    success: false,
    message: 'The support request could not be completed. Please retry or check the audit log.',
  });
};

const compactOrder = (order) => ({
  orderId: String(order._id),
  status: order.status,
  placedAt: order.date,
  amount: order.amount,
  paymentMethod: order.paymentMethod,
  paymentReceived: Boolean(order.payment),
  items: (Array.isArray(order.items) ? order.items : []).map((item) => ({
    name: String(item?.name || 'Item'),
    quantity: Number(item?.quantity) || 1,
    size: String(item?.size || ''),
  })),
});

const policyFor = (message) => {
  const lower = message.toLowerCase();
  return supportPolicy.filter((entry) => entry.keywords.some((keyword) => lower.includes(keyword)));
};

const searchProducts = async (message) => {
  const ignored = new Set([
    'about', 'all', 'and', 'are', 'can', 'find', 'for', 'from', 'give', 'help',
    'i', 'is', 'it', 'me', 'of', 'on', 'please', 'show', 'tell', 'the', 'this',
    'what', 'which', 'with', 'you', 'your', 'price', 'product', 'products',
  ]);
  const keywords = [...new Set(
    message.toLowerCase().match(/[a-z0-9]{3,}/g)?.filter((word) => !ignored.has(word)) || []
  )].slice(0, 5);

  if (!keywords.length) return [];

  const filters = keywords.flatMap((keyword) => {
    const safeKeyword = keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return ['name', 'category', 'subcategory', 'description'].map((field) => ({
      [field]: { $regex: safeKeyword, $options: 'i' },
    }));
  });

  return productModel.find({ $or: filters }).sort({ date: -1 }).limit(5).lean();
};

const askSupportAgent = async (req, res) => {
  const requestId = randomUUID();
  const message = normalized(req.body?.message).slice(0, 500);
  const requestedOrderId = normalized(req.body?.orderId).slice(0, 64);

  if (message.length < 3) {
    return res.status(400).json({ success: false, message: 'Enter a question of at least 3 characters.' });
  }

  try {
    await audit(req, requestId, 'request_received', {
      question: message,
      hasOrderId: Boolean(requestedOrderId),
    });
  } catch (error) {
    return safeError(res, error, 'Support request audit error');
  }

  try {
    const orderId = requestedOrderId || message.match(/\b[a-f\d]{24}\b/i)?.[0] || '';

    if (orderId) {
      await audit(req, requestId, 'tool_call', { tool: 'lookup_order', orderId });
      if (!isObjectId(orderId)) {
        const answer = 'That order number is not in the format COFIA uses. Please check the order ID and try again.';
        await audit(req, requestId, 'outcome', { result: 'invalid_order_id' });
        return res.json({ success: true, requestId, answer, order: null, products: [], sources: [] });
      }

      const order = await orderModel.findById(orderId).lean();
      if (!order) {
        const answer = 'I could not find an order with that ID. Check the ID with the customer and try again.';
        await audit(req, requestId, 'outcome', { result: 'order_not_found' });
        return res.json({ success: true, requestId, answer, order: null, products: [], sources: [] });
      }

      const safeOrder = compactOrder(order);
      await audit(req, requestId, 'outcome', {
        result: 'order_found',
        orderId: safeOrder.orderId,
        status: safeOrder.status,
      });

      return res.json({
        success: true,
        requestId,
        answer: `Order ${safeOrder.orderId} is currently “${safeOrder.status}”. The record shows ${safeOrder.paymentReceived ? 'payment received' : 'payment not received'} via ${safeOrder.paymentMethod}.`,
        order: safeOrder,
        products: [],
        sources: [{ type: 'order', label: 'Live COFIA order record', id: safeOrder.orderId }],
      });
    }

    const policies = policyFor(message);
    if (policies.length) {
      await audit(req, requestId, 'tool_call', {
        tool: 'lookup_store_policy',
        topics: policies.map((policy) => policy.topic),
      });
      const answer = [...new Set(policies.map((policy) => policy.fact))].join(' ');
      await audit(req, requestId, 'outcome', { result: 'policy_answered', topics: policies.map((policy) => policy.topic) });
      return res.json({
        success: true,
        requestId,
        answer,
        order: null,
        products: [],
        sources: policies.map((policy) => ({ type: 'policy', label: policy.topic, path: policy.source })),
      });
    }

    await audit(req, requestId, 'tool_call', { tool: 'search_catalogue' });
    const products = await searchProducts(message);
    const compactProducts = products.map((product) => ({
      id: String(product._id),
      name: product.name,
      category: product.category,
      subcategory: product.subcategory,
      price: product.price,
      description: product.description,
      sizes: Array.isArray(product.sizes) ? product.sizes : [],
      image: Array.isArray(product.image) ? product.image[0] || '' : '',
    }));
    const answer = compactProducts.length
      ? `I found ${compactProducts.length} matching item${compactProducts.length === 1 ? '' : 's'} in the live COFIA catalogue. Prices and names below come from the product records.`
      : 'I could not find a matching product in the current catalogue. Try a product name or category, or contact support@cofia.in for help.';
    await audit(req, requestId, 'outcome', { result: compactProducts.length ? 'products_found' : 'no_products_found', count: compactProducts.length });

    return res.json({
      success: true,
      requestId,
      answer,
      order: null,
      products: compactProducts,
      sources: compactProducts.map((product) => ({ type: 'product', label: product.name, id: product.id })),
    });
  } catch (error) {
    try {
      await audit(req, requestId, 'outcome', { result: 'error', message: 'Support lookup failed.' });
    } catch (auditError) {
      console.error('Support error audit failed:', auditError.message);
    }
    return safeError(res, error, 'Support lookup error');
  }
};

const createAction = async (req, res) => {
  const requestId = randomUUID();
  const action = normalized(req.body?.action);
  const orderId = normalized(req.body?.orderId);
  const reason = normalized(req.body?.reason).slice(0, 500);
  const messageDraft = normalized(req.body?.messageDraft).slice(0, 2000);

  if (!ACTIONS.includes(action) || reason.length < 5) {
    return res.status(400).json({ success: false, message: 'Choose a supported action and provide a reason of at least 5 characters.' });
  }
  if (action === 'customer_message' && messageDraft.length < 3) {
    return res.status(400).json({ success: false, message: 'Add a customer message draft before requesting approval.' });
  }
  if (!isObjectId(orderId)) {
    return res.status(400).json({ success: false, message: 'A valid COFIA order ID is required for every support action.' });
  }

  try {
    const orderExists = await orderModel.exists({ _id: orderId });
    if (!orderExists) return res.status(404).json({ success: false, message: 'Order not found.' });

    await audit(req, requestId, 'request_received', {
      action,
      orderId,
      hasMessageDraft: Boolean(messageDraft),
    });

    const createdAction = await supportActionModel.create({
      requestId,
      action,
      orderId,
      reason,
      messageDraft,
      status: 'pending',
      requestedBy: actorIdentity(req),
    });
    await audit(req, requestId, 'action_requested', {
      action,
      orderId,
      reason,
      messageDraft: action === 'customer_message' ? messageDraft : undefined,
      status: 'pending',
    }, String(createdAction._id));
    await audit(req, requestId, 'outcome', {
      result: 'action_queued_for_approval',
      status: 'pending',
      actionId: String(createdAction._id),
    }, String(createdAction._id));

    return res.status(201).json({ success: true, requestId, action: createdAction });
  } catch (error) {
    return safeError(res, error, 'Support action creation error');
  }
};

const listActions = async (req, res) => {
  try {
    const status = normalized(req.query.status || 'all');
    if (status !== 'all' && !ACTION_STATUSES.includes(status)) {
      return res.status(400).json({ success: false, message: 'Unsupported action status.' });
    }
    const filter = status === 'all' ? {} : { status };
    const actions = await supportActionModel.find(filter).sort({ createdAt: -1 }).limit(50).lean();
    return res.json({ success: true, actions });
  } catch (error) {
    return safeError(res, error, 'Support action list error');
  }
};

const listAudit = async (req, res) => {
  try {
    const parsedLimit = Number(req.query.limit);
    const limit = Number.isInteger(parsedLimit) ? Math.min(Math.max(parsedLimit, 1), 100) : 50;
    const events = await supportAuditModel.find({}).sort({ createdAt: -1 }).limit(limit).lean();
    return res.json({ success: true, events });
  } catch (error) {
    return safeError(res, error, 'Support audit list error');
  }
};

const approveAction = async (req, res) => {
  const { actionId } = req.params;
  const requestId = randomUUID();

  if (!isObjectId(actionId)) {
    return res.status(400).json({ success: false, message: 'Invalid support action ID.' });
  }

  try {
    const existingAction = await supportActionModel.findById(actionId);
    if (!existingAction) return res.status(404).json({ success: false, message: 'Support action not found.' });
    if (existingAction.status !== 'pending') {
      return res.status(409).json({ success: false, message: `This action is already ${existingAction.status}.` });
    }

    // Claim pending -> processing atomically so two simultaneous reviewers
    // cannot execute the same action twice.
    const action = await supportActionModel.findOneAndUpdate(
      { _id: actionId, status: 'pending' },
      { $set: { status: 'processing', reviewedBy: actorIdentity(req), reviewedAt: new Date() } },
      { new: true },
    );
    if (!action) return res.status(409).json({ success: false, message: 'Another reviewer has already handled this action.' });

    // Approval is checked and recorded here, on the server, behind adminAuth.
    try {
      await audit(req, requestId, 'approval', {
        action: action.action,
        orderId: action.orderId,
        requestedBy: action.requestedBy,
        approvedBy: actorIdentity(req),
      }, String(action._id));
    } catch (auditError) {
      await supportActionModel.findOneAndUpdate(
        { _id: actionId, status: 'processing' },
        { $set: { status: 'pending', reviewedBy: '', reviewedAt: null } },
      );
      throw auditError;
    }

    if (action.action !== 'cancel_order') {
      const manualOutcomes = {
        refund: 'Approved by an admin, but not executed: COFIA has no configured refund provider, payment transaction reference, or refund handler. Complete the refund manually through the payment provider before telling the customer it is refunded.',
        replacement: 'Approved by an admin, but not executed: COFIA has no inventory reservation or replacement fulfillment workflow. Arrange the replacement manually and update the customer through the existing support channel.',
        customer_message: 'Approved by an admin, but not sent: COFIA has no outbound email or SMS provider configured. Send the approved draft manually through the existing support channel.',
      };
      action.status = 'approved_manual_action';
      action.outcome = manualOutcomes[action.action];
      await action.save();
      await audit(req, requestId, 'outcome', { status: action.status, outcome: action.outcome }, String(action._id));
      return res.json({ success: true, action });
    }

    await audit(req, requestId, 'tool_call', { tool: 'update_order_status', orderId: action.orderId }, String(action._id));
    const order = await orderModel.findById(action.orderId);
    if (!order) {
      action.status = 'blocked';
      action.outcome = 'The order no longer exists. No order data was changed.';
    } else if (order.status === 'Cancelled') {
      action.status = 'blocked';
      action.outcome = 'The order is already cancelled. No additional change was made.';
    } else if (order.payment || String(order.paymentMethod).toLowerCase() !== 'cash on delivery') {
      action.status = 'approved_manual_action';
      action.outcome = 'Approved by an admin, but not executed: the order is paid or is not Cash On Delivery, and COFIA has no refund execution flow. Resolve payment manually before changing the order status.';
    } else {
      order.status = 'Cancelled';
      await order.save();
      action.status = 'completed';
      action.completedAt = new Date();
      action.outcome = 'The authorized admin approved the request and the unpaid Cash On Delivery order status was set to Cancelled.';
    }

    await action.save();
    await audit(req, requestId, 'outcome', {
      status: action.status,
      outcome: action.outcome,
      orderId: action.orderId,
      resultingOrderStatus: action.status === 'completed' ? 'Cancelled' : undefined,
    }, String(action._id));
    return res.json({ success: true, action });
  } catch (error) {
    return safeError(res, error, 'Support action approval error');
  }
};

const rejectAction = async (req, res) => {
  const { actionId } = req.params;
  const requestId = randomUUID();
  const reason = normalized(req.body?.reason).slice(0, 500);

  if (!isObjectId(actionId)) {
    return res.status(400).json({ success: false, message: 'Invalid support action ID.' });
  }
  if (reason.length < 3) {
    return res.status(400).json({ success: false, message: 'Add a short reason for rejecting this action.' });
  }

  try {
    const action = await supportActionModel.findOneAndUpdate(
      { _id: actionId, status: 'pending' },
      { $set: {
        status: 'rejected',
        reviewedBy: actorIdentity(req),
        reviewedAt: new Date(),
        rejectionReason: reason,
        outcome: 'An authorized admin rejected the request. No action was executed.',
      } },
      { new: true },
    );
    if (!action) {
      const existingAction = await supportActionModel.findById(actionId);
      if (!existingAction) return res.status(404).json({ success: false, message: 'Support action not found.' });
      return res.status(409).json({ success: false, message: `This action is already ${existingAction.status}.` });
    }
    await audit(req, requestId, 'rejection', {
      action: action.action,
      orderId: action.orderId,
      rejectedBy: actorIdentity(req),
      reason,
    }, String(action._id));
    await audit(req, requestId, 'outcome', {
      status: 'rejected',
      outcome: 'An authorized admin rejected the request. No action was executed.',
    }, String(action._id));
    return res.json({ success: true, action });
  } catch (error) {
    return safeError(res, error, 'Support action rejection error');
  }
};

export {
  askSupportAgent,
  createAction,
  listActions,
  listAudit,
  approveAction,
  rejectAction,
};
