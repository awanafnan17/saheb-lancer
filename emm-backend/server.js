/**
 * EMM Backend - Main Server Entry Point
 * 
 * Configures Express with the full security middleware stack,
 * connects to MongoDB, initializes Socket.io, and starts listening.
 * 
 * Middleware order is CRITICAL for security:
 * 1. Request ID → 2. Helmet → 3. CORS → 4. Body Parser → 5. Sanitize →
 * 6. Rate Limit → 7. Cookie Parser → 8. HTTP Logger → 9. Routes → 10. Error Handler
 * 
 * SECURITY NOTE:
 * - Middleware order follows security best practices (headers → body → auth)
 * - Helmet sets strict CSP, HSTS, and other security headers
 * - Request body limited to 10kb to prevent DoS via large payloads
 */

require('dotenv').config();

const express = require('express');
const fs = require('fs');
const path = require('path');
const http = require('http');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const mongoSanitize = require('express-mongo-sanitize');
const morgan = require('morgan');
const { v4: uuidv4 } = require('uuid');

const connectDB = require('./src/config/database');
const { initSocket } = require('./src/config/socket');
const routes = require('./src/routes');
const errorHandler = require('./src/middleware/errorHandler.middleware');
const { globalLimiter } = require('./src/middleware/rateLimit.middleware');
const logger = require('./src/utils/logger');

const app = express();
const server = http.createServer(app);

// Configure Express trust proxy safely for intended reverse proxy topology (Nginx)
const trustProxyValue = process.env.TRUST_PROXY;
if (trustProxyValue) {
  if (!isNaN(trustProxyValue)) {
    app.set('trust proxy', parseInt(trustProxyValue, 10));
  } else {
    app.set('trust proxy', trustProxyValue);
  }
} else {
  // Default to loopback (127.0.0.1 and ::1) to reject spoofed client-side forwarding headers
  app.set('trust proxy', 'loopback');
}

// ===== 1. REQUEST ID MIDDLEWARE =====
// Attach a unique ID to every request for tracing across logs
app.use((req, res, next) => {
  req.requestId = uuidv4();
  res.setHeader('X-Request-Id', req.requestId);
  next();
});

// ===== 1.5. UAT REQUEST LOGGING =====
app.use((req, res, next) => {
  const timestamp = new Date().toISOString();
  res.on('finish', () => {
    console.log(`[UAT LOG] ${timestamp} | IP: ${req.ip} | Method: ${req.method} | URL: ${req.originalUrl} | Status: ${res.statusCode} | UA: ${req.get('user-agent') || 'none'}`);
  });
  next();
});

// ===== 2. HELMET - Security Headers =====
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"],
        fontSrc: ["'self'"],
        objectSrc: ["'none'"],
        mediaSrc: ["'self'"],
        frameSrc: ["'none'"],
      },
    },
    hsts: {
      maxAge: 31536000,
      includeSubDomains: true,
      preload: true,
    },
    noSniff: true,
    xssFilter: true,
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    crossOriginEmbedderPolicy: false, // Allow API clients
  })
);

// ===== 3. CORS - Strict Origin Whitelist =====
const allowedOrigins = process.env.CORS_ALLOWED_ORIGINS
  ? process.env.CORS_ALLOWED_ORIGINS.split(',').map((o) => o.trim())
  : [];

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (server-to-server, mobile apps, Postman)
      if (!origin) return callback(null, true);
      if (allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      callback(new Error('Not allowed by CORS'));
    },
    credentials: true, // Required for httpOnly cookies
    optionsSuccessStatus: 200,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);

// ===== 4. BODY PARSER - 10kb Limit =====
app.use(express.json({ limit: '10kb' }));
app.use(express.urlencoded({ extended: false, limit: '10kb' }));

// ===== 5. MONGO SANITIZE - NoSQL Injection Prevention =====
app.use(mongoSanitize({ allowDots: true }));

// ===== 6. RATE LIMITING - Global =====
app.use(globalLimiter);

// ===== 7. COOKIE PARSER =====
app.use(cookieParser(process.env.COOKIE_SECRET));

// ===== 8. HTTP LOGGER - Morgan + Winston =====
const morganFormat = ':method :url :status :response-time ms - :remote-addr - :req[x-request-id]';
app.use(
  morgan(morganFormat, {
    stream: {
      write: (message) => logger.http(message.trim()),
    },
  })
);

// ===== 9. API ROUTES =====
app.use('/api/v1', routes);

// Root endpoint
app.get('/', (req, res) => {
  res.json({
    success: true,
    message: 'EMM Backend API v1',
    docs: '/api/v1/health',
  });
});

// ===== 10. GLOBAL ERROR HANDLER =====
// Must be LAST middleware in the stack
app.use(errorHandler);

// ===== DATABASE + SERVER STARTUP =====
const PORT = process.env.PORT || 3001;

const startServer = async () => {
  try {
    // Verify command signing key presence and validity at startup (Issue 10G-006)
    try {
      const { validateSigningKeys } = require('./src/config/jwt');
      validateSigningKeys();
    } catch (error) {
      logger.error('CRITICAL: Command signing keys validation failed. Server startup aborted.', {
        error: error.message
      });
      process.exit(1);
    }

    // Connect to MongoDB
    await connectDB();

    // Initialize Socket.io
    initSocket(server);

    // Start HTTP server
    server.listen(PORT, () => {
      logger.info(`EMM Backend started on port ${PORT}`, {
        environment: process.env.NODE_ENV || 'development',
        pid: process.pid,
      });

      // Send ready signal to PM2 (Issue 10G-009)
      if (process.send) {
        process.send('ready');
      }
    });
  } catch (error) {
    logger.error('Failed to start server', { error: error.message });
    process.exit(1);
  }
};

// Handle unhandled promise rejections (safety net)
process.on('unhandledRejection', (reason) => {
  logger.error('Unhandled Rejection', { reason: reason?.message || reason });
  // In production, graceful shutdown; in dev, let it crash for visibility
  if (process.env.NODE_ENV === 'production') {
    server.close(() => process.exit(1));
  }
});

// Handle uncaught exceptions (safety net)
process.on('uncaughtException', (error) => {
  logger.error('Uncaught Exception', { error: error.message, stack: error.stack });
  // Always exit on uncaught exception - PM2 will restart
  server.close(() => process.exit(1));
});

// Export for testing
module.exports = { app, server, startServer };

// Start if not imported (i.e., production run)
if (require.main === module) {
  startServer();
}
