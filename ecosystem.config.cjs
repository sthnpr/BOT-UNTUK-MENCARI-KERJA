module.exports = {
  apps: [
    {
      name: 'lamarflow-bot',
      script: 'server/index.js',
      cwd: __dirname,
      env: {
        NODE_ENV: 'production',
        PORT: 3001,
        TZ: 'Asia/Jakarta',
      },
      autorestart: true,
      watch: false,
      max_memory_restart: '512M',
    },
  ],
};
