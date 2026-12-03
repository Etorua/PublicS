# PublicStore — Plataforma Marketplace estilo Facebook

Plataforma completa de Marketplace desarrollada con **Angular 19**, **Node.js + Express + Socket.IO** y **PostgreSQL**.

## Funcionalidades principales
- **Interfaz fiel a Facebook Marketplace** (modo claro y modo oscuro, barra superior, barra lateral de categorías y filtros, tarjetas cuadradas con badges de estado e impulso).
- **Alcance geográfico por radio en km**: mapa interactivo con Leaflet y cálculo Haversine en PostgreSQL.
- **Formulario completo de publicación con Vista Previa en vivo**: soporte para *Artículos*, *Vehículos* y *Propiedades*, subida de hasta **10 fotos** (arrastrar y soltar, elegir portada), precio/gratis, estado, etiquetas, inventario y opciones de entrega.
- **Chat interno en tiempo real (`Socket.IO`)**: pestañas *Vendiendo / Comprando*, envío de imágenes, respuestas rápidas, indicador de *escribiendo...*, presencia en línea, palomitas de lectura y **ofertas de precio interactivas** (aceptar/rechazar).
- **Estadísticas del vendedor (`Chart.js`)**: selector de 7/14/30 días, KPIs con variación porcentual, alcance orgánico vs. pagado, impresiones, clics, guardados, chats iniciados, CTR y rendimiento por publicación.
- **Compra de alcance (Impulsar publicación / Boost)**: simulador en vivo de personas alcanzadas, segmentación por ciudad/radio o nacional, pago con cartera interna o tarjeta simulada, recibos, pausado/reanudación y prioridad real en el algoritmo del feed.

## Cómo ejecutar

### 1. Configurar PostgreSQL
Edita `backend/.env` con tus credenciales locales de PostgreSQL (`DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`).

Luego inicializa la base de datos y los datos de prueba:
```bash
cd backend
npm install
npm run db:init
```

### 2. Iniciar el Backend (puerto 3000)
```bash
cd backend
npm run dev
```

### 3. Iniciar el Frontend Angular (puerto 4200)
```bash
cd frontend
npm install
npm start
```

Abre `http://localhost:4200`.

### Cuentas de prueba incluidas
- **Vendedor Demo**: `vendedor@publicstore.com` / `123456` (con publicaciones, campañas activas y estadísticas de 14 días)
- **Comprador Demo**: `comprador@publicstore.com` / `123456` (con chat activo y artículos guardados)
