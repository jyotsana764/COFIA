import mongoose from 'mongoose';

const supportActionSchema = new mongoose.Schema({
  requestId: { type: String, required: true, unique: true },
  action: {
    type: String,
    enum: ['cancel_order', 'refund', 'replacement', 'customer_message'],
    required: true,
  },
  orderId: { type: String, default: '' },
  reason: { type: String, required: true, maxlength: 500 },
  messageDraft: { type: String, default: '', maxlength: 2000 },
  status: {
    type: String,
    enum: ['pending', 'processing', 'completed', 'approved_manual_action', 'rejected', 'blocked'],
    default: 'pending',
    required: true,
  },
  requestedBy: { type: String, required: true },
  reviewedBy: { type: String, default: '' },
  rejectionReason: { type: String, default: '', maxlength: 500 },
  outcome: { type: String, default: '', maxlength: 1000 },
  reviewedAt: { type: Date, default: null },
  completedAt: { type: Date, default: null },
}, { timestamps: true });

supportActionSchema.index({ status: 1, createdAt: -1 });

const supportActionModel = mongoose.models.supportAction
  || mongoose.model('supportAction', supportActionSchema);

export default supportActionModel;
