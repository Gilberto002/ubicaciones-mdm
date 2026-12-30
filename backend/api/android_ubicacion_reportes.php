<?php
declare(strict_types=1);

require_once dirname(__DIR__, 2) . '/config/bootstrap.php';

use App\Api\AndroidApi;
use App\Database\Connection;
use App\Maquinas\TecnicoAndroid;
use App\Security\Security;

AndroidApi::habilitarCors();
AndroidApi::requirePost();
$body = AndroidApi::body();

function ensureAndroidLocationReportsTable(PDO $pdo): void
{
    $pdo->exec("IF OBJECT_ID('vendingm.ubicaciones_reportes', 'U') IS NULL
    BEGIN
        CREATE TABLE vendingm.ubicaciones_reportes (
            id_reporte INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
            categoria NVARCHAR(30) NOT NULL,
            asunto NVARCHAR(180) NOT NULL,
            mensaje NVARCHAR(MAX) NOT NULL,
            prioridad NVARCHAR(20) NOT NULL CONSTRAINT DF_ubicaciones_reportes_prioridad DEFAULT 'normal',
            id_ubicacion INT NULL,
            estatus NVARCHAR(20) NOT NULL CONSTRAINT DF_ubicaciones_reportes_estatus DEFAULT 'abierto',
            creado_por INT NULL,
            fecha_creacion DATETIME2(0) NOT NULL CONSTRAINT DF_ubicaciones_reportes_creacion DEFAULT SYSDATETIME(),
            fecha_actualizacion DATETIME2(0) NULL
        );
        CREATE INDEX IX_ubicaciones_reportes_fecha ON vendingm.ubicaciones_reportes(fecha_creacion DESC, estatus);
    END");
}

try {
    $pdo = Connection::get();
    $tecnico = TecnicoAndroid::autenticar($pdo);
    if (!$tecnico) AndroidApi::responder(['ok' => false, 'error' => 'Sesión técnica inválida o expirada'], 401);
    ensureAndroidLocationReportsTable($pdo);
    $idUsuario = (int) $tecnico['id_usuario'];
    $accion = (string) ($body['accion'] ?? 'listar');

    if ($accion === 'listar') {
        $stmt = $pdo->query("SELECT TOP 50 r.id_reporte, r.categoria, r.asunto, r.mensaje, r.prioridad, r.estatus,
            r.fecha_creacion, COALESCE(NULLIF(LTRIM(RTRIM(CONCAT(u.nombre, ' ', u.apellido))), ''), 'Usuario') AS creado_por_nombre,
            i.nombre_sitio FROM vendingm.ubicaciones_reportes r
            LEFT JOIN vendingm.usuarios u ON u.id_usuario = r.creado_por
            LEFT JOIN vendingm.ubicaciones_instalacion i ON i.id_ubicacion = r.id_ubicacion
            ORDER BY r.fecha_creacion DESC");
        AndroidApi::responder(['ok' => true, 'data' => $stmt->fetchAll(PDO::FETCH_ASSOC)]);
    }

    if ($accion === 'crear') {
        $categoria = trim((string) ($body['categoria'] ?? ''));
        $asunto = trim((string) ($body['asunto'] ?? ''));
        $mensaje = trim((string) ($body['mensaje'] ?? ''));
        $prioridad = trim((string) ($body['prioridad'] ?? 'normal'));
        $idUbicacion = filter_var($body['id_ubicacion'] ?? null, FILTER_VALIDATE_INT) ?: null;
        if (!in_array($categoria, ['internet_red', 'mantenimiento', 'acceso', 'vending', 'otro'], true)) AndroidApi::responder(['ok' => false, 'error' => 'Selecciona un tipo de reporte válido'], 422);
        if (!in_array($prioridad, ['baja', 'normal', 'alta', 'urgente'], true)) $prioridad = 'normal';
        if ($asunto === '' || mb_strlen($asunto) > 180) AndroidApi::responder(['ok' => false, 'error' => 'Escribe un asunto de hasta 180 caracteres'], 422);
        if ($mensaje === '' || mb_strlen($mensaje) > 4000) AndroidApi::responder(['ok' => false, 'error' => 'Escribe el detalle del problema'], 422);
        $stmt = $pdo->prepare("INSERT INTO vendingm.ubicaciones_reportes (categoria, asunto, mensaje, prioridad, id_ubicacion, creado_por)
            VALUES (:categoria, :asunto, :mensaje, :prioridad, :id_ubicacion, :creado_por)");
        $stmt->execute(['categoria' => $categoria, 'asunto' => $asunto, 'mensaje' => $mensaje, 'prioridad' => $prioridad, 'id_ubicacion' => $idUbicacion, 'creado_por' => $idUsuario]);
        AndroidApi::responder(['ok' => true, 'data' => ['id_reporte' => (int) $pdo->lastInsertId()]]);
    }
    AndroidApi::responder(['ok' => false, 'error' => 'Operación no permitida'], 405);
} catch (Throwable $e) {
    AndroidApi::responder(['ok' => false, 'error' => Security::publicError($e, 'android_ubicacion_reportes')], 500);
}
