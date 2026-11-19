# COFIA Support Agent API

This is the contract for COFIA's storefront support assistant and admin review queue. It uses COFIA's existing MongoDB `product` and `order` records. The assistant uses deterministic retrieval; it does not call an external language model.

## Customer request (storefront)

`POST /api/support/customer-actions`

This endpoint is protected by the existing `authUser` middleware. Send the signed-in customer's token as `token: <jwt>`.

```json
{
  "action": "cancel_order | refund | replacement",
  "orderId": "required Mongo order ID",
  "reason": "Why the customer is requesting help"
}
```

The API verifies that the order belongs to the signed-in customer before it creates a pending support action. An unknown or another customer's order receives the same not-found response. The request is queued for human admin review; creating it does not change the order, issue a refund, or arrange a replacement.

The storefront assistant is on `/support`. A small Help button on the Contact page opens this support page. Product questions use the products already loaded by the storefront. Order status uses the existing authenticated `GET /api/order/track/:orderId` endpoint, which only returns an order owned by the signed-in customer.

## Authorization

Every endpoint is mounted at `/api/support` and protected by the existing `adminAuth` middleware. Send the signed-in admin token as `token: <jwt>` or `Authorization: Bearer <jwt>`. The current COFIA role system has one environment-configured admin identity; there is no separate support-agent role or per-action permission matrix.

## Ask a question

`POST /api/support/ask`

```json
{
  "message": "What is the return policy?",
  "orderId": "optional Mongo order ID"
}
```

Returns a fact-grounded `answer`, `requestId`, `sources`, and either matching `products` or a compact `order` summary. Product results use the existing product name, category, subcategory, description, price, sizes, and image fields. Order lookup uses the existing order status, date, amount, payment method, payment flag, and item fields. Address and account credentials are never returned.

The assistant is deterministic retrieval, not a generative AI model. It uses published storefront policy copy and current database records; unknown or missing facts are stated as unknown.

## Request a consequential action

`POST /api/support/actions`

```json
{
  "action": "cancel_order | refund | replacement | customer_message",
  "orderId": "required Mongo order ID",
  "reason": "Customer request and support context",
  "messageDraft": "Required only for customer_message"
}
```

Creates a `pending` support action. A valid order ID is required for every action so the request is tied to COFIA's real customer/order record. Creation never performs the action.

## Approve or reject

- `POST /api/support/actions/:actionId/approve`
- `POST /api/support/actions/:actionId/reject` with `{ "reason": "..." }`

Both routes independently enforce `adminAuth` and atomically claim only a pending action, so concurrent reviewers cannot execute the same request twice. Approval of an unpaid Cash on Delivery cancellation updates the existing order status to `Cancelled`. Paid or non-COD cancellations are left for manual payment handling. The existing generic order-status endpoint rejects direct cancellation so callers cannot bypass this approval flow.

Refunds, replacements, and customer messages can be approved and logged, but are marked `approved_manual_action`; COFIA has no configured refund handler, inventory/replacement workflow, or outbound email/SMS provider. No approval is represented as a completed refund, sent message, or fulfilled replacement.

## Queue and audit

- `GET /api/support/actions?status=pending|processing|completed|approved_manual_action|rejected|blocked|all`
- `GET /api/support/audit?limit=50` (limit is clamped to 1–100)

Audit events record requests, data lookups/tool calls, action requests, approvals, rejections, and outcomes. Actors are recorded as a verified `admin:<email>` or `customer:<userId>`. Support requests and action reasons are retained in MongoDB for audit review.

## Known integration limits

- The admin auth middleware currently supports one configured admin identity; there is no separate staff role model.
- The built-in policy copy says returns are free within 7 days and exchanges are easy, but does not define eligibility or steps. Contact and policy pages also disagree on support availability (24/7 versus Monday–Saturday, 9:00 AM–6:00 PM IST). The assistant exposes this mismatch instead of choosing a rule.
- A transaction-aware payment refund integration, replacement inventory/fulfillment flow, and outbound messaging service are not configured, so those actions require manual completion after approval.
