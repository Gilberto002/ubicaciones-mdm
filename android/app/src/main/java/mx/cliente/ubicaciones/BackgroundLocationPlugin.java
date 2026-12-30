package mx.cliente.ubicaciones;

import android.content.Context;
import android.content.Intent;
import android.os.Build;

import androidx.core.content.ContextCompat;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "BackgroundLocation")
public class BackgroundLocationPlugin extends Plugin {
    private static final String PREFS = "seguimiento_ubicaciones";

    @PluginMethod
    public void start(PluginCall call) {
        String apiUrl = call.getString("apiUrl", "");
        String token = call.getString("token", "");
        if (apiUrl.isEmpty() || token.isEmpty()) {
            call.reject("Faltan los datos de autenticacion para el seguimiento");
            return;
        }
        getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
                .putString("apiUrl", apiUrl).putString("token", token).putBoolean("activo", true).apply();
        Intent intent = new Intent(getContext(), BackgroundLocationService.class);
        intent.putExtra("apiUrl", apiUrl);
        intent.putExtra("token", token);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            ContextCompat.startForegroundService(getContext(), intent);
        } else {
            getContext().startService(intent);
        }
        call.resolve();
    }

    @PluginMethod
    public void stop(PluginCall call) {
        getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean("activo", false).apply();
        getContext().stopService(new Intent(getContext(), BackgroundLocationService.class));
        call.resolve();
    }

    @PluginMethod
    public void isActive(PluginCall call) {
        boolean activo = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean("activo", false);
        call.resolve(new com.getcapacitor.JSObject().put("activo", activo));
    }
}
