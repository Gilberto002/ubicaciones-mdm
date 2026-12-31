import { Component, OnDestroy, OnInit } from '@angular/core';
import { AlertController, ToastController } from '@ionic/angular';
import { Geolocation } from '@capacitor/geolocation';
import { Browser } from '@capacitor/browser';
import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor, registerPlugin } from '@capacitor/core';
import type { PluginListenerHandle } from '@capacitor/core';
import {
  CapacitorBarcodeScanner,
  CapacitorBarcodeScannerAndroidScanningLibrary,
  CapacitorBarcodeScannerCameraDirection,
  CapacitorBarcodeScannerScanOrientation,
  CapacitorBarcodeScannerTypeHint
} from '@capacitor/barcode-scanner';
import { firstValueFrom } from 'rxjs';
import {
  AbastoQrFaltante, AbastoQrResultado, AccesoMaquinaError, EstatusUbicacion, FotoPendiente, LoteTraspaso, OrigenCandidato,
  ReabastoControl, SesionUbicaciones, TipoFoto, TraspasoValidacionError,
  UbicacionDetalle, UbicacionResumen, UbicacionesService, RutaAsignada, ReporteCampo
} from '../services/ubicaciones.service';

type Vista = 'login' | 'dashboard' | 'lista' | 'abasto' | 'perfil' | 'detalle' | 'formulario';

interface FormularioUbicacion {
  id_ubicacion: number | null; institucion: string; nombre_sitio: string; tipo_inmueble: string;
  estatus: EstatusUbicacion; fecha_visita: string; responsable_levantamiento: string;
  direccion: string; colonia: string; municipio: string; estado_geo: string; codigo_postal: string;
  latitud: number | null; longitud: number | null; referencia_ubicacion: string;
  acceso_inmueble: string; horario_acceso: string; restricciones_acceso: string; ruta_ingreso: string;
  piso_ubicacion: string; elevador: boolean; escaleras: boolean; requiere_permiso: boolean;
  electricidad_disponible: boolean; voltaje: string; contacto_tierra: boolean; distancia_contacto: string;
  observaciones_electricas: string; tipo_internet: string; proveedor_internet: string; nivel_senal: string;
  wifi_disponible: boolean; ethernet_disponible: boolean; observaciones_internet: string;
  contacto_nombre: string; contacto_cargo: string; contacto_telefono: string; contacto_email: string;
  observaciones_generales: string;
}

interface EvidenciaLocal extends FotoPendiente { preview: string; }
interface LoteCaptura { numeroLote: string; fechaCaducidad: string; cantidad: number | null; error: string; }
interface CapturaReabasto {
  idSucursalOrigen: number | null; sucursalOrigenNombre: string; disponibleOrigen: number;
  mostrarOrigenes: boolean; cargandoOrigenes: boolean; estadoOrigenes: string; mensajeOrigenes: string;
  origenes: OrigenCandidato[]; lotes: LoteCaptura[];
  ejecutando: boolean; mensaje: string; folio: number | null;
  sinAcceso: boolean; mensajeAcceso: string;
}

interface IndicadorDashboard {
  etiqueta: string;
  detalle: string;
  valor: number;
  icono: string;
  clase: string;
}

interface InstitucionDashboard {
  nombre: string;
  total: number;
  porcentaje: number;
}

interface BackgroundLocationPlugin {
  start(options: { apiUrl: string; token: string }): Promise<void>;
  stop(): Promise<void>;
  isActive(): Promise<{ activo: boolean }>;
}

interface ContactoSoporte {
  area: string; nombre: string; telefono: string; icono: string; nota: string;
}

const BackgroundLocation = registerPlugin<BackgroundLocationPlugin>('BackgroundLocation');

@Component({
  selector: 'app-ubicaciones',
  templateUrl: './ubicaciones.page.html',
  styleUrls: ['./ubicaciones.page.scss']
})
export class UbicacionesPage implements OnInit, OnDestroy {
  vista: Vista = 'login';
  sesion: SesionUbicaciones | null = null;
  email = '';
  password = '';
  mostrarPassword = false;
  cargando = false;
  guardando = false;
  error = '';
  busqueda = '';
  filtroEstatus = '';
  ubicaciones: UbicacionResumen[] = [];
  ubicacionesVisibles: UbicacionResumen[] = [];
  detalle: UbicacionDetalle | null = null;
  abastoQr: AbastoQrResultado | null = null;
  capturasReabasto: Record<string, CapturaReabasto> = {};
  historialReabasto: ReabastoControl[] = [];
  cargandoHistorialReabasto = false;
  codigoQrManual = '';
  escaneandoQr = false;
  paso = 0;
  fotosPendientes: EvidenciaLocal[] = [];
  formulario: FormularioUbicacion = this.formularioVacio();
  private origenFormulario: 'dashboard' | 'lista' | 'detalle' = 'lista';
  private backListener?: PluginListenerHandle;
  private seguimientoId: string | null = null;
  private seguimientoNativo = false;
  seguimientoActivo = false;
  seguimientoCargando = false;
  rutasAsignadas: RutaAsignada[] = [];
  reportes: ReporteCampo[] = [];
  reportesCargando = false;
  mostrarReportes = false;
  reporteCategoria = 'internet_red';
  reporteAsunto = '';
  reporteMensaje = '';
  reportePrioridad = 'normal';
  reporteUbicacion: number | null = null;
  reporteEnviando = false;

  resumen: Record<EstatusUbicacion | 'total', number> = { total: 0, levantamiento: 0, validada: 0, lista_instalacion: 0, instalada: 0 };
  porcentajeInstalado = 0;
  gradienteAvance = 'conic-gradient(#5369d8 0deg, #e6e9f3 0deg 360deg)';
  totalEntidades = 0;
  distribucionEstatus: Array<{ valor: EstatusUbicacion; etiqueta: string; total: number; porcentaje: number; clase: string }> = [];
  indicadoresCalidad: IndicadorDashboard[] = [];
  institucionesDashboard: InstitucionDashboard[] = [];
  readonly fechaDashboard = new Intl.DateTimeFormat('es-MX', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
  readonly contactosSoporte: ContactoSoporte[] = [
    { area: 'Mantenimiento', nombre: 'Gustavo Alberto', telefono: '5635808952', icono: 'construct-outline', nota: 'Mantenimiento y reparaciones' },
    { area: 'TI / Internet', nombre: 'Eikar', telefono: '5610134740', icono: 'wifi-outline', nota: 'Director de TI' },
    { area: 'Acceso / Vending general', nombre: 'Jonathan', telefono: '5611234476', icono: 'key-outline', nota: 'Entradas, accesos y operación general de vending' },
    { area: 'Torre de Control', nombre: 'Torre de Control', telefono: '5513954603', icono: 'shield-checkmark-outline', nota: 'Monitoreo y atención operativa' }
  ];

  readonly pasos = [
    { nombre: 'Sitio', icono: 'business-outline' }, { nombre: 'Ubicación', icono: 'location-outline' },
    { nombre: 'Acceso', icono: 'walk-outline' }, { nombre: 'Servicios', icono: 'flash-outline' },
    { nombre: 'Contacto', icono: 'person-outline' }, { nombre: 'Evidencias', icono: 'camera-outline' }
  ];
  readonly estados: Array<{ valor: EstatusUbicacion; etiqueta: string }> = [
    { valor: 'levantamiento', etiqueta: 'En levantamiento' }, { valor: 'validada', etiqueta: 'Validada' },
    { valor: 'lista_instalacion', etiqueta: 'Lista para instalar' }, { valor: 'instalada', etiqueta: 'Instalada' }
  ];
  readonly categoriasFoto: Array<{ valor: TipoFoto; etiqueta: string; ayuda: string; icono: string }> = [
    { valor: 'cedula', etiqueta: 'Cédula', ayuda: 'Identificación o placa del inmueble', icono: 'document-text-outline' },
    { valor: 'fachada', etiqueta: 'Fachada', ayuda: 'Exterior y referencias visibles', icono: 'business-outline' },
    { valor: 'acceso', etiqueta: 'Acceso', ayuda: 'Entradas, pasillos y obstáculos', icono: 'enter-outline' },
    { valor: 'area_instalacion', etiqueta: 'Área de instalación', ayuda: 'Espacio final para la máquina', icono: 'scan-outline' },
    { valor: 'electrica', etiqueta: 'Electricidad', ayuda: 'Contacto, tablero y tierra física', icono: 'flash-outline' },
    { valor: 'internet', etiqueta: 'Conectividad', ayuda: 'Módem, Ethernet o señal', icono: 'wifi-outline' },
    { valor: 'otro', etiqueta: 'Otra evidencia', ayuda: 'Permisos, riesgos o adecuaciones', icono: 'images-outline' }
  ];

  constructor(
    private api: UbicacionesService,
    private toastController: ToastController,
    private alertController: AlertController
  ) {}

  ngOnInit(): void {
    this.sesion = this.api.obtenerSesion();
    if (this.sesion && !this.sesion.permisos?.['perfil_ubicaciones']) {
      this.api.cerrarSesion();
      this.sesion = null;
    }
    if (this.sesion) {
      this.vista = 'dashboard'; void this.cargarUbicaciones(); void this.cargarRutasAsignadas();
      if (Capacitor.isNativePlatform()) void BackgroundLocation.isActive().then(r => { this.seguimientoActivo = r.activo; this.seguimientoNativo = r.activo; }).catch(() => {});
    }
    void CapacitorApp.addListener('backButton', () => {
      if (this.vista === 'detalle' || this.vista === 'formulario') this.volver();
      else if (this.vista === 'lista' || this.vista === 'abasto' || this.vista === 'perfil') this.vista = 'dashboard';
      else if (this.vista === 'dashboard') void CapacitorApp.exitApp();
    }).then(listener => { this.backListener = listener; });
  }

  ngOnDestroy(): void {
    void this.detenerSeguimiento(false);
    this.limpiarPreviews();
    void this.backListener?.remove();
  }

  get nombreUsuario(): string { return this.sesion?.usuario.nombre || 'Técnico'; }
  get puedeEditar(): boolean { return this.sesion?.permisos?.['puede_editar_ubicaciones'] === true; }
  get puedeCrear(): boolean { return false; }
  get puedeCambiarEstatus(): boolean { return this.sesion?.permisos?.['puede_cambiar_estatus_ubicacion'] === true; }
  get puedeEliminarFotos(): boolean { return this.sesion?.permisos?.['puede_eliminar_fotos_ubicacion'] === true; }
  get puedePrepararReabasto(): boolean { return this.sesion?.permisos?.['puede_preparar_reabasto'] === true; }
  get puedeCompartirUbicacion(): boolean { return this.sesion?.permisos?.['puede_compartir_ubicacion'] === true; }
  get esVistaPrincipal(): boolean { return this.vista === 'dashboard' || this.vista === 'lista' || this.vista === 'abasto' || this.vista === 'perfil'; }
  get totalBorradores(): number { return localStorage.getItem('ubicaciones_borrador') ? 1 : 0; }
  get instalacionesPendientes(): number { return Math.max(0, this.resumen.total - this.resumen.instalada); }
  get equiposAsignados(): number { return new Set(this.ubicaciones.map(item => Number(item['id_maquina'] || 0)).filter(Boolean)).size; }
  get avanceInstalacion(): number {
    if (!this.ubicaciones.length) return 0;
    const total = this.ubicaciones.reduce((sum, item) => sum + Number(item['porcentaje_avance'] || 0), 0);
    return Math.round(total / this.ubicaciones.length);
  }
  telefonoLink(telefono: string): string { return `tel:${telefono.replace(/[^0-9+]/g, '')}`; }

  get perfilUbicaciones(): string { return String(this.sesion?.permisos?.['perfil_ubicaciones'] || this.sesion?.usuario.rol_ubicaciones || 'planeacion'); }
  get perfilUbicacionesNombre(): string {
    return ({ admin: 'Administrador', planeacion: 'Planeación', logistica: 'Logística', mantenimiento: 'Mantenimiento', sistemas: 'Sistemas' } as Record<string, string>)[this.perfilUbicaciones] || 'Planeación';
  }
  get categoriasFotoVisibles(): Array<{ valor: TipoFoto; etiqueta: string; ayuda: string; icono: string }> {
    const permitidas: Record<string, TipoFoto[]> = {
      admin: ['cedula', 'fachada', 'acceso', 'area_instalacion', 'electrica', 'internet', 'otro'],
      planeacion: ['cedula', 'fachada'], logistica: ['acceso', 'area_instalacion'], mantenimiento: ['electrica'], sistemas: ['internet']
    };
    const tipos = permitidas[this.perfilUbicaciones] || [];
    return this.categoriasFoto.filter(categoria => tipos.includes(categoria.valor));
  }

  puedeEditarPaso(indice: number): boolean {
    const permisosPorPaso = ['puede_editar_sitio', 'puede_editar_ubicacion', 'puede_editar_logistica', '', 'puede_editar_contacto', 'puede_editar_evidencias'];
    if (indice === 3) return this.puedeEditarServicio('mantenimiento') || this.puedeEditarServicio('sistemas');
    return permisosPorPaso[indice] ? this.sesion?.permisos?.[permisosPorPaso[indice]] === true : false;
  }

  puedeEditarServicio(tipo: 'mantenimiento' | 'sistemas'): boolean {
    return this.sesion?.permisos?.[`puede_editar_${tipo}`] === true;
  }

  private actualizarMetricas(): void {
    this.resumen = this.ubicaciones.reduce((c, item) => { c.total++; c[item.estatus]++; return c; },
      { total: 0, levantamiento: 0, validada: 0, lista_instalacion: 0, instalada: 0 });
    this.porcentajeInstalado = this.porcentaje(this.resumen.instalada);
    const grados = this.porcentajeInstalado * 3.6;
    this.gradienteAvance = `conic-gradient(#5369d8 0deg ${grados}deg, #e6e9f3 ${grados}deg 360deg)`;
    this.totalEntidades = new Set(this.ubicaciones.map(item => String(item.estado_geo || '').trim()).filter(Boolean)).size;
    const clases: Record<EstatusUbicacion, string> = {
      levantamiento: 'levantamiento', validada: 'validada', lista_instalacion: 'lista', instalada: 'instalada'
    };
    this.distribucionEstatus = this.estados.map(estado => ({
      ...estado,
      total: this.resumen[estado.valor],
      porcentaje: this.porcentaje(this.resumen[estado.valor]),
      clase: clases[estado.valor]
    }));
    const conGps = this.ubicaciones.filter(item => this.tieneValor(item.latitud) && this.tieneValor(item.longitud)).length;
    const conFotos = this.ubicaciones.filter(item => Number(item.total_fotos || 0) > 0).length;
    const conElectricidad = this.ubicaciones.filter(item => this.booleano(item.electricidad_disponible)).length;
    const conInternet = this.ubicaciones.filter(item => String(item.tipo_internet || '').trim() !== '').length;
    this.indicadoresCalidad = [
      { etiqueta: 'Georreferenciadas', detalle: `${conGps} con coordenadas`, valor: this.porcentaje(conGps), icono: 'navigate-outline', clase: 'gps' },
      { etiqueta: 'Con evidencia', detalle: `${conFotos} con fotografías`, valor: this.porcentaje(conFotos), icono: 'images-outline', clase: 'fotos' },
      { etiqueta: 'Energía validada', detalle: `${conElectricidad} puntos listos`, valor: this.porcentaje(conElectricidad), icono: 'flash-outline', clase: 'energia' },
      { etiqueta: 'Red documentada', detalle: `${conInternet} evaluaciones`, valor: this.porcentaje(conInternet), icono: 'wifi-outline', clase: 'red' }
    ];
    const conteo = this.ubicaciones.reduce<Record<string, number>>((acumulado, item) => {
      const nombre = String(item.institucion || 'Sin institución').trim() || 'Sin institución';
      acumulado[nombre] = (acumulado[nombre] || 0) + 1;
      return acumulado;
    }, {});
    this.institucionesDashboard = Object.entries(conteo)
      .map(([nombre, total]) => ({ nombre, total, porcentaje: this.porcentaje(total) }))
      .sort((a, b) => b.total - a.total || a.nombre.localeCompare(b.nombre))
      .slice(0, 4);
  }

  async iniciarSesion(): Promise<void> {
    if (!this.email.trim() || !this.password) { await this.toast('Escribe tu correo y contraseña.', 'warning'); return; }
    this.cargando = true; this.error = '';
    try {
      this.sesion = await firstValueFrom(this.api.iniciarSesion(this.email.trim(), this.password));
      this.password = ''; this.vista = 'dashboard'; await this.cargarUbicaciones(); await this.cargarRutasAsignadas();
    } catch (error) { this.error = this.mensajeError(error); }
    finally { this.cargando = false; }
  }

  async cargarUbicaciones(event?: CustomEvent): Promise<void> {
    this.cargando = !event; this.error = '';
    try {
      this.ubicaciones = await firstValueFrom(this.api.listar(this.busqueda.trim(), this.filtroEstatus));
      this.ubicacionesVisibles = this.ubicaciones.slice(0, 5);
      this.actualizarMetricas();
    }
    catch (error) { this.error = this.mensajeError(error); }
    finally {
      this.cargando = false;
      const refresher = event?.target as HTMLIonRefresherElement | undefined;
      if (refresher) await refresher.complete();
    }
  }

  filtrarPor(estatus: string): void {
    this.filtroEstatus = this.filtroEstatus === estatus ? '' : estatus;
    this.vista = 'lista';
    void this.cargarUbicaciones();
  }

  cambiarSeccion(vista: 'dashboard' | 'lista' | 'abasto' | 'perfil'): void {
    this.vista = vista;
    this.error = '';
    if (vista === 'dashboard' && (this.filtroEstatus || this.busqueda)) {
      this.filtroEstatus = '';
      this.busqueda = '';
      void this.cargarUbicaciones();
    }
  }

  async escanearQrAbasto(): Promise<void> {
    this.escaneandoQr = true;
    this.error = '';
    try {
      const resultado = await CapacitorBarcodeScanner.scanBarcode({
        hint: CapacitorBarcodeScannerTypeHint.QR_CODE,
        scanInstructions: 'Coloca dentro del recuadro el QR de abasto de la maquina',
        scanButton: false,
        cameraDirection: CapacitorBarcodeScannerCameraDirection.BACK,
        scanOrientation: CapacitorBarcodeScannerScanOrientation.PORTRAIT,
        android: { scanningLibrary: CapacitorBarcodeScannerAndroidScanningLibrary.ZXING }
      });
      const codigo = String(resultado.ScanResult || '').trim();
      if (codigo) {
        this.codigoQrManual = codigo;
        await this.consultarAbastoQr();
      }
    } catch (error) {
      await this.toast(this.mensajeError(error), 'error');
    } finally {
      this.escaneandoQr = false;
    }
  }

  async consultarAbastoQr(): Promise<void> {
    const codigo = this.codigoQrManual.trim();
    if (!codigo) {
      await this.toast('Escanea o escribe el codigo QR de abasto.', 'warning');
      return;
    }
    this.cargando = true;
    this.error = '';
    try {
      this.abastoQr = await firstValueFrom(this.api.consultarAbastoQr(codigo));
      this.capturasReabasto = {};
      for (const item of this.abastoQr.faltantes) {
        this.capturasReabasto[item.clave_carril] = this.nuevaCaptura(item);
      }
      await this.cargarHistorialReabasto();
    } catch (error) {
      this.abastoQr = null;
      this.error = this.mensajeError(error);
    } finally {
      this.cargando = false;
    }
  }

  limpiarAbastoQr(): void {
    this.abastoQr = null;
    this.capturasReabasto = {};
    this.historialReabasto = [];
    this.codigoQrManual = '';
    this.error = '';
  }

  private nuevaCaptura(item: AbastoQrFaltante): CapturaReabasto {
    return {
      idSucursalOrigen: item.id_sucursal_origen ?? null,
      sucursalOrigenNombre: item.sucursal_origen || '',
      disponibleOrigen: item.disponible_origen || 0,
      mostrarOrigenes: false, cargandoOrigenes: false,
      estadoOrigenes: item.estado_validacion, mensajeOrigenes: '',
      origenes: [],
      lotes: [this.nuevoLote(item.cantidad_maxima_planeable > 0 ? item.cantidad_maxima_planeable : null)],
      ejecutando: false, mensaje: '', folio: null,
      sinAcceso: false, mensajeAcceso: ''
    };
  }

  private nuevoLote(cantidad: number | null = null): LoteCaptura {
    return { numeroLote: '', fechaCaducidad: '', cantidad, error: '' };
  }

  async cargarOrigenes(item: AbastoQrFaltante): Promise<void> {
    const captura = this.capturasReabasto[item.clave_carril];
    if (!captura) return;
    captura.mostrarOrigenes = true;
    captura.cargandoOrigenes = true;
    captura.mensajeOrigenes = '';
    try {
      const res = await firstValueFrom(this.api.listarOrigenesCarril(item.id_maquina, item.numero_carril));
      captura.sinAcceso = false;
      captura.mensajeAcceso = '';
      captura.origenes = res.origenes || [];
      captura.estadoOrigenes = res.estado_validacion;
      captura.mensajeOrigenes = res.mensaje_validacion || '';
      // refresca el hueco real del carril con el dato fresco de B (evita 422 por espacio)
      if (res.carril) {
        if (typeof res.carril.capacidad_maxima === 'number') item.capacidad_maxima = res.carril.capacidad_maxima;
        if (typeof res.carril.cantidad_faltante === 'number') item.cantidad_faltante = res.carril.cantidad_faltante;
      }
      // si el QR no traía origen y hay candidatos, preselecciona el sugerido o el primero
      if (captura.idSucursalOrigen == null && captura.origenes.length) {
        const sug = captura.origenes.find(o => o.es_origen_del_qr) || captura.origenes[0];
        this.seleccionarOrigen(item, sug);
      }
    } catch (error) {
      captura.mostrarOrigenes = false;
      if (error instanceof AccesoMaquinaError) {
        captura.sinAcceso = true;
        captura.mensajeAcceso = error.message;
      } else {
        await this.toast(this.mensajeError(error), 'error');
      }
    } finally {
      captura.cargandoOrigenes = false;
    }
  }

  seleccionarOrigen(item: AbastoQrFaltante, origen: OrigenCandidato): void {
    const captura = this.capturasReabasto[item.clave_carril];
    if (!captura) return;
    captura.idSucursalOrigen = origen.id_sucursal;
    captura.sucursalOrigenNombre = origen.nombre;
    captura.disponibleOrigen = origen.disponible;
  }

  agregarLote(item: AbastoQrFaltante): void {
    const captura = this.capturasReabasto[item.clave_carril];
    if (captura) captura.lotes.push(this.nuevoLote());
  }

  quitarLote(item: AbastoQrFaltante, indice: number): void {
    const captura = this.capturasReabasto[item.clave_carril];
    if (captura && captura.lotes.length > 1) captura.lotes.splice(indice, 1);
  }

  totalPiezas(captura: CapturaReabasto): number {
    return captura.lotes.reduce((s, l) => s + (Number(l.cantidad) || 0), 0);
  }

  puedeEjecutar(item: AbastoQrFaltante, captura: CapturaReabasto): boolean {
    return this.puedePrepararReabasto
      && !captura.sinAcceso
      && captura.idSucursalOrigen != null
      && captura.disponibleOrigen > 0
      && this.totalPiezas(captura) > 0
      && !captura.ejecutando;
  }

  async ejecutarTraspaso(item: AbastoQrFaltante): Promise<void> {
    const captura = this.capturasReabasto[item.clave_carril];
    if (!captura || captura.ejecutando) return;
    captura.lotes.forEach(l => l.error = '');

    if (captura.idSucursalOrigen == null) {
      await this.toast('Elige primero de dónde sale el medicamento.', 'warning');
      return;
    }
    const total = this.totalPiezas(captura);
    if (total <= 0) {
      await this.toast('Captura al menos un lote con cantidad mayor a cero.', 'warning');
      return;
    }
    if (total > item.cantidad_faltante) {
      await this.toast(`El carril solo tiene espacio para ${item.cantidad_faltante} pieza(s).`, 'warning');
      return;
    }
    if (total > captura.disponibleOrigen) {
      await this.toast(`El origen solo tiene ${captura.disponibleOrigen} pieza(s) vigentes.`, 'warning');
      return;
    }

    const lotes: LoteTraspaso[] = captura.lotes.map(l => ({
      numero_lote: l.numeroLote.trim(), fecha_caducidad: l.fechaCaducidad, cantidad: Number(l.cantidad)
    }));

    captura.ejecutando = true;
    captura.mensaje = '';
    try {
      const res = await firstValueFrom(this.api.ejecutarTraspasoCarril({
        id_maquina: item.id_maquina,
        numero_carril: item.numero_carril,
        id_sucursal_origen: captura.idSucursalOrigen,
        codigo_barras: item.medicamento?.codigo_barras || undefined,
        lotes
      }));
      captura.folio = res.id_reabastecimiento;
      captura.mensaje = res.mensaje || `Traspaso aplicado: ${res.piezas_traspasadas} pieza(s).`;
      // refresca el carril con la respuesta, sin volver a llamar al QR
      item.cantidad_actual = res.cantidad_nueva;
      if (res.capacidad_maxima) item.capacidad_maxima = res.capacidad_maxima;
      item.cantidad_faltante = Math.max(0, item.capacidad_maxima - item.cantidad_actual);
      item.porcentaje = item.capacidad_maxima ? Math.round((item.cantidad_actual / item.capacidad_maxima) * 100) : item.porcentaje;
      captura.disponibleOrigen = Math.max(0, captura.disponibleOrigen - res.piezas_traspasadas);
      captura.lotes = [this.nuevoLote()];
      await this.toast('Traspaso aplicado. Inventario actualizado.', 'success');
      await this.cargarHistorialReabasto();
    } catch (error) {
      if (error instanceof AccesoMaquinaError) {
        captura.sinAcceso = true;
        captura.mensajeAcceso = error.message;
      } else if (error instanceof TraspasoValidacionError) {
        for (const e of error.errores) {
          const l = captura.lotes[e.fila - 1];
          if (l) l.error = e.error;
        }
        await this.toast('Revisa los lotes marcados en rojo.', 'warning');
      } else {
        await this.toast(this.mensajeError(error), 'error');
      }
    } finally {
      captura.ejecutando = false;
    }
  }

  async cargarHistorialReabasto(): Promise<void> {
    if (!this.abastoQr || !this.puedePrepararReabasto) {
      this.historialReabasto = [];
      return;
    }
    this.cargandoHistorialReabasto = true;
    try {
      this.historialReabasto = await firstValueFrom(
        this.api.listarFormatosReabasto(this.abastoQr.maquina.id_maquina)
      );
    } catch {
      this.historialReabasto = [];
    } finally {
      this.cargandoHistorialReabasto = false;
    }
  }

  fechaHoraReabasto(valor: string): string {
    const fecha = new Date(valor);
    return Number.isNaN(fecha.getTime()) ? valor : new Intl.DateTimeFormat('es-MX', {
      dateStyle: 'short', timeStyle: 'short'
    }).format(fecha);
  }

  usarCantidadSugerida(item: AbastoQrFaltante): void {
    const captura = this.capturasReabasto[item.clave_carril];
    if (captura && captura.lotes[0]) captura.lotes[0].cantidad = item.cantidad_maxima_planeable > 0 ? item.cantidad_maxima_planeable : null;
  }

  imagenUbicacion(ubicacion: UbicacionResumen): string {
    const campos = ['foto_portada_url', 'foto_fachada_url', 'imagen_url', 'foto_url'];
    const imagen = campos.map(campo => ubicacion[campo]).find(valor => typeof valor === 'string' && valor.trim());
    return typeof imagen === 'string' ? this.urlImagen(imagen) : 'assets/img/hospital.png';
  }

  usarImagenHospital(event: Event): void {
    const imagen = event.target as HTMLImageElement;
    if (!imagen.src.endsWith('/hospital.png')) imagen.src = 'assets/img/hospital.png';
  }

  async abrirDetalle(ubicacion: UbicacionResumen): Promise<void> {
    this.cargando = true;
    try {
      this.detalle = await firstValueFrom(this.api.detalle(ubicacion.id_ubicacion));
      this.detalle.fotos?.forEach(foto => { foto.url = this.urlImagen(foto.url); });
      this.vista = 'detalle';
    }
    catch (error) { await this.toast(this.mensajeError(error), 'error'); }
    finally { this.cargando = false; }
  }

  private urlImagen(url: string): string {
    if (/^(https?:|data:|blob:)/i.test(url)) return url;
    try { return new URL('/' + url.replace(/^\/+/, ''), this.api.baseUrl).toString(); }
    catch { return url; }
  }

  nuevaUbicacion(): void {
    if (!this.puedeCrear) { void this.toast('Tu perfil puede actualizar su área, pero no crear ubicaciones.', 'warning'); return; }
    this.origenFormulario = this.vista === 'dashboard' ? 'dashboard' : 'lista';
    this.formulario = this.formularioVacio(); this.detalle = null; this.paso = 0;
    this.limpiarPreviews(); this.vista = 'formulario';
  }

  editarUbicacion(): void {
    if (!this.detalle) return;
    this.origenFormulario = 'detalle';
    const d = this.detalle as Record<string, unknown>;
    this.formulario = {
      ...this.formularioVacio(),
      id_ubicacion: Number(d['id_ubicacion']), institucion: String(d['institucion'] || ''),
      nombre_sitio: String(d['nombre_sitio'] || ''), tipo_inmueble: String(d['tipo_inmueble'] || ''),
      estatus: (d['estatus'] || 'levantamiento') as EstatusUbicacion, fecha_visita: String(d['fecha_visita'] || ''),
      responsable_levantamiento: String(d['responsable_levantamiento'] || ''), direccion: String(d['direccion'] || ''),
      colonia: String(d['colonia'] || ''), municipio: String(d['municipio'] || ''), estado_geo: String(d['estado_geo'] || ''),
      codigo_postal: String(d['codigo_postal'] || ''), latitud: this.numeroONull(d['latitud']), longitud: this.numeroONull(d['longitud']),
      referencia_ubicacion: String(d['referencia_ubicacion'] || ''), acceso_inmueble: String(d['acceso_inmueble'] || ''),
      horario_acceso: String(d['horario_acceso'] || ''), restricciones_acceso: String(d['restricciones_acceso'] || ''),
      ruta_ingreso: String(d['ruta_ingreso'] || ''), piso_ubicacion: String(d['piso_ubicacion'] || ''),
      elevador: this.booleano(d['elevador']), escaleras: this.booleano(d['escaleras']), requiere_permiso: this.booleano(d['requiere_permiso']),
      electricidad_disponible: this.booleano(d['electricidad_disponible']), voltaje: String(d['voltaje'] || ''),
      contacto_tierra: this.booleano(d['contacto_tierra']), distancia_contacto: String(d['distancia_contacto'] || ''),
      observaciones_electricas: String(d['observaciones_electricas'] || ''), tipo_internet: String(d['tipo_internet'] || ''),
      proveedor_internet: String(d['proveedor_internet'] || ''), nivel_senal: String(d['nivel_senal'] || ''),
      wifi_disponible: this.booleano(d['wifi_disponible']), ethernet_disponible: this.booleano(d['ethernet_disponible']),
      observaciones_internet: String(d['observaciones_internet'] || ''), contacto_nombre: String(d['contacto_nombre'] || ''),
      contacto_cargo: String(d['contacto_cargo'] || ''), contacto_telefono: String(d['contacto_telefono'] || ''),
      contacto_email: String(d['contacto_email'] || ''), observaciones_generales: String(d['observaciones_generales'] || '')
    };
    this.paso = 0; this.limpiarPreviews(); this.vista = 'formulario';
  }

  volver(): void {
    if (this.vista === 'formulario' && this.origenFormulario === 'detalle' && this.detalle) {
      this.vista = 'detalle';
      return;
    }
    this.vista = this.vista === 'formulario' && this.origenFormulario === 'dashboard' ? 'dashboard' : 'lista';
    this.detalle = null;
  }
  siguientePaso(): void { if (this.validarPaso()) this.paso = Math.min(this.pasos.length - 1, this.paso + 1); }
  pasoAnterior(): void { this.paso = Math.max(0, this.paso - 1); }
  seleccionarPaso(indice: number): void { if (indice <= this.paso) this.paso = indice; }

  async obtenerGps(): Promise<void> {
    this.cargando = true;
    try {
      const permiso = await Geolocation.requestPermissions();
      if (permiso.location === 'denied') throw new Error('Activa el permiso de ubicación para capturar el punto GPS.');
      const posicion = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 15000 });
      this.formulario.latitud = Number(posicion.coords.latitude.toFixed(7));
      this.formulario.longitud = Number(posicion.coords.longitude.toFixed(7));
      try {
        const sugerencia = await firstValueFrom(this.api.sugerirDireccion(this.formulario.latitud, this.formulario.longitud));
        if (sugerencia.direccion_sugerida && !this.formulario.direccion) this.formulario.direccion = sugerencia.direccion_sugerida;
      } catch { /* La coordenada sigue siendo útil sin geocodificación. */ }
      await this.toast('Ubicación GPS capturada.', 'success');
    } catch (error) { await this.toast(this.mensajeError(error), 'error'); }
    finally { this.cargando = false; }
  }

  async abrirMapa(ubicacion: UbicacionResumen | UbicacionDetalle | FormularioUbicacion): Promise<void> {
    const lat = Number(ubicacion.latitud); const lng = Number(ubicacion.longitud);
    const destino = Number.isFinite(lat) && Number.isFinite(lng) ? `${lat},${lng}` : encodeURIComponent(ubicacion.direccion || '');
    if (!destino) { await this.toast('Faltan dirección o coordenadas.', 'warning'); return; }
    await Browser.open({ url: `https://www.google.com/maps/dir/?api=1&destination=${destino}` });
  }

  seleccionarFotos(event: Event, tipo: TipoFoto): void {
    const input = event.target as HTMLInputElement; const archivos = Array.from(input.files || []);
    const disponibles = Math.max(0, 24 - this.fotosPendientes.length - Number(this.detalle?.fotos?.length || 0));
    for (const archivo of archivos.slice(0, disponibles)) {
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(archivo.type)) { void this.toast(`${archivo.name}: formato no permitido.`, 'warning'); continue; }
      if (archivo.size > 8 * 1024 * 1024) { void this.toast(`${archivo.name}: supera 8 MB.`, 'warning'); continue; }
      this.fotosPendientes.push({ file: archivo, tipo, preview: URL.createObjectURL(archivo) });
    }
    if (archivos.length > disponibles) void this.toast('La ficha admite hasta 24 fotografías.', 'warning');
    input.value = '';
  }

  fotosDeTipo(tipo: TipoFoto): EvidenciaLocal[] { return this.fotosPendientes.filter(foto => foto.tipo === tipo); }
  quitarFotoPendiente(indice: number): void {
    const foto = this.fotosPendientes[indice]; if (foto) URL.revokeObjectURL(foto.preview); this.fotosPendientes.splice(indice, 1);
  }

  async eliminarFotoGuardada(idFoto: number): Promise<void> {
    const alerta = await this.alertController.create({
      header: 'Eliminar fotografía', message: 'Esta evidencia se eliminará definitivamente.',
      buttons: [{ text: 'Cancelar', role: 'cancel' }, { text: 'Eliminar', handler: () => void this.confirmarEliminarFoto(idFoto) }]
    });
    await alerta.present();
  }

  async guardarBorrador(): Promise<void> {
    localStorage.setItem('ubicaciones_borrador', JSON.stringify(this.formulario));
    await this.toast('Borrador guardado en el dispositivo.', 'success');
  }

  async recuperarBorrador(): Promise<void> {
    try {
      const valor = localStorage.getItem('ubicaciones_borrador'); if (!valor) return;
      this.formulario = { ...this.formularioVacio(), ...(JSON.parse(valor) as Partial<FormularioUbicacion>) };
      this.paso = 0; this.vista = 'formulario';
    } catch { localStorage.removeItem('ubicaciones_borrador'); await this.toast('El borrador no se pudo recuperar.', 'warning'); }
  }

  async guardarUbicacion(): Promise<void> {
    if (!this.validarTodo()) return;
    this.guardando = true;
    try {
      const datos: Record<string, unknown> = { ...this.formulario };
      ['elevador', 'escaleras', 'requiere_permiso', 'electricidad_disponible', 'contacto_tierra', 'wifi_disponible', 'ethernet_disponible']
        .forEach(campo => datos[campo] = datos[campo] ? 1 : 0);
      const respuesta = await firstValueFrom(this.api.guardar(datos, this.fotosPendientes));
      localStorage.removeItem('ubicaciones_borrador'); this.limpiarPreviews();
      await this.toast(`Ubicación ${respuesta.accion || 'guardada'} correctamente.`, 'success');
      this.vista = 'lista'; await this.cargarUbicaciones();
    } catch (error) {
      localStorage.setItem('ubicaciones_borrador', JSON.stringify(this.formulario));
      await this.toast(`${this.mensajeError(error)} El formulario quedó como borrador.`, 'error');
    } finally { this.guardando = false; }
  }

  async cambiarEstatus(estatus: EstatusUbicacion): Promise<void> {
    if (!this.detalle || this.detalle.estatus === estatus) return;
    const alerta = await this.alertController.create({
      header: 'Actualizar estado', message: `La ficha cambiará a “${this.etiquetaEstatus(estatus)}”.`,
      buttons: [{ text: 'Cancelar', role: 'cancel' }, { text: 'Confirmar', handler: () => void this.confirmarEstatus(estatus) }]
    });
    await alerta.present();
  }

  async actualizarVisita(estatus: 'en_proceso' | 'visitada' | 'omitida'): Promise<void> {
    if (!this.detalle) return;
    const mensaje = estatus === 'visitada' ? 'La ubicación quedará marcada como visitada e instalada.'
      : estatus === 'omitida' ? 'La ubicación quedará bloqueada para revisión.'
      : 'Se iniciará el trabajo de instalación en esta ubicación.';
    const alerta = await this.alertController.create({
      header: 'Actualizar avance', message: mensaje,
      inputs: estatus === 'visitada' ? [
        { name: 'numero_serie', type: 'text', placeholder: 'Número de serie de la máquina', attributes: { maxlength: 80, autocapitalize: 'characters' } },
        { name: 'anydesk_numero', type: 'text', placeholder: 'Número de AnyDesk', attributes: { maxlength: 80, inputmode: 'numeric' } }
      ] : [],
      buttons: [{ text: 'Cancelar', role: 'cancel' }, { text: 'Confirmar', handler: (data) => void this.confirmarVisita(estatus, String(data?.numero_serie || '').trim(), String(data?.anydesk_numero || '').trim()) }]
    });
    await alerta.present();
  }

  private async confirmarVisita(estatus: 'en_proceso' | 'visitada' | 'omitida', numeroSerie = '', anydeskNumero = ''): Promise<void> {
    if (!this.detalle) return;
    if (estatus === 'visitada' && !anydeskNumero) {
      await this.toast('Captura el numero de AnyDesk antes de confirmar la instalacion.', 'warning');
      return;
    }
    try {
      await firstValueFrom(this.api.actualizarVisita(this.detalle.id_ubicacion, estatus, '', numeroSerie, anydeskNumero));
      if (estatus === 'visitada') await this.toast(`AnyDesk guardado: ${anydeskNumero}`, 'success');
      await this.toast(estatus === 'visitada' ? 'Instalación registrada.' : 'Avance actualizado.', 'success');
      await this.cargarUbicaciones();
      await this.cargarRutasAsignadas();
      if (estatus === 'visitada') {
        const ruta = this.rutasAsignadas[0];
        const faltan = Math.max(0, Number(ruta?.total_sucursales || 0) - Number(ruta?.sucursales_visitadas || 0));
        this.lanzarConfeti();
        await this.toast(faltan > 0 ? `Instalación completada. Te faltan ${faltan} ${faltan === 1 ? 'ubicación' : 'ubicaciones'}.` : '¡Ruta completada! Ya no tienes ubicaciones pendientes.', 'success');
      }
      await this.abrirDetalle(this.detalle);
    } catch (error) { await this.toast(this.mensajeError(error), 'error'); }
  }

  async alternarSeguimiento(): Promise<void> {
    if (this.seguimientoActivo) { await this.finalizarRuta(); return; }
    this.seguimientoCargando = true;
    try {
      if (!this.rutasAsignadas.length) throw new Error('No tienes una ruta asignada para iniciar.');
      const permiso = await Geolocation.requestPermissions();
      if (permiso.location === 'denied') throw new Error('Activa el permiso de ubicacion para compartir tu ruta.');
      await firstValueFrom(this.api.iniciarRuta());
      if (Capacitor.isNativePlatform()) {
        await BackgroundLocation.start({ apiUrl: this.api.baseUrl, token: this.sesion?.token || '' });
        this.seguimientoNativo = true;
      } else {
        this.seguimientoId = await Geolocation.watchPosition({ enableHighAccuracy: true, timeout: 15000, maximumAge: 10000 }, (posicion, error) => {
          if (error || !posicion) return;
          void firstValueFrom(this.api.enviarUbicacionOperativa({
            latitud: Number(posicion.coords.latitude.toFixed(7)), longitud: Number(posicion.coords.longitude.toFixed(7)),
            precision_m: posicion.coords.accuracy ?? null,
            velocidad_kmh: posicion.coords.speed == null ? null : Number((posicion.coords.speed * 3.6).toFixed(2)), rumbo: posicion.coords.heading ?? null
          })).catch(() => {});
        });
      }
      this.seguimientoActivo = true;
      await this.toast('Seguimiento de ruta activado.', 'success');
    } catch (error) { await this.toast(this.mensajeError(error), 'error'); }
    finally { this.seguimientoCargando = false; }
  }

  async finalizarRuta(): Promise<void> {
    if (!this.seguimientoActivo) return;
    const alerta = await this.alertController.create({
      header: 'Confirmar ruta terminada',
      message: 'Se detendra el GPS y el viaje quedara registrado como completado para las metricas.',
      buttons: [{ text: 'Cancelar', role: 'cancel' }, { text: 'Confirmar', handler: () => void this.confirmarFinalizarRuta() }]
    });
    await alerta.present();
  }

  private async confirmarFinalizarRuta(): Promise<void> {
    this.seguimientoCargando = true;
    try {
      await firstValueFrom(this.api.finalizarRuta());
      await this.detenerSeguimiento(false);
      this.rutasAsignadas = [];
      await this.toast('Ruta terminada y registrada correctamente.', 'success');
    } catch (error) { await this.toast(this.mensajeError(error), 'error'); }
    finally { this.seguimientoCargando = false; }
  }

  private async detenerSeguimiento(notificar: boolean): Promise<void> {
    if (this.seguimientoId) {
      await Geolocation.clearWatch({ id: this.seguimientoId }).catch(() => {});
      this.seguimientoId = null;
    }
    if (this.seguimientoNativo) await BackgroundLocation.stop().catch(() => {});
    if (this.seguimientoActivo) await firstValueFrom(this.api.detenerSeguimiento()).catch(() => {});
    this.seguimientoActivo = false;
    this.seguimientoNativo = false;
    if (notificar) await this.toast('Seguimiento de ruta detenido.', 'success');
  }

  async cerrarSesionTecnica(): Promise<void> { await this.detenerSeguimiento(false); this.api.cerrarSesion(); this.sesion = null; this.ubicaciones = []; this.ubicacionesVisibles = []; this.vista = 'login'; }
  async cargarRutasAsignadas(): Promise<void> {
    if (!this.sesion) return;
    try { this.rutasAsignadas = await firstValueFrom(this.api.rutaAsignada()); }
    catch { this.rutasAsignadas = []; }
  }

  async cargarReportes(): Promise<void> {
    this.reportesCargando = true;
    try { this.reportes = await firstValueFrom(this.api.listarReportes()); }
    catch { this.reportes = []; }
    finally { this.reportesCargando = false; }
  }

  abrirReportes(): void {
    this.mostrarReportes = true;
    void this.cargarReportes();
  }

  cerrarReportes(): void { this.mostrarReportes = false; }

  async enviarReporte(): Promise<void> {
    if (!this.reporteAsunto.trim() || !this.reporteMensaje.trim()) {
      await this.toast('Escribe un asunto y describe el problema.', 'warning'); return;
    }
    this.reporteEnviando = true;
    try {
      await firstValueFrom(this.api.crearReporte({ categoria: this.reporteCategoria, asunto: this.reporteAsunto.trim(), mensaje: this.reporteMensaje.trim(), prioridad: this.reportePrioridad, id_ubicacion: this.reporteUbicacion }));
      this.reporteAsunto = ''; this.reporteMensaje = ''; this.reportePrioridad = 'normal'; this.reporteUbicacion = null;
      await this.cargarReportes();
      await this.toast('Reporte enviado correctamente.', 'success');
    } catch (error) { await this.toast(this.mensajeError(error), 'error'); }
    finally { this.reporteEnviando = false; }
  }
  etiquetaEstatus(estatus: string): string { return this.estados.find(item => item.valor === estatus)?.etiqueta || estatus; }
  claseEstatus(estatus: string): string { return `estado-${estatus || 'levantamiento'}`; }
  fechaLegible(fecha?: string): string {
    if (!fecha) return 'Sin fecha'; const valor = new Date(/^\d{4}-\d{2}-\d{2}$/.test(fecha) ? `${fecha}T12:00:00` : fecha);
    return Number.isNaN(valor.getTime()) ? fecha : new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', year: 'numeric' }).format(valor);
  }

  private validarPaso(): boolean {
    if (this.paso === 0 && (!this.formulario.institucion || !this.formulario.nombre_sitio)) { void this.toast('Completa institución y nombre del sitio.', 'warning'); return false; }
    if (this.paso === 1 && !this.formulario.direccion) { void this.toast('La dirección es obligatoria.', 'warning'); return false; }
    return true;
  }

  private validarTodo(): boolean {
    if (!this.formulario.institucion || !this.formulario.nombre_sitio || !this.formulario.direccion) {
      this.paso = !this.formulario.institucion || !this.formulario.nombre_sitio ? 0 : 1;
      void this.toast('Completa los campos obligatorios.', 'warning'); return false;
    }
    if ((this.formulario.latitud === null) !== (this.formulario.longitud === null)) { this.paso = 1; void this.toast('Captura latitud y longitud juntas.', 'warning'); return false; }
    if (this.formulario.latitud !== null && (this.formulario.latitud < -90 || this.formulario.latitud > 90)) { this.paso = 1; void this.toast('Latitud fuera de rango.', 'warning'); return false; }
    if (this.formulario.longitud !== null && (this.formulario.longitud < -180 || this.formulario.longitud > 180)) { this.paso = 1; void this.toast('Longitud fuera de rango.', 'warning'); return false; }
    if (this.formulario.contacto_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(this.formulario.contacto_email)) { this.paso = 4; void this.toast('Revisa el correo del contacto.', 'warning'); return false; }
    return true;
  }

  private async confirmarEstatus(estatus: EstatusUbicacion): Promise<void> {
    if (!this.detalle) return; this.cargando = true;
    try {
      await firstValueFrom(this.api.cambiarEstatus(this.detalle.id_ubicacion, estatus)); this.detalle.estatus = estatus;
      const item = this.ubicaciones.find(u => u.id_ubicacion === this.detalle?.id_ubicacion); if (item) item.estatus = estatus;
      this.actualizarMetricas();
      await this.toast('Estado actualizado.', 'success');
    } catch (error) { await this.toast(this.mensajeError(error), 'error'); }
    finally { this.cargando = false; }
  }

  private async confirmarEliminarFoto(idFoto: number): Promise<void> {
    try {
      await firstValueFrom(this.api.eliminarFoto(idFoto));
      if (this.detalle?.fotos) this.detalle.fotos = this.detalle.fotos.filter(f => f.id_foto !== idFoto);
      await this.toast('Fotografía eliminada.', 'success');
    } catch (error) { await this.toast(this.mensajeError(error), 'error'); }
  }

  private formularioVacio(): FormularioUbicacion {
    const hoy = new Date(); const fecha = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(hoy.getDate()).padStart(2, '0')}`;
    return {
      id_ubicacion: null, institucion: '', nombre_sitio: '', tipo_inmueble: '', estatus: 'levantamiento', fecha_visita: fecha,
      responsable_levantamiento: this.sesion?.usuario.nombre || '', direccion: '', colonia: '', municipio: '', estado_geo: '',
      codigo_postal: '', latitud: null, longitud: null, referencia_ubicacion: '', acceso_inmueble: '', horario_acceso: '',
      restricciones_acceso: '', ruta_ingreso: '', piso_ubicacion: '', elevador: false, escaleras: false, requiere_permiso: false,
      electricidad_disponible: false, voltaje: '', contacto_tierra: false, distancia_contacto: '', observaciones_electricas: '',
      tipo_internet: '', proveedor_internet: '', nivel_senal: '', wifi_disponible: false, ethernet_disponible: false,
      observaciones_internet: '', contacto_nombre: '', contacto_cargo: '', contacto_telefono: '', contacto_email: '', observaciones_generales: ''
    };
  }

  private booleano(valor: unknown): boolean { return valor === true || valor === 1 || valor === '1'; }
  private tieneValor(valor: unknown): boolean { return valor !== null && valor !== undefined && String(valor).trim() !== '' && Number.isFinite(Number(valor)); }
  private porcentaje(valor: number): number { return this.resumen.total ? Math.round((valor / this.resumen.total) * 100) : 0; }
  private lanzarConfeti(): void {
    const capa = document.createElement('div'); capa.className = 'confetti-layer';
    for (let i = 0; i < 72; i++) {
      const pieza = document.createElement('i'); pieza.style.setProperty('--x', `${Math.round(Math.random() * 100)}vw`);
      pieza.style.setProperty('--delay', `${(Math.random() * .35).toFixed(2)}s`); pieza.style.setProperty('--duracion', `${(1.8 + Math.random() * 1.8).toFixed(2)}s`);
      pieza.style.setProperty('--giro', `${Math.round(Math.random() * 720 - 360)}deg`); pieza.style.setProperty('--xfin', `${Math.round(Math.random() * 360 - 180)}px`); pieza.style.setProperty('--color', ['#087b70', '#5369d8', '#f4b942', '#e56575', '#36a269'][i % 5]); capa.appendChild(pieza);
    }
    document.body.appendChild(capa); window.setTimeout(() => capa.remove(), 4300);
  }
  private numeroONull(valor: unknown): number | null { return valor === null || valor === undefined || valor === '' ? null : Number(valor); }
  private limpiarPreviews(): void { this.fotosPendientes.forEach(f => URL.revokeObjectURL(f.preview)); this.fotosPendientes = []; }
  private mensajeError(error: unknown): string { return error instanceof Error ? error.message : 'Ocurrió un error inesperado.'; }
  private async toast(mensaje: string, tipo: 'success' | 'error' | 'warning'): Promise<void> {
    const toast = await this.toastController.create({ message: mensaje, duration: tipo === 'error' ? 4500 : 2800, position: 'top', cssClass: `ml-toast ml-toast-${tipo}`, buttons: [{ icon: 'close-outline', role: 'cancel' }] });
    await toast.present();
  }
}
