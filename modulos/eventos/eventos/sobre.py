"""El sobre de `oiksys.eventos.v1` (§2) y el catálogo de tipos de v1 (§11).

Sin dependencias fuera de la biblioteca estándar: los dueños (Anuncios, CRM) pueden copiar este fichero junto a
`salida.py`. Todo lo que no cumple el contrato se rechaza con `SobreInvalido`, sin decir qué valor traía.
"""

from __future__ import annotations

import json
import re
import secrets
from dataclasses import dataclass
from datetime import date, datetime
from uuid import UUID

SCHEMA = "oiksys.eventos.v1"
ID = re.compile(r"ev_[0-9a-hjkmnp-tv-z]{26}")
CLIENTE = re.compile(r"cl_[0-9a-hjkmnp-tv-z]{26}")
TIPO = re.compile(r"[a-z]+(?:_[a-z]+)*\.[a-z]+(?:_[a-z]+)*\.[a-z]+(?:_[a-z]+)*")
SHA256 = re.compile(r"[0-9a-f]{64}")
EMISORES = ("plane", "anuncios", "crm", "oiksys")
ORIGENES = ("salida", "webhook_nativo")
ACTORES = ("persona", "servicio", "automatizacion", "desconocido")
VIAS = ("web", "mcp", "servicio", "herramienta")
MAX_SOBRE = 16 * 1024
MAX_DATOS = 4 * 1024
CAMPOS = ("schema_version", "id", "tipo", "version_tipo", "emisor", "origen", "entidad", "secuencia", "actor",
          "ocurrido_en", "correlacion", "datos")
_CROCKFORD = "0123456789abcdefghjkmnpqrstvwxyz"


class SobreInvalido(ValueError):
    pass


def nuevo_id() -> str:
    """`ev_` y 26 caracteres de Crockford en minúsculas a partir de 128 bits aleatorios (como `cl_`)."""
    n = int.from_bytes(secrets.token_bytes(16), "big")
    return "ev_" + "".join(_CROCKFORD[(n >> (5 * i)) & 31] for i in reversed(range(26)))


def _uuid(v) -> bool:
    try:
        return isinstance(v, str) and str(UUID(v)) == v
    except ValueError:
        return False


def _int(v) -> bool:
    return type(v) is int


def _bool(v) -> bool:
    return type(v) is bool


def _sha(v) -> bool:
    return isinstance(v, str) and SHA256.fullmatch(v) is not None


def _fecha(v) -> bool:
    try:
        return isinstance(v, str) and len(v) == 10 and date.fromisoformat(v).isoformat() == v
    except ValueError:
        return False


def _instante(v) -> bool:
    """ISO 8601 en UTC con milisegundos: 2026-11-05T10:12:03.412Z."""
    if not isinstance(v, str) or not re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z", v):
        return False
    try:
        datetime.fromisoformat(v.replace("Z", "+00:00"))
        return True
    except ValueError:
        return False


def _uno(*valores):
    return lambda v: isinstance(v, str) and v in valores


def _o_nulo(f):
    return lambda v: v is None or f(v)


def _lista(f, maximo=200):
    return lambda v: isinstance(v, list) and len(v) <= maximo and all(f(x) for x in v) and len(set(v)) == len(v)


GRUPOS_PLANE = ("backlog", "unstarted", "started", "completed", "cancelled", "triage")


@dataclass(frozen=True)
class Tipo:
    nombre: str
    version: int
    emisor: str
    origen: str
    app: str | None  # app de oiksys.permisos.v1 que gobierna leerlo; None: solo servicios con ese cliente
    entidad: str
    datos: dict  # campo -> (obligatorio, validador)

    @property
    def clave(self) -> str:
        return f"{self.nombre}@{self.version}"


def _tipo(nombre, version, origen_, app, entidad, **datos):
    return Tipo(nombre, version, nombre.split(".", 1)[0], origen_, app, entidad, datos)


# §11. A new type or a new version is added here, with its pull request and its entry in the contract.
CATALOGO: dict[tuple[str, int], Tipo] = {(t.nombre, t.version): t for t in [
    _tipo("plane.pieza.revision_decidida", 1, "salida", "plane", "pieza",
          decision=(True, _uno("aprobada", "cambios_pedidos")), version_video=(True, _int),
          artefacto_sha256=(True, _sha)),
    _tipo("plane.pieza.estado_cambiado", 1, "webhook_nativo", "plane", "pieza",
          estado_id=(True, _uuid), grupo=(True, _uno(*GRUPOS_PLANE)),
          grupo_anterior=(True, _o_nulo(_uno(*GRUPOS_PLANE)))),
    _tipo("plane.pieza.asignada", 1, "webhook_nativo", "plane", "pieza",
          asignados_nuevos=(True, _lista(_uuid)), asignados_retirados=(True, _lista(_uuid)),
          sin_vincular=(True, lambda v: _int(v) and v >= 0)),
    _tipo("anuncios.anuncio.detectado", 1, "salida", "anuncios", "anuncio",
          creado_en_meta=(True, _o_nulo(_instante)), generacion_inventario=(True, _int),
          con_encargo=(True, _bool)),
    _tipo("anuncios.cliente.hueco_crm_detectado", 1, "salida", "anuncios", "cliente",
          desde=(True, _fecha), hasta=(True, _fecha)),
    _tipo("anuncios.metricas.publicadas", 1, "salida", "anuncios", "cuenta_publicitaria",
          familias=(True, lambda v: v == ["account", "ad", "campaign"]), generacion=(True, _int),
          desde=(True, _fecha), hasta=(True, _fecha)),
    _tipo("crm.comparison.recorded", 1, "salida", "crm", "comparison",
          comparator=(True, _uno("crm_daily", "crm_runs")), family=(True, _uno("D12", "P4")),
          local_day=(True, _fecha), outcome=(True, _uno("equal", "differs", "no_comparable", "error")),
          count_equal=(True, lambda v: _int(v) and v >= 0),
          count_differs=(True, lambda v: _int(v) and v >= 0),
          count_no_comparable=(True, lambda v: _int(v) and v >= 0),
          count_error=(True, lambda v: _int(v) and v >= 0),
          run_id=(True, _uuid), code_sha=(True, lambda v: isinstance(v, str) and re.fullmatch(r"[0-9a-f]{40}", v) is not None)),
    _tipo("crm.resultados.actualizados", 1, "salida", "crm", "fuente_crm",
          cambio=(True, _uuid), lote=(True, _o_nulo(_uuid)), origen=(True, _uno("manual", "crmnav")),
          desde=(True, _fecha), hasta=(True, _fecha)),
    _tipo("oiksys.cliente.cambiado", 1, "salida", None, "cliente",
          accion=(True, _uno("client_created", "client_renamed", "client_archived", "client_restored",
                             "plane_linked", "plane_unlinked")),
          estado=(True, _uno("active", "archived")), link_version=(True, _o_nulo(_int)),
          proyecto_plane=(True, _o_nulo(_uuid))),
    _tipo("oiksys.cliente.cambiado", 2, "salida", None, "cliente",
          acciones=(True, lambda v: isinstance(v, list) and bool(v) and all(x in
              ("client_created", "client_renamed", "client_archived", "client_restored", "plane_linked", "plane_unlinked") for x in v)),
          estado=(True, _uno("active", "archived")), link_version=(True, _o_nulo(_int)),
          proyecto_plane=(True, _o_nulo(_uuid))),
]}


def tipo_de(nombre: str, version: int) -> Tipo | None:
    return CATALOGO.get((nombre, version))


def _entidad_id(v, emisor) -> bool:
    if not isinstance(v, str) or len(v) > 200:
        return False
    if CLIENTE.fullmatch(v):
        return True
    prefijo, _, nativo = v.partition(":")
    return prefijo == emisor and re.fullmatch(r"[A-Za-z0-9_.:-]{1,180}", nativo) is not None


def validar(sobre) -> Tipo:
    """Comprueba el sobre entero y sus `datos` contra el catálogo. Devuelve el tipo."""
    if not isinstance(sobre, dict):
        raise SobreInvalido("sobre")
    faltan = [c for c in CAMPOS if c not in sobre]
    if faltan:
        raise SobreInvalido("faltan campos")
    if sobre["schema_version"] != SCHEMA:
        raise SobreInvalido("schema_version")
    if not isinstance(sobre["id"], str) or not ID.fullmatch(sobre["id"]):
        raise SobreInvalido("id")
    nombre, version, emisor = sobre["tipo"], sobre["version_tipo"], sobre["emisor"]
    if not isinstance(nombre, str) or not TIPO.fullmatch(nombre) or emisor not in EMISORES:
        raise SobreInvalido("tipo o emisor")
    if nombre.split(".", 1)[0] != emisor:
        raise SobreInvalido("el prefijo del tipo no es el emisor")
    if not _int(version) or version < 1:
        raise SobreInvalido("version_tipo")
    tipo = tipo_de(nombre, version)
    if tipo is None:
        raise SobreInvalido("tipo fuera del catálogo")
    if sobre["origen"] != tipo.origen:
        raise SobreInvalido("origen")
    entidad = sobre["entidad"]
    if not isinstance(entidad, dict) or set(entidad) - {"tipo", "id", "cliente"} or len(entidad) != 3:
        raise SobreInvalido("entidad")
    if entidad["tipo"] != tipo.entidad or not _entidad_id(entidad["id"], emisor):
        raise SobreInvalido("entidad")
    cliente = entidad["cliente"]
    if cliente is not None and (not isinstance(cliente, str) or not CLIENTE.fullmatch(cliente)):
        raise SobreInvalido("entidad.cliente")
    if tipo.entidad == "cliente" and entidad["id"] != cliente:
        raise SobreInvalido("entidad.cliente")
    if sobre["secuencia"] is not None and (not _int(sobre["secuencia"]) or sobre["secuencia"] < 0):
        raise SobreInvalido("secuencia")
    actor = sobre["actor"]
    if not isinstance(actor, dict) or set(actor) != {"tipo", "id", "via"} or actor["tipo"] not in ACTORES:
        raise SobreInvalido("actor")
    if actor["via"] not in VIAS:
        raise SobreInvalido("actor.via")
    if actor["tipo"] == "persona" and not _uuid(actor["id"]):
        raise SobreInvalido("actor.id")
    if actor["tipo"] == "desconocido" and actor["id"] is not None:
        raise SobreInvalido("actor.id")
    if actor["tipo"] in ("servicio", "automatizacion") and (
            not isinstance(actor["id"], str) or not re.fullmatch(r"[a-z0-9][a-z0-9_.-]{0,63}", actor["id"])):
        raise SobreInvalido("actor.id")
    if not _instante(sobre["ocurrido_en"]):
        raise SobreInvalido("ocurrido_en")
    correlacion = sobre["correlacion"]
    if correlacion is not None and (not isinstance(correlacion, str)
                                    or not re.fullmatch(r"[A-Za-z0-9_.:-]{1,128}", correlacion)):
        raise SobreInvalido("correlacion")
    _validar_datos(sobre["datos"], tipo)
    if len(cuerpo(sobre)) > MAX_SOBRE:
        raise SobreInvalido("sobre de más de 16 KiB")
    return tipo


def _validar_datos(datos, tipo: Tipo) -> None:
    if not isinstance(datos, dict) or len(json.dumps(datos, ensure_ascii=False).encode()) > MAX_DATOS:
        raise SobreInvalido("datos")
    # A closed object: within v1 an emitter may add fields only if the catalogue knows them.
    if set(datos) - set(tipo.datos):
        raise SobreInvalido("datos con campos fuera del catálogo")
    for campo, (obligatorio, valido) in tipo.datos.items():
        if campo not in datos:
            if obligatorio:
                raise SobreInvalido("datos incompletos")
            continue
        if not valido(datos[campo]):
            raise SobreInvalido(f"datos.{campo}")


def cuerpo(sobre: dict) -> bytes:
    """Los bytes que se guardan, se firman y se envían: JSON UTF-8 compacto, en el orden del sobre."""
    return json.dumps(sobre, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
