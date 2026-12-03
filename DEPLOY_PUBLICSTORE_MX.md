# Despliegue en Producción — https://publicstore.com.mx

Todo el código (Web, API, Socket.IO, Android e iOS) ya está configurado para apuntar a **`https://publicstore.com.mx`**.

---

## 1. DNS del dominio `publicstore.com.mx` (Cloudflare recomendado)
En tu registrador o Cloudflare crea estos dos registros apuntando a la **IP pública** de tu servidor Linux:

| Tipo | Nombre | Contenido | Proxy |
|---|---|---|---|
| `A` | `@` (`publicstore.com.mx`) | `TU_IP_DEL_SERVIDOR` | Activado (Cloudflare) |
| `A` | `www` | `TU_IP_DEL_SERVIDOR` | Activado (Cloudflare) |

---

## 2. Preparar el servidor Linux (Ubuntu 22.04 / 24.04)
```bash
sudo apt update && sudo apt install -y nginx postgresql postgresql-contrib certbot python3-certbot-nginx
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
sudo npm install -g pm2
```

---

## 3. Subir el proyecto y configurar PostgreSQL + `.env`
1. Sube el proyecto a `/var/www/publicstore`.
2. Crea la base de datos `publicstore` en PostgreSQL y ejecuta el esquema inicial.
3. Crea `/var/www/publicstore/backend/.env` tomando como base [backend/.env.example](backend/.env.example) con:
   - `NODE_ENV=production`
   - `FRONTEND_URL=https://publicstore.com.mx`
   - `SUPER_ADMIN_EMAIL=eftcampa123@gmail.com`
   - `JWT_SECRET` y `CHAT_ENCRYPTION_KEY` nuevos (generados con `openssl rand -hex 32`)
   - Tus llaves reales de **Stripe México**, **Resend/SMTP** (`no-reply@publicstore.com.mx`) y **OAuth** (Google / Microsoft).

---

## 4. Compilar Backend y Frontend + arrancar 24/7 con PM2
```bash
# Backend
cd /var/www/publicstore/backend
npm ci
npm run build
pm2 start /var/www/publicstore/deploy/ecosystem.config.cjs
pm2 save
pm2 startup

# Frontend (compila apuntando a https://publicstore.com.mx)
cd /var/www/publicstore/frontend
npm ci
npm run build
```

---

## 5. Activar Nginx + HTTPS SSL para `publicstore.com.mx`
```bash
sudo cp /var/www/publicstore/deploy/nginx-publicstore.conf /etc/nginx/sites-available/publicstore.com.mx
sudo ln -sf /etc/nginx/sites-available/publicstore.com.mx /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d publicstore.com.mx -d www.publicstore.com.mx
```

---

## 6. URLs oficiales para registrar en tus servicios externos
- **Mercado Pago Webhook:** `https://publicstore.com.mx/api/billing/webhook/mercadopago` (evento: **Pagos / `payment`**)
- **Google OAuth (Orígenes JS autorizados):** `https://publicstore.com.mx`
- **Microsoft OAuth (URI de redirección SPA):** `https://publicstore.com.mx`
- **Correo remitente (Resend / SPF / DKIM):** `no-reply@publicstore.com.mx`
- **Apps móviles (Android Studio & Xcode):** al correr `npm run mobile:build`, tanto Android como iOS apuntarán automáticamente a `https://publicstore.com.mx`.
