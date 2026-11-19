import mongoose from 'mongoose';

const supportAuditSchema = new mongoose.Schema({
  requestId: { type: String, required: true, index: true },
  actionId: { type: String, default: '' },
  actor: { type: String, required: true },
  event: {
    type: String,
    enum: ['request_received', 'tool_call', 'action_requested', 'approval', 'rejection', 'outcome'],
    required: true,
  },
  details: { type: mongoose.Schema.Types.Mixed, default: {} },
}, { timestamps: true });

supportAuditSchema.index({ createdAt: -1 });

const supportAuditModel = mongoose.models.supportAudit
  || mongoose.model('supportAudit', supportAuditSchema);

export default supportAuditModel;
