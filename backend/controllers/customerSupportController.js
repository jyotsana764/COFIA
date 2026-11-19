import { randomUUID } from 'node:crypto';
import orderModel from '../models/orderModel.js';
import supportActionModel from '../models/supportActionModel.js';
import supportAuditModel from '../models/supportAuditModel.js';

const customerActions = ['cancel_order', 'refund', 'replacement'];

const createCustomerAction = async (req, res) => {
  const requestId = randomUUID();
  const action = String(req.body?.action || '').trim();
  const orderId = String(req.body?.orderId || '').trim();
  const reason = String(req.body?.reason || '').trim().slice(0, 500);

  if (!customerActions.includes(action)) {
    return res.status(400).json({ success: false, message: 'Choose a supported support request.' });
  }
  if (!/^[a-f\d]{24}$/i.test(orderId)) {
    return res.status(400).json({ success: false, message: 'Enter a valid COFIA order ID.' });
  }
  if (reason.length < 5) {
    return res.status(400).json({ success: false, message: 'Tell us briefly why you are making this request.' });
  }

  const actor = `customer:${req.userId}`;
  try {
    const order = await orderModel.findOne({ _id: orderId, userId: req.userId }).select('_id').lean();
    if (!order) {
      // Do not reveal whether an ID belongs to another customer.
      return res.status(404).json({ success: false, message: 'We could not find that order in your account.' });
    }

    await supportAuditModel.create({
      requestId,
      actor,
      event: 'request_received',
      details: { action, orderId, customerRequest: true },
    });

    const supportAction = await supportActionModel.create({
      requestId,
      action,
      orderId: String(order._id),
      reason,
      status: 'pending',
      requestedBy: actor,
    });

    await supportAuditModel.create({
      requestId,
      actionId: String(supportAction._id),
      actor,
      event: 'action_requested',
      details: { action, orderId: String(order._id), status: 'pending' },
    });
    await supportAuditModel.create({
      requestId,
      actionId: String(supportAction._id),
      actor,
      event: 'outcome',
      details: { result: 'request_queued_for_admin_review', status: 'pending' },
    });

    return res.status(201).json({
      success: true,
      requestId,
      status: 'pending',
      message: 'Your request has been sent to COFIA support for review. Nothing has been changed yet.',
    });
  } catch (error) {
    console.error('Customer support request error:', error.message);
    return res.status(500).json({ success: false, message: 'We could not submit your request. Please try again.' });
  }
};

export { createCustomerAction };
