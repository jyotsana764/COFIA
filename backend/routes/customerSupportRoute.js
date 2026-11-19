import express from 'express';
import authUser from '../middleware/auth.js';
import { createCustomerAction } from '../controllers/customerSupportController.js';

const customerSupportRouter = express.Router();

// Customer requests are limited to orders owned by the authenticated user.
customerSupportRouter.post('/', authUser, createCustomerAction);

export default customerSupportRouter;
