package mx.publicstore.app;

import android.Manifest;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.webkit.GeolocationPermissions;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import androidx.annotation.NonNull;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;
import java.util.ArrayList;
import java.util.List;

public class MainActivity extends BridgeActivity {
    private static final int INITIAL_PERMISSIONS_REQUEST_CODE = 1001;
    private static final String PREFS_NAME = "publicstore_prefs";
    private static final String KEY_INITIAL_PERMS_REQUESTED = "initial_permissions_requested";

    private boolean initialPermissionsPending = false;
    private String pendingGeoOrigin = null;
    private GeolocationPermissions.Callback pendingGeoCallback = null;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        if (getBridge() != null && getBridge().getWebView() != null) {
            boolean isDebuggable = (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
            if (isDebuggable) {
                getBridge().getWebView().getSettings().setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
            }

            // Puente nativo seguro para abrir la app de Facebook al vincular cuenta
            getBridge().getWebView().addJavascriptInterface(new PublicStoreNativeBridge(), "PublicStoreNative");

            // Protege contra crashes en Capacitor si la Activity se recrea mientras WebView pide geolocalización
            getBridge().getWebView().setWebChromeClient(new BridgeWebChromeClient(getBridge()) {
                @Override
                public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
                    if (isFinishing() || isDestroyed()) {
                        callback.invoke(origin, false, false);
                        return;
                    }
                    if (hasLocationPermission()) {
                        callback.invoke(origin, true, false);
                        return;
                    }
                    if (initialPermissionsPending) {
                        // Esperar a que termine la solicitud inicial de permisos para evitar diálogos duplicados
                        pendingGeoOrigin = origin;
                        pendingGeoCallback = callback;
                        return;
                    }
                    try {
                        super.onGeolocationPermissionsShowPrompt(origin, callback);
                    } catch (IllegalStateException ex) {
                        callback.invoke(origin, false, false);
                    }
                }
            });
        }

        requestInitialPermissionsIfNeeded();
    }

    private boolean hasLocationPermission() {
        return ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
            || ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    private void requestInitialPermissionsIfNeeded() {
        SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
        if (prefs.getBoolean(KEY_INITIAL_PERMS_REQUESTED, false)) {
            return;
        }

        List<String> needed = new ArrayList<>();
        if (!hasLocationPermission()) {
            needed.add(Manifest.permission.ACCESS_FINE_LOCATION);
            needed.add(Manifest.permission.ACCESS_COARSE_LOCATION);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.READ_MEDIA_IMAGES) != PackageManager.PERMISSION_GRANTED) {
                needed.add(Manifest.permission.READ_MEDIA_IMAGES);
            }
        } else {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.READ_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
                needed.add(Manifest.permission.READ_EXTERNAL_STORAGE);
            }
        }
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            needed.add(Manifest.permission.CAMERA);
        }

        prefs.edit().putBoolean(KEY_INITIAL_PERMS_REQUESTED, true).apply();

        if (!needed.isEmpty()) {
            initialPermissionsPending = true;
            ActivityCompat.requestPermissions(this, needed.toArray(new String[0]), INITIAL_PERMISSIONS_REQUEST_CODE);
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, @NonNull String[] permissions, @NonNull int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == INITIAL_PERMISSIONS_REQUEST_CODE) {
            initialPermissionsPending = false;
            if (pendingGeoCallback != null && pendingGeoOrigin != null) {
                GeolocationPermissions.Callback cb = pendingGeoCallback;
                String origin = pendingGeoOrigin;
                pendingGeoCallback = null;
                pendingGeoOrigin = null;
                cb.invoke(origin, hasLocationPermission(), false);
            }
        }
    }

    @Override
    public void onDestroy() {
        pendingGeoCallback = null;
        pendingGeoOrigin = null;
        if (getBridge() != null && getBridge().getWebView() != null) {
            getBridge().getWebView().stopLoading();
        }
        super.onDestroy();
    }

    private class PublicStoreNativeBridge {
        @JavascriptInterface
        public String openFacebookApp(String authUrl) {
            final String safeUrl = (authUrl != null && (authUrl.startsWith("https://www.facebook.com/") || authUrl.startsWith("https://m.facebook.com/")))
                ? authUrl
                : "https://m.facebook.com/login/";

            PackageManager pm = getPackageManager();
            String[] fbPackages = new String[] { "com.facebook.katana", "com.facebook.lite" };

            for (String pkg : fbPackages) {
                Intent launchIntent = pm.getLaunchIntentForPackage(pkg);
                if (launchIntent != null) {
                    try {
                        // Si es URL OAuth oficial, abrirla directamente en la app de Facebook si la soporta
                        if (authUrl != null && authUrl.startsWith("https://www.facebook.com/")) {
                            Intent oauthIntent = new Intent(Intent.ACTION_VIEW, Uri.parse(safeUrl));
                            oauthIntent.setPackage(pkg);
                            oauthIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                            if (oauthIntent.resolveActivity(pm) != null) {
                                startActivity(oauthIntent);
                                return "app_opened";
                            }
                        }
                        launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                        startActivity(launchIntent);
                        return "app_opened";
                    } catch (Exception ignored) {
                        // Intentar siguiente alternativa
                    }
                }
            }

            // Si la app de Facebook no está instalada en el dispositivo/emulador, abrir login de Facebook en el navegador
            try {
                Intent webIntent = new Intent(Intent.ACTION_VIEW, Uri.parse(safeUrl));
                webIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(webIntent);
                return "web_opened";
            } catch (Exception ex) {
                return "unavailable";
            }
        }
    }
}
