/**
 * PM2 Ecosystem Configuration
 * 
 * Production process manager config for cluster mode deployment.
 * PM2 handles process management, log rotation, and auto-restart.
 * 
 * SECURITY NOTE:
 * - Cluster mode distributes load across all CPU cores
 * - Max 10 restarts with 3-second delay prevents restart storms
 * - Log files are separate for stdout and stderr for easy monitoring
 */

module.exports = {
  apps: [
    {
      name: 'emm-backend',
      script: 'server.js',
      instances: 'max',
      exec_mode: 'cluster',
      watch: false,
      env: {
        NODE_ENV: 'production',
      },
      env_development: {
        NODE_ENV: 'development',
      },
      env_production: {
        NODE_ENV: 'production',
      },
      error_file: './logs/pm2-error.log',
      out_file: './logs/pm2-out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss',
      restart_delay: 3000,
      max_restarts: 10,
      // Graceful shutdown timeout (ms)
      kill_timeout: 5000,
      // Wait for ready signal before considering the app as ready (Issue 10G-009)
      wait_ready: true,
      listen_timeout: 10000,
      // Merge cluster worker logs into a single file
      merge_logs: true,
    },
  ],
};
