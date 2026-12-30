import { Injectable } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { Observable, catchError, map, throwError } from 'rxjs';
import { environment } from '../../environments/environment';

export type EstatusUbicacion = 'levantamiento' | 'validada' | 'lista_instalacion' | 'instalada';
export type TipoFoto = 'cedula' | 'fachada' | 'acceso' | 'area_instalacion' | 'electrica' | 'internet' | 'otro';

export interface SesionUbicaciones {
  token: string;
  fecha_expiracion?: string;
  usuario: { id_usuario: number; nombre: string; email: string; rol: string; rol_ubicaciones?: string };
  permisos: Record<string, boolean | string>;
}

export interface UbicacionOperativa {
  latitud: number; longitud: number; precision_m?: number | null; velocidad_kmh?: number | null;
  rumbo?: number | null; id_viaje?: number | null; app_version?: string; accion?: string;
}

export interface RutaAsignada {
  id_viaje: number; id_maquina: number; numero_serie: string; destino_nombre: string;
  destino_direccion?: string | null; destino_latitud?: number | string | null;
  destino_longitud?: number | string | null; fecha_limite?: string | null;
  fecha_salida_programada?: string | null; estatus: string; distancia_km?: number | null;
}

export interface ReporteCampo {
  id_reporte: number; categoria: string; asunto: string; mensaje: string; prioridad: string;
  estatus: string; fecha_creacion: string; creado_por_nombre?: string | null; nombre_sitio?: string | null;
}

export interface FotoUbicacion {
  id_foto: number;
  tipo: TipoFoto;
  url: string;
  descripcion?: string;
}

export interface UbicacionResumen {
  id_ubicacion: number;
  folio?: string;
  institucion: string;
  nombre_sitio: string;
  tipo_inmueble?: string;
  estatus: EstatusUbicacion;
  fecha_visita?: string;
  responsable_levantamiento?: string;
  direccion: string;
  municipio?: string;
  estado_geo?: string;
  latitud?: number | string | null;
  longitud?: number | string | null;
  contacto_nombre?: string;
  contacto_telefono?: string;
  electricidad_disponible?: boolean | number | string;
  tipo_internet?: string;
  total_fotos?: number | string;
  fecha_actualizacion?: string;
  [campo: string]: unknown;
}

export interface UbicacionDetalle extends UbicacionResumen {
  fotos?: FotoUbicacion[];
}

export interface FotoPendiente { file: File; tipo: TipoFoto; }

export interface AbastoQrFaltante {
  clave_carril: string; id_maquina: number; numero_serie_maquina: string;
  rol_maquina: number; indice_extension: number; posicion: string; numero_carril: number;
  cantidad_actual: number; capacidad_maxima: number; cantidad_faltante: number;
  porcentaje: number | null; estatus: string;
  disponible_origen: number; cantidad_maxima_planeable: number;
  estado_validacion: string; mensaje_validacion: string | null;
  id_sucursal_origen?: number | null; sucursal_origen?: string | null;
  medicamento: {
    id_producto: number | null; clave: string | null; codigo_barras: string | null;
    nombre: string | null; nombre_comercial: string | null; sustancia_activa: string | null;
    presentacion: string | null; descripcion: string | null; imagen_url: string | null;
  };
}

export interface ReabastoControl {
  id_control: number; id_operacion: string; id_usuario: number; id_maquina_principal: number;
  id_maquina: number; id_carril: number; numero_carril: number; id_producto: number | null;
  codigo_barras: string | null; id_sucursal_origen: number | null; sucursal_origen: string | null;
  cantidad_actual_snapshot: number; capacidad_snapshot: number; faltante_snapshot: number;
  disponible_origen_snapshot: number; cantidad_planeada: number; numero_lote: string | null;
  fecha_caducidad: string | null; estatus: string; observaciones: string | null;
  app_version: string | null; fecha_creacion: string; nombre_producto?: string | null;
  numero_serie_maquina?: string | null; tecnico?: string | null; repetido?: boolean;
}

export interface AbastoQrResultado {
  codigo_qr: string;
  maquina: { id_maquina: number; numero_serie: string; nombre_maquina: string; nombre_ubicacion: string | null };
  ultimo_surtido_sistema: {
    id_planimetria: number; id_reabastecimiento: number | null; nombre_archivo: string | null;
    cargada_por: string | null; filas_leidas: number; piezas_totales: number; fecha_carga: string;
  } | null;
  resumen: { maquinas: number; carriles_con_faltante: number; piezas_faltantes: number; carriles_sin_capacidad: number; stock_total: number; capacidad_total: number };
  faltantes: AbastoQrFaltante[];
  consultado_en: string;
}

interface ApiEnvelope<T> { ok: boolean; data?: T; error?: string; }

@Injectable({ providedIn: 'root' })
export class UbicacionesService {
  private readonly sesionKey = 'ubicaciones_sesion_tecnica';
  private readonly appVersion = 'App MDM 1.3.0';

  constructor(private http: HttpClient) {}

  get baseUrl(): string {
    return (localStorage.getItem('ubicaciones_api_base_url') || environment.apiBaseUrl).replace(/\/$/, '');
  }

  obtenerSesion(): SesionUbicaciones | null {
    try {
      const valor = localStorage.getItem(this.sesionKey);
      if (!valor) return null;
      const sesion = JSON.parse(valor) as SesionUbicaciones;
      if (!sesion.token || !sesion.usuario) return null;
      if (sesion.fecha_expiracion && new Date(sesion.fecha_expiracion).getTime() <= Date.now()) {
        this.cerrarSesion();
        return null;
      }
      return sesion;
    } catch {
      this.cerrarSesion();
      return null;
    }
  }

  iniciarSesion(email: string, password: string): Observable<SesionUbicaciones> {
    return this.http.post<ApiEnvelope<SesionUbicaciones>>(`${this.baseUrl}/android_tecnico_login.php`, {
      email, password, app_version: this.appVersion
    }).pipe(
      map(respuesta => {
        const sesion = this.extraer(respuesta);
        localStorage.setItem(this.sesionKey, JSON.stringify(sesion));
        return sesion;
      }),
      catchError(error => this.normalizarError(error))
    );
  }

  cerrarSesion(): void { localStorage.removeItem(this.sesionKey); }

  enviarUbicacionOperativa(datos: UbicacionOperativa): Observable<{ registrado: boolean; id_viaje?: number | null }> {
    return this.post<{ registrado: boolean; id_viaje?: number | null }>('android_tecnico_ubicacion.php', {
      ...datos, app_version: this.appVersion
    });
  }

  detenerSeguimiento(): Observable<{ detenido: boolean }> {
    return this.post<{ detenido: boolean }>('android_tecnico_ubicacion.php', { accion: 'detener', app_version: this.appVersion });
  }

  iniciarRuta(): Observable<{ iniciado: boolean }> {
    return this.post<{ iniciado: boolean }>('android_tecnico_ubicacion.php', { accion: 'iniciar', app_version: this.appVersion });
  }

  finalizarRuta(): Observable<{ finalizado: boolean }> {
    return this.post<{ finalizado: boolean }>('android_tecnico_ruta.php', { accion: 'finalizar', app_version: this.appVersion });
  }

  rutaAsignada(): Observable<RutaAsignada[]> {
    return this.post<RutaAsignada[]>('android_tecnico_ruta.php', { app_version: this.appVersion });
  }

  listarReportes(): Observable<ReporteCampo[]> {
    return this.post<ReporteCampo[]>('android_ubicacion_reportes.php', { accion: 'listar', app_version: this.appVersion });
  }

  crearReporte(datos: { categoria: string; asunto: string; mensaje: string; prioridad: string; id_ubicacion?: number | null }): Observable<{ id_reporte: number }> {
    return this.post<{ id_reporte: number }>('android_ubicacion_reportes.php', { accion: 'crear', ...datos, app_version: this.appVersion });
  }

  listar(q = '', estatus = ''): Observable<UbicacionResumen[]> {
    return this.post<UbicacionResumen[]>('android_ubicaciones_listar.php', { q, estatus });
  }

  detalle(id: number): Observable<UbicacionDetalle> {
    return this.post<UbicacionDetalle>('android_ubicacion_detalle.php', { id_ubicacion: id });
  }

  guardar(datos: Record<string, unknown>, fotos: FotoPendiente[]): Observable<{ id_ubicacion: number; accion: string }> {
    const body = new FormData();
    Object.entries(datos).forEach(([campo, valor]) => {
      if (valor !== null && valor !== undefined) body.append(campo, String(valor));
    });
    fotos.forEach(foto => body.append(`fotos_${foto.tipo}[]`, foto.file, foto.file.name));
    return this.enviarFormData<{ id_ubicacion: number; accion: string }>('android_ubicacion_guardar.php', body);
  }

  cambiarEstatus(id: number, estatus: EstatusUbicacion): Observable<unknown> {
    return this.post<unknown>('android_ubicacion_estatus.php', { id_ubicacion: id, estatus });
  }

  eliminarFoto(idFoto: number): Observable<unknown> {
    return this.post<unknown>('android_ubicacion_foto_eliminar.php', { id_foto: idFoto });
  }

  sugerirDireccion(latitud: number, longitud: number): Observable<{ direccion_sugerida?: string }> {
    return this.post<{ direccion_sugerida?: string }>('android_ubicacion_sugerida.php', { latitud, longitud });
  }

  consultarAbastoQr(codigoQr: string): Observable<AbastoQrResultado> {
    return this.post<AbastoQrResultado>('android_abasto_qr.php', {
      codigo_qr: codigoQr,
      app_version: this.appVersion
    });
  }

  guardarFormatoReabasto(datos: {
    id_operacion: string; id_maquina: number; numero_carril: number;
    cantidad_planeada: number; numero_lote?: string; fecha_caducidad?: string;
    observaciones?: string;
  }): Observable<ReabastoControl> {
    return this.post<ReabastoControl>('android_reabasto_control.php', {
      accion: 'guardar', ...datos, app_version: this.appVersion
    });
  }

  listarFormatosReabasto(idMaquinaPrincipal: number): Observable<ReabastoControl[]> {
    return this.post<ReabastoControl[]>('android_reabasto_control.php', {
      accion: 'listar', id_maquina_principal: idMaquinaPrincipal, app_version: this.appVersion
    });
  }

  private post<T>(endpoint: string, body: Record<string, unknown>): Observable<T> {
    return this.http.post<ApiEnvelope<T>>(`${this.baseUrl}/${endpoint}`, body, { headers: this.headers() }).pipe(
      map(respuesta => this.extraer(respuesta)),
      catchError(error => this.normalizarError(error))
    );
  }

  private enviarFormData<T>(endpoint: string, body: FormData): Observable<T> {
    return this.http.post<ApiEnvelope<T>>(`${this.baseUrl}/${endpoint}`, body, { headers: this.headers() }).pipe(
      map(respuesta => this.extraer(respuesta)),
      catchError(error => this.normalizarError(error))
    );
  }

  private headers(): HttpHeaders {
    const token = this.obtenerSesion()?.token;
    return token ? new HttpHeaders({ Authorization: `Bearer ${token}` }) : new HttpHeaders();
  }

  private extraer<T>(respuesta: ApiEnvelope<T>): T {
    if (!respuesta?.ok) throw new Error(respuesta?.error || 'El servidor no pudo completar la operación.');
    return respuesta.data === undefined ? ({} as T) : respuesta.data;
  }

  private normalizarError(error: unknown): Observable<never> {
    if (error instanceof Error && !(error instanceof HttpErrorResponse)) return throwError(() => error);
    const httpError = error as HttpErrorResponse;
    const mensaje = httpError.error?.error
      || httpError.error?.message
      || (httpError.status === 0 ? 'No fue posible conectar con el servidor. Revisa tu conexión.' : '')
      || `Error de comunicación con el servidor (${httpError.status}).`;
    return throwError(() => new Error(mensaje));
  }
}
