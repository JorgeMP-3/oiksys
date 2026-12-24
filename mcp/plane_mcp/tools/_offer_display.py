"""Literal Spanish presentation; financial arithmetic belongs to Plane's backend."""
from datetime import date
from decimal import Decimal

MONEY = {'monthly_payment', 'down_payment', 'final_payment', 'financed_amount', 'opening_fee_amount',
         'cash_price', 'financed_price', 'bonus_amount', 'interest_amount', 'total_credit_cost',
         'total_amount_due', 'total_instalment_price', 'rental_total'}
PERCENT = {'tin_pct', 'tae_pct', 'opening_fee_pct'}
KM = {'mileage_km', 'annual_km', 'total_km'}
CREDIT_FIELDS = {'final_payment', 'tin_pct', 'tae_pct', 'financed_amount', 'opening_fee_pct',
                 'opening_fee_amount', 'opening_fee_financed', 'cash_price', 'financed_price',
                 'bonus_amount', 'bonus_by', 'optional_services'}


def number(value, places=0):
    return format(Decimal(str(value)), f',.{places}f').replace(',', '_').replace('.', ',').replace('_', '.')


def display(field, value):
    if value is None:
        return None
    if field in ('excess_km_price', 'cost_per_km'):
        return number(value, 4) + ' €/km'
    if field in MONEY:
        return number(value, 2) + (' €/mes' if field == 'monthly_payment' else ' €')
    if field in PERCENT:
        return number(value, 2) + ' %'
    if field in KM:
        return number(value) + ' km'
    if field in ('registration_date', 'valid_until'):
        return date.fromisoformat(value).strftime('%d/%m/%Y')
    if field == 'term_months':
        return number(value) + ' meses'
    if field in ('power_cv', 'power_kw'):
        return number(value) + (' CV' if field == 'power_cv' else ' kW')
    if field == 'wltp_consumption_l100km':
        return number(value, 2) + ' l/100 km'
    if field == 'wltp_co2_gkm':
        return number(value, 2) + ' g/km'
    if isinstance(value, bool):
        return 'Sí' if value else 'No'
    return number(value) if isinstance(value, int) else value


def present_legal(legal):
    """Project only status metadata; all publishable text stays byte-for-byte native."""
    missing, unmet, checks = legal['missing'], legal.get('unmet', []), legal['checks']
    if missing or legal.get('error') == 'offer_missing':
        status = 'faltan_datos'
    elif unmet:
        status = 'condicion_no_cumplida'
    elif legal['legal'] and checks:
        status = 'descuadre'
    elif legal['legal']:
        status = 'aportado' if legal.get('legal_source') == 'provided' else 'generado'
    else:
        status = 'sin_plantilla'
    return {**legal, 'schema_version': 'offer-legal.v1', 'unmet': unmet, 'legal_status': status}


def present(sheet, legal):
    data, provenance = sheet['data'], sheet['provenance']
    fields = {key: {'value': value, 'display': display(key, value), 'provenance': provenance.get(key)}
              for key, value in data.items() if sheet['offer_type'] != 'renting' or key not in CREDIT_FIELDS}
    doubt = [{'field': key, **value} for key, value in fields.items()
             if (value['provenance'] or {}).get('status') == 'doubt']
    native = present_legal(legal)
    reason = ({'code': 'incomplete', 'fields': native['missing']} if native['missing'] else
              {'code': 'condition_unmet', 'conditions': native['unmet']} if native['unmet'] else
              {'code': native['error'], 'fields': []} if native.get('error') else None)
    return {**sheet, 'fields': fields, 'doubt_fields': doubt,
            'headline': native['headline'], 'headline_reason': reason,
            'legal': native['legal'], 'legal_status': native['legal_status'],
            'legal_source': native.get('legal_source', 'generated'),
            **{key: native[key] for key in ('provided', 'generated', 'probable_origins', 'validity', 'comparison') if key in native},
            'missing': native['missing'], 'unmet': native['unmet'], 'checks': native['checks'],
            'legal_template_id': native['template_id'], 'legal_revision': native['revision'],
            'legal_schema_version': native['schema_version'],
            **({'legal_error': native['error']} if native.get('error') else {}),
            'calculation_display': {key: display(key, value) for key, value in sheet['calculations']['derived'].items()}}
