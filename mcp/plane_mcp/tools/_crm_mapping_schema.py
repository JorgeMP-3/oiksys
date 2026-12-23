"""Wire shapes for the native CRM interpretation editor; no result mapping here."""
from typing import Annotated, Literal
import unicodedata

from pydantic import AfterValidator, BaseModel, ConfigDict, Field


Revision = Annotated[int, Field(strict=True, ge=0)]
Confirmation = Annotated[str, Field(strict=True, min_length=1, max_length=16000)]
# Native reason codes are a catalog, never a free-text note containing lead data.
Reason = Literal['mapping_review', 'data_review']
Status = Annotated[str, Field(strict=True, max_length=256)]
Statuses = Annotated[list[Status], Field(max_length=100)]


def _label(value):
    if not unicodedata.normalize('NFKC', value).strip() or any(unicodedata.category(char) == 'Cc' for char in value):
        raise ValueError('invalid label')
    return value


Label = Annotated[str, Field(strict=True, min_length=1, max_length=128), AfterValidator(_label)]


class SaleRule(BaseModel):
    model_config = ConfigDict(extra='forbid')
    fecha: Literal['fecha_venta'] | None = None
    estados: Statuses = Field(default_factory=list)
    estados_negativos: Statuses = Field(default_factory=list)
    provisional: Annotated[bool, Field(strict=True)] = False


class AppointmentRule(BaseModel):
    model_config = ConfigDict(extra='forbid')
    modo: Literal['sin_medir'] | None = None
    campo: Literal['citas_crudas'] | None = None
    tipo: Literal['registrada'] | None = None
    provisional: Annotated[bool, Field(strict=True)] = False


class ReportChannelRule(BaseModel):
    model_config = ConfigDict(extra='forbid')
    campo: Literal['origen_crudo', 'origen_crudo.fuente', 'origen_crudo.fuente_id', 'origen_crudo.medio_id', 'origen_crudo.campana_id']
    operador: Literal['igual', 'contiene_token']
    valor: Annotated[str, Field(strict=True, min_length=1, max_length=128)]
    destino: Literal['web', 'llamadas', 'coches_com', 'coches_net', 'rrss']


class ReportVehicleRule(BaseModel):
    model_config = ConfigDict(extra='forbid')
    campo: Literal['tipo_vehiculo_crudo', 'detalle_origen_crudo', 'campana_cruda']
    operador: Literal['igual', 'contiene_token']
    valor: Annotated[str, Field(strict=True, min_length=1, max_length=128)]
    destino: Literal['vn', 'vo']


class ReportModelRule(BaseModel):
    model_config = ConfigDict(extra='forbid')
    campo: Literal['modelo']
    operador: Literal['igual', 'contiene_token']
    valor: Annotated[str, Field(strict=True, min_length=1, max_length=128)]
    destino: Label


class SourceRule(BaseModel):
    model_config = ConfigDict(extra='forbid')
    nombre: Label = Field(default=None)


class ReportRules(BaseModel):
    model_config = ConfigDict(extra='forbid')
    canales: Annotated[list[ReportChannelRule], Field(max_length=100)] = Field(default_factory=list)
    vehiculos: Annotated[list[ReportVehicleRule], Field(max_length=100)] = Field(default_factory=list)
    modelos: Annotated[list[ReportModelRule], Field(max_length=100)] = Field(default_factory=list)


class CrmMappingRules(BaseModel):
    model_config = ConfigDict(extra='forbid')
    venta: SaleRule = Field(default_factory=SaleRule)
    cita: AppointmentRule = Field(default_factory=AppointmentRule)
    informe: ReportRules = Field(default_factory=ReportRules)
    fuente: SourceRule = Field(default_factory=SourceRule)
