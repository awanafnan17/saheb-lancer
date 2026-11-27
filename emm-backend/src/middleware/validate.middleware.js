/**
 * Validate Middleware - Express-Validator Result Handler
 * 
 * Runs the validation result check and throws a structured error
 * if any validation rules failed. Also strips unknown fields from
 * req.body to prevent mass-assignment attacks.
 * 
 * SECURITY NOTE:
 * - Unknown/unexpected fields are stripped from req.body
 * - Only explicitly validated fields pass through to the controller
 * - Validation errors include field-level detail for client debugging
 */

const { validationResult, matchedData } = require('express-validator');
const { AppError, ERROR_CODES } = require('../utils/AppError');

const validate = (req, res, next) => {
  const errors = validationResult(req);

  if (!errors.isEmpty()) {
    const formattedErrors = errors.array().map((err) => ({
      field: err.path || err.param,
      message: err.msg,
      value: err.value,
    }));

    const error = new AppError(
      'Validation failed',
      400,
      ERROR_CODES.VALIDATION_ERROR
    );
    error.validationErrors = formattedErrors;
    return next(error);
  }

  // Replace req.body with only the validated/matched fields
  // This strips any unexpected fields that weren't part of validation
  const matched = matchedData(req, { locations: ['body'], includeOptionals: true });
  if (Object.keys(matched).length > 0 || req.body) {
    req.body = matched;
  }

  next();
};

module.exports = validate;
