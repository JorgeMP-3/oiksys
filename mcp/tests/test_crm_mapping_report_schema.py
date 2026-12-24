"""The MCP facade round-trips report rules; interpretation stays in Plane."""
from pathlib import Path
import runpy

import pytest
from pydantic import ValidationError

Rules = runpy.run_path(str(Path(__file__).resolve().parents[1] /
    'plane_mcp/tools/_crm_mapping_schema.py'))['CrmMappingRules']
RULE = {'campo': 'origen_crudo.fuente_id', 'operador': 'igual',
    'valor': '000000000000000000000001', 'destino': 'rrss'}


def test_report_mapping_round_trips_without_inserting_legacy_defaults():
    payload = {'informe': {'canales': [RULE], 'vehiculos': [
        {'campo': 'campana_cruda', 'operador': 'contiene_token', 'valor': 'VO', 'destino': 'vo'}]}}
    assert Rules.model_validate(payload).model_dump(mode='json', exclude_unset=True) == payload
    legacy = {'venta': {'estados': ['Ganada']}}
    assert Rules.model_validate(legacy).model_dump(mode='json', exclude_unset=True) == legacy


@pytest.mark.parametrize('report', [None, {'canales': [RULE] * 101},
    {'canales': [{**RULE, 'campo': 'campana_cruda'}]},
    {'canales': [{**RULE, 'operador': 'regex'}]},
    {'canales': [{**RULE, 'destino': 'vn'}]},
    {'canales': [{**RULE, 'valor': 4}]}, {'private': 'not-allowed'}])
def test_facade_rejects_unknown_destinations_fields_and_executable_patterns(report):
    with pytest.raises(ValidationError):
        Rules.model_validate({'informe': report})


def test_models_and_source_name_round_trip_without_creating_absent_rules():
    payload = {'venta': {'estados': ['Ganada']}, 'fuente': {'nombre': 'Norte Castellón'},
        'informe': {'modelos': [{'campo': 'modelo', 'operador': 'igual', 'valor': 'M3', 'destino': 'Modelo 3'}]}}
    model = Rules.model_validate(payload)
    assert model.model_dump(mode='json', exclude_unset=True) == payload
    model.venta.estados = ['Ganada', 'Vendida']
    edited = model.model_dump(mode='json', exclude_unset=True)
    assert edited['fuente'] == payload['fuente'] and edited['informe'] == payload['informe']
    assert 'cita' not in edited


def test_walcu_public_source_is_an_explicit_channel_field_without_automatic_aliases():
    payload = {'informe': {'canales': [{**RULE, 'campo': 'origen_crudo.fuente', 'valor': 'Campaña pagada'}]}}
    assert Rules.model_validate(payload).model_dump(mode='json', exclude_unset=True) == payload


@pytest.mark.parametrize('name', [None, '', '  ', 'x' * 129, 'Norte\nValencia', 4])
def test_mcp_source_names_require_the_same_visible_label_as_the_backend(name):
    with pytest.raises(ValidationError):
        Rules.model_validate({'fuente': {'nombre': name}})
