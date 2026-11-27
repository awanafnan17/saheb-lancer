/**
 * TokenWallet Model - Per-User Token Balance
 *
 * One wallet per user, holding the user's transferable token balance.
 * Created lazily on first balance lookup or transfer involving the user.
 *
 * SECURITY NOTE:
 * - balance has a min:0 constraint so a failed/racy deduction cannot
 *   drive a wallet negative at the schema level
 * - unique userId index prevents duplicate wallets per user
 * - Balance mutations must go through atomic $inc inside a session
 */

const mongoose = require('mongoose');

const tokenWalletSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'userId is required'],
      unique: true,
    },
    balance: {
      type: Number,
      default: 0,
      min: [0, 'Balance cannot be negative'],
    },
  },
  {
    timestamps: true,
    collection: 'tokenwallets',
  }
);

const TokenWallet = mongoose.model('TokenWallet', tokenWalletSchema);

module.exports = TokenWallet;
