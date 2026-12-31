import { Injectable } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { Observable, catchError, delay, map, of, throwError } from 'rxjs';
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
  id_viaje: number; id_ruta?: number; clave?: string; nombre?: string;
  id_maquina?: number; numero_serie?: string; destino_nombre?: string;
  destino_direccion?: string | null; destino_latitud?: number | string | null;
  destino_longitud?: number | string | null; fecha_limite?: string | null;
  fecha_salida_programada?: string | null; estatus: string; distancia_km?: number | null;
  total_sucursales?: number; sucursales_visitadas?: number; total_equipos?: number;
  avance_instalacion?: number;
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

export interface OrigenCandidato {
  id_sucursal: number; nombre: string; disponible: number;
  es_almacen: boolean; es_origen_del_qr: boolean;
}

export interface CarrilResumen { cantidad_faltante?: number; capacidad_maxima?: number; }

export interface OrigenesCarrilResultado {
  estado_validacion: string; mensaje_validacion: string | null; origenes: OrigenCandidato[];
  carril?: CarrilResumen | null;
}

export interface LoteTraspaso { numero_lote: string; fecha_caducidad: string; cantidad: number; }

export interface TraspasoResultado {
  id_maquina: number; numero_carril: number; id_reabastecimiento: number | null;
  id_sucursal_origen: number; id_sucursal_virtual: number | null;
  lotes_registrados: number; piezas_traspasadas: number;
  cantidad_nueva: number; capacidad_maxima: number; mensaje: string;
}

export interface ErrorFilaLote { fila: number; error: string; }

/** Se lanza en el 422 del traspaso: trae el detalle por fila de lote para marcar la fila exacta. */
export class TraspasoValidacionError extends Error {
  constructor(message: string, public readonly errores: ErrorFilaLote[]) {
    super(message);
    this.name = 'TraspasoValidacionError';
  }
}

/** Se lanza en el 403 de la ACL por máquina: el técnico no tiene acceso a esa máquina. */
export class AccesoMaquinaError extends Error {
  constructor(message = 'No tienes acceso a esta máquina.') {
    super(message);
    this.name = 'AccesoMaquinaError';
  }
}

interface ApiEnvelope<T> { ok: boolean; data?: T; error?: string; meta?: unknown; }

@Injectable({ providedIn: 'root' })
export class UbicacionesService {
  private readonly sesionKey = 'ubicaciones_sesion_tecnica';
  private readonly appVersion = 'MDM Connect 1.3.1';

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

  actualizarVisita(idUbicacion: number, estatus: 'pendiente' | 'en_proceso' | 'visitada' | 'omitida', observaciones = '', numeroSerie = '', anydeskNumero = ''): Observable<{ actualizado: boolean }> {
    return this.post<{ actualizado: boolean }>('android_ubicacion_visita.php', {
      id_ubicacion: idUbicacion, estatus, observaciones, numero_serie: numeroSerie, anydesk_numero: anydeskNumero, app_version: this.appVersion
    });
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

  // ===== TRASPASO DE CARRIL (reabasto con movimiento real de inventario) =====

  /**
   * Orígenes candidatos para surtir ESTE carril: almacenes CEDIS/ALMAC (o
   * marcados con la bandera) que tengan existencia vigente del producto del
   * carril. numero_carril es obligatorio: de él sale el producto. Devuelve
   * también estado_validacion para explicar una lista vacía
   * (sin_mapeo_cedis / sin_existencia / ...).
   */
  listarOrigenesCarril(idMaquina: number, numeroCarril: number, q = ''): Observable<OrigenesCarrilResultado> {
    if (this.mockBackend) return this.mockOrigenes();
    // Contrato B: data[] trae los orígenes; estado_validacion y mensaje_validacion
    // van en la RAÍZ del envelope (hermanos de data), no dentro de data.
    return this.http.post<ApiEnvelope<OrigenCandidato[]> & { estado_validacion?: string; mensaje_validacion?: string | null; carril?: CarrilResumen | null }>(
      `${this.baseUrl}/android_abasto_origenes.php`,
      { id_maquina: idMaquina, numero_carril: numeroCarril, q, app_version: this.appVersion },
      { headers: this.headers() }
    ).pipe(
      map(r => {
        if (!r?.ok) throw new Error(r?.error || 'El servidor no pudo listar los orígenes.');
        return {
          estado_validacion: r.estado_validacion || 'disponible',
          mensaje_validacion: r.mensaje_validacion ?? null,
          origenes: r.data || [],
          carril: r.carril ?? null
        } as OrigenesCarrilResultado;
      }),
      catchError(error => this.normalizarErrorAcceso(error))
    );
  }

  /**
   * Ejecuta el traspaso REAL en un solo paso: descuenta del origen por
   * lote/caducidad, surte el carril, genera folio y deja trazabilidad ERP.
   * En 422 lanza TraspasoValidacionError con el detalle por fila de lote.
   */
  ejecutarTraspasoCarril(datos: {
    id_maquina: number; numero_carril: number; id_sucursal_origen: number;
    codigo_barras?: string; lotes: LoteTraspaso[];
  }): Observable<TraspasoResultado> {
    if (this.mockBackend) return this.mockTraspaso(datos);
    return this.http.post<ApiEnvelope<TraspasoResultado>>(
      `${this.baseUrl}/android_traspaso_carril.php`,
      { ...datos, app_version: this.appVersion },
      { headers: this.headers() }
    ).pipe(
      map(respuesta => this.extraer(respuesta)),
      catchError(error => this.normalizarErrorTraspaso(error))
    );
  }

  private normalizarErrorTraspaso(error: unknown): Observable<never> {
    if (error instanceof Error && !(error instanceof HttpErrorResponse)) return throwError(() => error);
    const httpError = error as HttpErrorResponse;
    const cuerpo = httpError.error as { error?: string; message?: string; meta?: { errores?: ErrorFilaLote[] }; errores?: ErrorFilaLote[] } | undefined;
    if (httpError.status === 403) return throwError(() => new AccesoMaquinaError(cuerpo?.error || cuerpo?.message));
    const errores: ErrorFilaLote[] = cuerpo?.meta?.errores || cuerpo?.errores || [];
    const mensaje = cuerpo?.error
      || cuerpo?.message
      || (httpError.status === 0 ? 'No fue posible conectar con el servidor. Revisa tu conexión.' : '')
      || `Error de comunicación con el servidor (${httpError.status}).`;
    if (errores.length) return throwError(() => new TraspasoValidacionError(mensaje, errores));
    return throwError(() => new Error(mensaje));
  }

  private normalizarErrorAcceso(error: unknown): Observable<never> {
    if (error instanceof Error && !(error instanceof HttpErrorResponse)) return throwError(() => error);
    const httpError = error as HttpErrorResponse;
    const cuerpo = httpError.error as { error?: string; message?: string } | undefined;
    if (httpError.status === 403) return throwError(() => new AccesoMaquinaError(cuerpo?.error || cuerpo?.message));
    const mensaje = cuerpo?.error
      || cuerpo?.message
      || (httpError.status === 0 ? 'No fue posible conectar con el servidor. Revisa tu conexión.' : '')
      || `Error de comunicación con el servidor (${httpError.status}).`;
    return throwError(() => new Error(mensaje));
  }

  // ----- MOCK mientras el backend del peer (GitLab) no está desplegado -------
  // Imita el contrato, incluida la validación por lote, para probar el flujo y
  // ver el 422 por fila. Apágalo con localStorage 'mdm_mock_backend' = '0'
  // cuando android_abasto_origenes.php / android_traspaso_carril.php estén vivos.
  private get mockBackend(): boolean {
    try { return localStorage.getItem('mdm_mock_backend') !== '0'; } catch { return true; }
  }

  private get mockAcl403(): boolean {
    try { return localStorage.getItem('mdm_mock_acl') === '403'; } catch { return false; }
  }

  private mockOrigenes(): Observable<OrigenesCarrilResultado> {
    if (this.mockAcl403) return throwError(() => new AccesoMaquinaError());
    const escenario = (() => { try { return localStorage.getItem('mdm_mock_origenes') || 'ok'; } catch { return 'ok'; } })();
    if (escenario === 'sin_existencia') {
      return of({ estado_validacion: 'sin_existencia', mensaje_validacion: '[MOCK] Hay sucursales, pero ninguna con existencia vigente de este medicamento.', origenes: [] as OrigenCandidato[] }).pipe(delay(400));
    }
    if (escenario === 'sin_mapeo_cedis') {
      return of({ estado_validacion: 'sin_mapeo_cedis', mensaje_validacion: '[MOCK] El producto del carril no cruza al catálogo CEDIS (código sin mapeo).', origenes: [] as OrigenCandidato[] }).pipe(delay(400));
    }
    if (escenario === 'solo_clinicas') {
      // Caso real medido por el peer (máquina 31, carril 1): 0 almacenes, puras clínicas con stock.
      return of({
        estado_validacion: 'disponible', mensaje_validacion: null,
        origenes: [
          { id_sucursal: 6134, nombre: 'MDM COLONIA LOMA LINDA', disponible: 500, es_almacen: false, es_origen_del_qr: true },
          { id_sucursal: 6135, nombre: 'MDM COLONIA POPULAR 89', disponible: 500, es_almacen: false, es_origen_del_qr: false },
          { id_sucursal: 9, nombre: 'CADUCOS', disponible: 9, es_almacen: false, es_origen_del_qr: false },
          { id_sucursal: 707, nombre: 'MOSI Tepeapulco', disponible: 5, es_almacen: false, es_origen_del_qr: false }
        ]
      }).pipe(delay(400));
    }
    return of({
      estado_validacion: 'disponible', mensaje_validacion: null,
      origenes: [
        { id_sucursal: 839, nombre: 'CEDIS XOCHIMILCO 2', disponible: 120, es_almacen: true, es_origen_del_qr: true },
        { id_sucursal: 402, nombre: 'ALMACEN CRM', disponible: 15, es_almacen: true, es_origen_del_qr: false },
        { id_sucursal: 707, nombre: 'MOSI Tepeapulco', disponible: 5, es_almacen: false, es_origen_del_qr: false }
      ]
    }).pipe(delay(400));
  }

  private mockTraspaso(datos: { id_maquina: number; numero_carril: number; id_sucursal_origen: number; lotes: LoteTraspaso[] }): Observable<TraspasoResultado> {
    if (this.mockAcl403) return throwError(() => new AccesoMaquinaError());
    const errores: ErrorFilaLote[] = [];
    datos.lotes.forEach((l, i) => {
      const fila = i + 1;
      if (!l.numero_lote || !String(l.numero_lote).trim()) errores.push({ fila, error: 'El número de lote es obligatorio.' });
      else if (!this.fechaRealValida(l.fecha_caducidad)) errores.push({ fila, error: 'La caducidad debe ser una fecha real (AAAA-MM-DD).' });
      else if (!Number.isInteger(l.cantidad) || l.cantidad <= 0) errores.push({ fila, error: 'La cantidad debe ser un entero mayor a cero.' });
    });
    if (errores.length) return throwError(() => new TraspasoValidacionError('Hay lotes con errores. Corrige las filas marcadas.', errores));
    const piezas = datos.lotes.reduce((s, l) => s + (Number(l.cantidad) || 0), 0);
    return of({
      id_maquina: datos.id_maquina, numero_carril: datos.numero_carril,
      id_reabastecimiento: Math.floor(100000 + Math.random() * 900000),
      id_sucursal_origen: datos.id_sucursal_origen, id_sucursal_virtual: 70000 + datos.id_maquina,
      lotes_registrados: datos.lotes.length, piezas_traspasadas: piezas,
      cantidad_nueva: piezas, capacidad_maxima: Math.max(piezas, piezas + 5),
      mensaje: `[MOCK] Traspaso aplicado: ${piezas} pieza(s) desde la sucursal ${datos.id_sucursal_origen}.`
    }).pipe(delay(600));
  }

  private fechaRealValida(valor: string): boolean {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(valor || '')) return false;
    const [a, m, d] = valor.split('-').map(Number);
    const fecha = new Date(a, m - 1, d);
    return fecha.getFullYear() === a && fecha.getMonth() === m - 1 && fecha.getDate() === d;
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
