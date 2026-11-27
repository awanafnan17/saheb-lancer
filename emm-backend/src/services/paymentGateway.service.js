/**
 * Payment Gateway Adapter Service
 * 
 * Interacts with the Razorpay gateway API.
 * This adapter decouples the controller layer from the direct Razorpay SDK.
 */

const Razorpay = require('razorpay');
const crypto = require('crypto');
const logger = require('../utils/logger');

/**
 * Returns a configured Razorpay client instance.
 * Throws an Error if credentials are not present.
 */
const getClient = () => {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;

  if (!keyId || !keySecret || keyId === 'rzp_test_placeholder') {
    throw new Error('Razorpay payment gateway is not configured.');
  }

  return new Razorpay({ key_id: keyId, key_secret: keySecret });
};

/**
 * Create a new order on the gateway.
 */
const createOrder = async ({ amount, currency, receipt, notes }) => {
  const client = getClient();
  return client.orders.create({
    amount,
    currency,
    receipt,
    notes,
  });
};

/**
 * Fetch order details from the gateway.
 */
const fetchOrder = async (orderId) => {
  const client = getClient();
  return client.orders.fetch(orderId);
};

/**
 * Fetch payment details from the gateway.
 */
const fetchPayment = async (paymentId) => {
  const client = getClient();
  return client.payments.fetch(paymentId);
};

/**
 * Verify signature matches order and payment values.
 */
const verifySignature = ({ orderId, paymentId, signature }) => {
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keySecret) {
    throw new Error('Razorpay secret is missing.');
  }

  const expectedSignature = crypto
    .createHmac('sha256', keySecret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');

  return expectedSignature === signature;
};

module.exports = {
  createOrder,
  fetchOrder,
  fetchPayment,
  verifySignature,
};
