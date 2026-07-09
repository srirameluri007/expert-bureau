// ============================================================
// PM2 Ecosystem Config - TalentBridge Staffing
// Usage:
//   pm2 start ecosystem.config.js --env production
//   pm2 save && pm2 startup
// ============================================================

module.exports = {
  apps: [
    {
      name: 'talentbridge-api',
      script: './backend/src/server.js',
      instances: 'max',          // Use all CPU cores (cluster mode)
      exec_mode: 'cluster',
      watch: false,
      max_memory_restart: '512M',
      
      env: {
        NODE_ENV: 'development',
        PORT: 5000
      },
      env_production: {
        NODE_ENV: 'production',
        PORT: 5000
      },
      
      // Logging
      log_date_format: 'YYYY-MM-DD HH:mm:ss',
      error_file: '/var/log/talentbridge/err.log',
      out_file: '/var/log/talentbridge/out.log',
      merge_logs: true,
      
      // Restart policy
      restart_delay: 4000,
      max_restarts: 10,
      min_uptime: '10s',
      
      // Graceful shutdown
      kill_timeout: 5000,
      wait_ready: true,
      listen_timeout: 10000
    }
  ]
};
