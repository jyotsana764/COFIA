// Customer-facing facts currently published in the COFIA storefront.
// Keep responses limited to this copy; don't infer eligibility or exceptions.
const supportPolicy = [
  {
    topic: 'returns',
    keywords: ['return', 'returns', 'exchange', 'exchanges'],
    fact: 'The storefront lists a 7-day free return policy and easy exchanges. It does not describe eligibility rules or the return process.',
    source: 'frontend/src/components/OurPolicy.jsx',
  },
  {
    topic: 'support',
    keywords: ['contact', 'support', 'help', 'email', 'phone'],
    fact: 'COFIA’s storefront copy is inconsistent: the policy section says support is available 24/7, while the Contact page lists Monday–Saturday, 9:00 AM–6:00 PM IST. The Contact page lists support@cofia.in. Confirm hours with the team before promising a response time.',
    source: 'frontend/src/pages/Contact.jsx',
  },
  {
    topic: 'delivery',
    keywords: ['delivery', 'shipping', 'deliver', 'shipment'],
    fact: 'The checkout code adds a ₹10 delivery fee to new orders. COFIA order records contain a current status but no estimated delivery date; provide the order ID to look up the latest status or contact support@cofia.in for delivery arrangements.',
    source: 'backend/controllers/orderController.js and backend/models/orderModel.js',
  },
  {
    topic: 'refunds',
    keywords: ['refund', 'refunds', 'payment'],
    fact: 'The Contact page accepts payment and refund questions, but COFIA has no configured refund execution flow. A refund request must be reviewed and handled manually by the authorized team.',
    source: 'frontend/src/pages/Contact.jsx',
  },
];

export default supportPolicy;
