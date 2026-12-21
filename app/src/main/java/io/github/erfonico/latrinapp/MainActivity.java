package io.github.erfonico.latrinapp;

import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.hardware.GeomagneticField;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.net.Uri;
import android.os.Bundle;
import android.os.SystemClock;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.Build;
import android.provider.Settings;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Locale;

/** Guscio nativo: GPS, bussola e vibrazione. L'interfaccia sta in assets/www. */
public class MainActivity extends Activity implements LocationListener, SensorEventListener {
    private static final String HOST = "appassets.androidplatform.net";
    private static final int PERMISSION_REQUEST = 1;

    private WebView web;
    private LocationManager locations;
    private SensorManager sensors;
    private float declination = 0f;
    private long lastHeadingAt = 0;
    private long lastGpsAt = 0;
    private boolean pageReady = false;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        locations = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
        sensors = (SensorManager) getSystemService(Context.SENSOR_SERVICE);

        web = new WebView(this);
        web.setBackgroundColor(0xFF0B1614);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        // Overpass chiede che ogni app si identifichi.
        s.setUserAgentString(s.getUserAgentString()
                + " Latrinapp/1.0 (+https://github.com/Erfonico/Latrinapp)");
        web.addJavascriptInterface(new Bridge(), "Android");
        web.setWebViewClient(new Client());

        // Android 15 disegna sotto le barre di sistema: lasciamo il margine.
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(0xFF0B1614);
        root.addView(web);
        root.setOnApplyWindowInsetsListener((v, insets) -> {
            v.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                    insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets;
        });
        setContentView(root);
        web.loadUrl("https://" + HOST + "/index.html");

        if (!hasLocationPermission()) requestLocationPermission();
    }

    private boolean hasLocationPermission() {
        return checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
                || checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    private void requestLocationPermission() {
        requestPermissions(new String[]{
                Manifest.permission.ACCESS_FINE_LOCATION,
                Manifest.permission.ACCESS_COARSE_LOCATION}, PERMISSION_REQUEST);
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        if (hasLocationPermission()) startLocation();
        else js("app.onStatus('denied')");
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
        if (hasLocationPermission()) startLocation();
        Sensor rotation = sensors.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR);
        if (rotation != null) sensors.registerListener(this, rotation, SensorManager.SENSOR_DELAY_UI);
    }

    @Override
    protected void onPause() {
        super.onPause();
        web.onPause();
        locations.removeUpdates(this);
        sensors.unregisterListener(this);
    }

    @Override
    protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }

    @SuppressWarnings("MissingPermission")
    private void startLocation() {
        locations.removeUpdates(this);
        boolean any = false;
        for (String provider : new String[]{LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER}) {
            try {
                if (!locations.getAllProviders().contains(provider)) continue;
                locations.requestLocationUpdates(provider, 1000, 1f, this);
                if (locations.isProviderEnabled(provider)) any = true;
                Location last = locations.getLastKnownLocation(provider);
                if (last != null && System.currentTimeMillis() - last.getTime() < 120000) onLocationChanged(last);
            } catch (SecurityException | IllegalArgumentException ignored) {
                // Posizione approssimativa: il GPS preciso non è concesso.
            }
        }
        if (!any) js("app.onStatus('off')");
    }

    @Override
    public void onLocationChanged(Location l) {
        boolean gps = LocationManager.GPS_PROVIDER.equals(l.getProvider());
        // La posizione da rete è meno precisa: la ignoriamo se il GPS è attivo.
        if (gps) lastGpsAt = SystemClock.elapsedRealtime();
        else if (lastGpsAt != 0 && SystemClock.elapsedRealtime() - lastGpsAt < 10000) return;

        declination = new GeomagneticField((float) l.getLatitude(), (float) l.getLongitude(),
                (float) l.getAltitude(), System.currentTimeMillis()).getDeclination();
        js(String.format(Locale.US, "app.onLocation(%.7f,%.7f,%.1f,%.2f,%.1f)",
                l.getLatitude(), l.getLongitude(),
                l.hasAccuracy() ? l.getAccuracy() : -1f,
                l.hasSpeed() ? l.getSpeed() : 0f,
                l.hasBearing() ? l.getBearing() : -1f));
    }

    @Override public void onProviderEnabled(String provider) { if (hasLocationPermission()) startLocation(); }
    @Override public void onProviderDisabled(String provider) {
        if (LocationManager.GPS_PROVIDER.equals(provider)) js("app.onStatus('off')");
    }
    @Override public void onStatusChanged(String provider, int status, Bundle extras) { }

    @Override
    public void onSensorChanged(SensorEvent event) {
        long now = SystemClock.elapsedRealtime();
        if (now - lastHeadingAt < 100) return;
        lastHeadingAt = now;

        float[] r = new float[9];
        SensorManager.getRotationMatrixFromVector(r, event.values);
        float[] used = r;
        // Telefono in verticale: misuriamo dove punta il retro, non il bordo alto.
        if (Math.abs(r[8]) < 0.7f) {
            used = new float[9];
            SensorManager.remapCoordinateSystem(r, SensorManager.AXIS_X, SensorManager.AXIS_Z, used);
        }
        float[] o = new float[3];
        SensorManager.getOrientation(used, o);
        double heading = (Math.toDegrees(o[0]) + declination + 360) % 360;
        js(String.format(Locale.US, "app.onHeading(%.1f)", heading));
    }

    @Override public void onAccuracyChanged(Sensor sensor, int accuracy) { }

    private void js(String code) {
        if (pageReady) web.evaluateJavascript("window.app&&" + code, null);
    }

    private class Bridge {
        @JavascriptInterface
        public void vibrate() {
            Vibrator v = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
            if (v == null) return;
            long[] pattern = {0, 200, 120, 200, 120, 400};
            if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createWaveform(pattern, -1));
            else v.vibrate(pattern, -1);
        }

        @JavascriptInterface
        public void openSettings() {
            runOnUiThread(() -> {
                if (hasLocationPermission()) {
                    startActivity(new Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS));
                } else {
                    startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                            Uri.fromParts("package", getPackageName(), null)));
                }
            });
        }
    }

    private class Client extends WebViewClient {
        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            if (!HOST.equals(url.getHost())) return null;
            String path = url.getPath() == null ? "" : url.getPath().substring(1);
            String type = path.endsWith(".js") ? "text/javascript"
                    : path.endsWith(".css") ? "text/css"
                    : path.endsWith(".html") ? "text/html" : "text/plain";
            try {
                return new WebResourceResponse(type, "UTF-8", getAssets().open("www/" + path));
            } catch (IOException e) {
                return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", null,
                        new ByteArrayInputStream(new byte[0]));
            }
        }

        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            if (HOST.equals(request.getUrl().getHost())) return false;
            startActivity(new Intent(Intent.ACTION_VIEW, request.getUrl()));
            return true;
        }

        @Override
        public void onPageFinished(WebView view, String url) {
            pageReady = true;
            if (hasLocationPermission()) startLocation();
        }
    }
}
