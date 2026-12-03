# Guía de Compilación y Publicación Móvil — PublicStore (Android & iOS)

Los proyectos nativos ya están creados con **Capacitor** e incluyen:
- **App ID:** `mx.publicstore.app`
- **Nombre:** `PublicStore`
- **Ícono oficial puro `PS`** sobre Slate oscuro (`#101B2D`) en todos los tamaños de Android e iOS (sin el cerro, exactamente como piden las tiendas).
- **Splash Screen** oficial `#101B2D` con el monograma **PS** centrado.
- **Permisos nativos** en español (Ubicación aproximada, Cámara y Galería) y **Eliminación de cuenta dentro de la app** (requisito obligatorio de Google Play y Apple App Store).
- **Navegación inferior nativa móvil** (Explorar, Chats, Publicar, Guardados y Menú táctil) con soporte de *safe-area* para iPhone y Android.

---

## Paso 1: Configurar tu URL de producción antes de generar el instalador
Edita [environment.prod.ts](frontend/src/environments/environment.prod.ts) y coloca el dominio HTTPS de tu servidor backend:

```ts
export const environment = {
  production: true,
  apiBaseUrl: 'https://api.publicstore.mx',
};
```

Luego compila y sincroniza ambos proyectos nativos:
```bash
cd frontend
npm run mobile:build
```

---

## Paso 2: Generar el archivo para Google Play Store (Android `.aab`)
1. Instala **Android Studio** en Windows.
2. Abre el proyecto nativo con:
   ```bash
   cd frontend
   npm run mobile:android
   ```
3. En Android Studio: **Build → Generate Signed Bundle / APK → Android App Bundle (.aab)**.
4. Crea tu llave de firma (`.jks`, guárdala en un lugar seguro) y sube el `.aab` generado a **Google Play Console**.

---

## Paso 3: Generar el archivo para Apple App Store (iOS `.ipa`)
> Apple requiere **macOS + Xcode** (puedes usar una Mac o un servicio en la nube como Codemagic / MacStadium / GitHub Actions macOS).

1. Copia el repositorio en Mac y ejecuta:
   ```bash
   cd frontend
   npm run mobile:build
   npm run mobile:ios
   ```
2. En Xcode selecciona tu **Apple Developer Team** en *Signing & Capabilities*.
3. Ve a **Product → Archive → Distribute App → App Store Connect**.
4. Completa la ficha en **App Store Connect** (usando [appstore-1024.png](frontend/public/brand/store-icons/appstore-1024.png)) y envía a revisión.
