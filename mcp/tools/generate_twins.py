#!/usr/bin/env python3
"""Generate or check the list of service doors from the pinned commit of the previous repository."""
import argparse
import json
from pathlib import Path
import re
import subprocess

SHA = '90dfb13b81051657d5c526c1b05985d1d1c6a2e3'
DESTINATION = Path(__file__).resolve().parents[1] / 'plane_mcp/catalogo/twins.json'
_ID = re.compile(r'[a-z][a-z0-9_-]*\.[a-z][a-z0-9_-]*')
_PARAM = re.compile(r'\{([a-z][a-z0-9_]*)\}')

def extract(catalog, owner):
    """Only explicit doors of team reads that match in both snapshots."""
    result, seen = {}, set()
    for path, methods in catalog.get('paths', {}).items():
        op = methods.get('get', {})
        meta = op.get('x-oiksys-capacidad', {})
        ident, version = meta.get('id'), meta.get('version')
        original = owner.get('paths', {}).get(path, {}).get('get', {})
        source = original.get('x-oiksys-capacidad', {})
        if (meta.get('dueno') != 'anuncios' or not isinstance(ident, str) or not _ID.fullmatch(ident)
                or not isinstance(version, str) or not re.fullmatch(r'[1-9][0-9]*', version)
                or meta.get('tipo') != 'lectura' or meta.get('visibilidad') != 'equipo'
                or any(meta.get(k) != source.get(k) for k in ('id', 'version', 'dueno', 'contrato', 'permisos', 'por_cliente'))):
            continue
        for door in source.get('puertas', []):
            route = door.get('ruta') if isinstance(door, dict) else None
            if (not isinstance(door, dict) or door.get('acceso') != 'servicio' or door.get('actuante') is not True or not isinstance(route, str)
                    or not route.startswith('/api/anuncios/servicio/v1' + '/') or '..' in route or '//' in route
                    or '?' in route or '#' in route or not re.fullmatch(r'/[A-Za-z0-9_{}\-/]+', route)
                    or sorted(_PARAM.findall(route)) != sorted(_PARAM.findall(path))
                    or '{' in _PARAM.sub('', route) or '}' in _PARAM.sub('', route)):
                continue
            service = owner.get('paths', {}).get(route, {}).get('get', {}).get('x-oiksys-capacidad', {})
            if (service.get('tipo') != 'lectura' or service.get('contrato') != meta.get('contrato')
                    or service.get('permisos') != meta.get('permisos')):
                continue
            key = ident + '@' + version
            if key in seen:
                result[key] = None
            else:
                seen.add(key)
                result[key] = {'ruta': path, 'servicio': route, 'meta': {k: meta[k] for k in ('dueno', 'contrato', 'permisos', 'por_cliente')}}
    return {key: value for key, value in result.items() if value}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--repo', type=Path, default=Path.home() / 'OIKSYS')
    parser.add_argument('--check', action='store_true')
    args = parser.parse_args()
    def show(path):
        return json.loads(subprocess.check_output(['git', '-C', str(args.repo), 'show', SHA + ':' + path]))
    catalog = show('servidor/catalogo/capacidades.openapi.json')
    owner = show('servidor/catalogo/fuentes/anuncios/anuncios.v1.json')
    output = json.dumps({'oiksys_sha': SHA, 'twins': extract(catalog, owner)},
                        indent=2, ensure_ascii=False, sort_keys=True) + '\n'
    if args.check:
        if DESTINATION.read_text() != output:
            raise SystemExit('Generated catalog differs from the pinned OpenAPI documents')
        print('Generated catalog matches oiksys@' + SHA)
    else:
        DESTINATION.write_text(output)


if __name__ == '__main__':
    main()
