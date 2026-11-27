/**
 * Token Packages Configuration
 * 
 * Central catalog of available token packages.
 * Resolves package details on the server to prevent client-side amount tampering.
 */

const TOKEN_PACKAGES = {
  'package_small': {
    id: 'package_small',
    name: 'Small Package',
    tokens: 10,
    pricePerToken: 10,
    totalAmount: 100, // 100 INR
    currency: 'INR',
  },
  'package_medium': {
    id: 'package_medium',
    name: 'Medium Package',
    tokens: 50,
    pricePerToken: 8,
    totalAmount: 400, // 400 INR
    currency: 'INR',
  },
  'package_large': {
    id: 'package_large',
    name: 'Large Package',
    tokens: 100,
    pricePerToken: 7,
    totalAmount: 700, // 700 INR
    currency: 'INR',
  },
  'package_custom_90': {
    id: 'package_custom_90',
    name: 'Custom Tier 90',
    tokens: 90,
    pricePerToken: 8,
    totalAmount: 720, // 720 INR
    currency: 'INR',
  },
};

module.exports = {
  TOKEN_PACKAGES,
};
