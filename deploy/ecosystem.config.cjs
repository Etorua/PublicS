// Configuración de PM2 para ejecutar el backend 24/7 en tu servidor Linux
// Comando: pm2 start deploy/ecosystem.config.cjs && pm2 save && pm2 startup

module.exports = {
  apps: [
    {
      name: 'publicstore-api',
      cwd: '/var/www/publicstore/backend',
      script: 'dist/server.js',
      instances: 1, // Mantener en 1 instancia para Socket.IO en memoria (o usar Redis adapter al escalar)
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      max_memory_restart: '512M',
      env: {
        NODE_ENV: 'production',
        PORT: 3000,
      },
    },
  ],
};
