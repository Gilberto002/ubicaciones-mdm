package mx.cliente.ubicaciones;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Context;
import android.content.pm.PackageManager;
import android.location.Criteria;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.IBinder;

import androidx.core.app.ActivityCompat;

import org.json.JSONObject;

import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class BackgroundLocationService extends Service implements LocationListener {
    private static final String CHANNEL_ID = "seguimiento_ruta";
    private static final int NOTIFICATION_ID = 9141;
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private LocationManager locationManager;
    private String apiUrl;
    private String token;

    @Override public void onCreate() {
        super.onCreate();
        locationManager = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
        crearCanalNotificacion();
    }

    @Override public int onStartCommand(android.content.Intent intent, int flags, int startId) {
        android.content.SharedPreferences preferencias = getSharedPreferences("seguimiento_ubicaciones", MODE_PRIVATE);
        apiUrl = intent != null ? intent.getStringExtra("apiUrl") : preferencias.getString("apiUrl", null);
        token = intent != null ? intent.getStringExtra("token") : preferencias.getString("token", null);
        if (apiUrl == null || token == null) {
            stopSelf();
            return START_NOT_STICKY;
        }
        startForeground(NOTIFICATION_ID, crearNotificacion());
        iniciarGps();
        return START_STICKY;
    }

    private void iniciarGps() {
        if (ActivityCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED
                && ActivityCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION) != PackageManager.PERMISSION_GRANTED) return;
        String proveedor = locationManager.getBestProvider(new Criteria(), true);
        if (proveedor == null) proveedor = LocationManager.GPS_PROVIDER;
        locationManager.requestLocationUpdates(proveedor, 10000L, 10f, this);
    }

    @Override public void onLocationChanged(Location location) {
        final double lat = location.getLatitude();
        final double lng = location.getLongitude();
        final float accuracy = location.hasAccuracy() ? location.getAccuracy() : 0f;
        final float speed = location.hasSpeed() ? location.getSpeed() : 0f;
        final float bearing = location.hasBearing() ? location.getBearing() : 0f;
        executor.execute(() -> enviar(lat, lng, accuracy, speed, bearing));
    }

    private void enviar(double lat, double lng, float accuracy, float speed, float bearing) {
        HttpURLConnection conexion = null;
        try {
            URL url = new URL(apiUrl + (apiUrl.endsWith("/") ? "" : "/") + "android_tecnico_ubicacion.php");
            conexion = (HttpURLConnection) url.openConnection();
            conexion.setRequestMethod("POST");
            conexion.setConnectTimeout(15000);
            conexion.setReadTimeout(15000);
            conexion.setDoOutput(true);
            conexion.setRequestProperty("Authorization", "Bearer " + token);
            conexion.setRequestProperty("Content-Type", "application/json; charset=UTF-8");
            JSONObject body = new JSONObject();
            body.put("latitud", lat); body.put("longitud", lng); body.put("precision_m", accuracy);
            body.put("velocidad_kmh", speed * 3.6); body.put("rumbo", bearing); body.put("app_version", "App MDM 1.3.0");
            try (OutputStream salida = conexion.getOutputStream()) { salida.write(body.toString().getBytes(StandardCharsets.UTF_8)); }
            conexion.getResponseCode();
        } catch (Exception ignored) {
            // La siguiente lectura GPS reintentara el envio sin detener el servicio.
        } finally { if (conexion != null) conexion.disconnect(); }
    }

    private void crearCanalNotificacion() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel canal = new NotificationChannel(CHANNEL_ID, "Seguimiento de ruta", NotificationManager.IMPORTANCE_LOW);
            canal.setDescription("Indica que la ubicacion se esta compartiendo durante una ruta");
            getSystemService(NotificationManager.class).createNotificationChannel(canal);
        }
    }

    private Notification crearNotificacion() {
        Notification.Builder builder = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                ? new Notification.Builder(this, CHANNEL_ID) : new Notification.Builder(this);
        return builder.setContentTitle("Ruta en seguimiento").setContentText("Tu ubicacion se esta compartiendo con el panel de distribucion")
                .setSmallIcon(android.R.drawable.ic_menu_mylocation).setOngoing(true).setCategory(Notification.CATEGORY_SERVICE).build();
    }

    @Override public void onDestroy() {
        if (locationManager != null) locationManager.removeUpdates(this);
        executor.shutdownNow();
        getSharedPreferences("seguimiento_ubicaciones", MODE_PRIVATE).edit().putBoolean("activo", false).apply();
        super.onDestroy();
    }

    @Override public IBinder onBind(android.content.Intent intent) { return null; }
}
