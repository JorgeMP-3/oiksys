"""Bounded wire types; native Plane owns validation, privacy and interpretation."""
import json
from datetime import datetime, date
from typing import Annotated, Literal
from pydantic import BaseModel, ConfigDict, Field, model_validator
from plane_mcp.tools._crm_mapping_schema import CrmMappingRules

Text = Annotated[str, Field(strict=True, max_length=1024)]
Short = Annotated[str, Field(strict=True, max_length=128)]
Flag = Annotated[bool, Field(strict=True)]


class Closed(BaseModel):
    model_config = ConfigDict(extra='forbid', hide_input_in_errors=True)


class Source(Closed):
    provider: Literal['walcu', 'fidelity', 'motorflash']
    external_source_id: Annotated[str, Field(pattern=r'^[a-z0-9][a-z0-9-]{0,127}$')]
    timezone_name: Annotated[str, Field(min_length=1, max_length=64)]


class Coverage(Closed):
    complete: Flag
    scope: Literal['visible_page', 'consecutive_pages', 'lead_cohort']
    since: date | None
    until: date | None


class Mapping(Closed):
    version: Annotated[str, Field(pattern=r'^[A-Za-z0-9._-]{1,128}$')]
    rules: CrmMappingRules


class Origin(Closed):
    fuente_id: Short | None = None
    medio_id: Short | None = None
    campana_id: Short | None = None
    fuente: Short | None = None


class Appointment(Closed):
    cita_id: Short | None = None
    fecha_cruda: Short | None = None
    inicio_crudo: Short | None = None
    fin_crudo: Short | None = None
    asistencia_cruda: Flag | None = None


class Raw(Closed):
    crm: Literal['walcu', 'fidelity', 'motorflash']
    estado_crudo: Annotated[str, Field(strict=True, min_length=1, max_length=1024)]
    crm_lead_id: Text | None = None
    crm_cliente_id: Text | None = None
    unidad_cruda: Text | None = None
    identidad_robusta: Flag | None = None
    vista_cruda: Text | None = None
    fecha_lead: Text | None = None
    fecha_estado: Text | None = None
    subestado_crudo: Text | None = None
    fecha_venta: Text | None = None
    fecha_factura: Text | None = None
    origen_crudo: Short | Origin | None = None
    detalle_origen_crudo: Text | None = None
    campana_cruda: Text | None = None
    marca_cruda: Text | None = None
    tipo_vehiculo_crudo: Text | None = None
    modelo: Text | None = None
    ad_id: Text | None = None
    leadgen_id: Text | None = None
    formulario: Text | None = None
    citas_crudas: Annotated[list[Appointment], Field(max_length=200)] | None = None
    fecha_creacion_entidad_cruda: Text | None = None
    fecha_ultimo_lead_cruda: Text | None = None


class MetaReference(Closed):
    leadgen_id: Annotated[str, Field(pattern=r'^\d{1,64}$')]
    ad_id: Annotated[str, Field(pattern=r'^\d{1,64}$')]


class FallbackReference(Closed):
    campaign: Text
    date: date
    form: Text
    ad_id: Annotated[str, Field(pattern=r'^\d{1,64}$')]


class Attribution(Closed):
    meta_leads: Annotated[list[MetaReference], Field(max_length=1000)] = Field(default_factory=list)
    fallback: Annotated[list[FallbackReference], Field(max_length=1000)] = Field(default_factory=list)

    @model_validator(mode='after')
    def bounded(self):
        if len(self.meta_leads) + len(self.fallback) > 1000:
            raise ValueError('CRM attribution reference limit exceeded')
        return self


Rows = Annotated[list[Raw], Field(max_length=1000)]


def body(request_id, source, observed_at, coverage, mapping, rows, attribution_index, capture_complete):
    value = {'request_id': request_id, 'source': source.model_dump(mode='json', exclude_unset=True),
        'observed_at': observed_at.isoformat(), 'coverage': coverage.model_dump(mode='json', exclude_unset=True),
        'mapping': mapping.model_dump(mode='json', exclude_unset=True),
        'rows': [row.model_dump(mode='json', exclude_unset=True) for row in rows],
        'attribution_index': attribution_index.model_dump(mode='json', exclude_unset=True) if attribution_index else {},
        'capture_complete': capture_complete}
    if len(json.dumps(value, sort_keys=True, separators=(',', ':'), ensure_ascii=True).encode()) > 1024 * 1024:
        from mcp.server.mcpserver.exceptions import ToolError
        raise ToolError('CRM import exceeds the 1 MiB payload limit')
    return value
