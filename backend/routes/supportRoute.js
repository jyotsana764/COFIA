import express from 'express';
import adminAuth from '../middleware/adminAuth.js';
import {
  askSupportAgent,
  createAction,
  listActions,
  listAudit,
  approveAction,
  rejectAction,
} from '../controllers/supportController.js';

const supportRouter = express.Router();

// Every support endpoint requires the existing signed-in admin identity.
supportRouter.use(adminAuth);
supportRouter.post('/ask', askSupportAgent);
supportRouter.get('/actions', listActions);
supportRouter.post('/actions', createAction);
supportRouter.post('/actions/:actionId/approve', approveAction);
supportRouter.post('/actions/:actionId/reject', rejectAction);
supportRouter.get('/audit', listAudit);

export default supportRouter;
