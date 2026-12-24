"""The emitter `reception` and its three types (oiksys.reception.v1 §7, oiksys.eventos.v1 §2), for Eventos only.

`sobre.py` is shared byte for byte with the copies in Anuncios and CRM (their `test_copias_del_contrato`), which emit
only their own types and need no Reception ones. Eventos reads every emitter's outbox, so it adds Reception's here,
once, when the package loads (`eventos/__init__.py`). The definitions are the ones in Reception's own copy,
`modulos/reception/reception/sobre.py`; `tests/test_sobre.py::test_reception_types_match_reception_copy` keeps both
equal.
"""

from __future__ import annotations

from . import sobre

EMISOR = "reception"
RECEPTION_CHANNELS = ("mail", "whatsapp")
RECEPTION_REASONS = ("not_design_work", "duplicate", "spam", "other")


def _plane_ref(v) -> bool:
    return isinstance(v, str) and v.startswith("plane:") and sobre._uuid(v[6:])


def _attachments(v) -> bool:
    return sobre._int(v) and v >= 0


TIPOS = (
    sobre._tipo("reception.item.received", 1, "salida", "reception", "reception_item",
                channel=(True, sobre._uno(*RECEPTION_CHANNELS)), attachments=(True, _attachments)),
    sobre._tipo("reception.item.accepted", 1, "salida", "reception", "reception_item",
                work_item=(True, _plane_ref), attachments=(True, _attachments),
                client_as_proposed=(True, sobre._o_nulo(sobre._bool)),
                proposer=(True, sobre._uno("off", "rules", "model"))),
    sobre._tipo("reception.item.discarded", 1, "salida", "reception", "reception_item",
                reason=(True, sobre._uno(*RECEPTION_REASONS))),
)


def instalar() -> None:
    """Idempotent: adds the emitter and the types to `sobre` if they are not there yet."""
    if EMISOR not in sobre.EMISORES:
        sobre.EMISORES = (*sobre.EMISORES, EMISOR)
    for t in TIPOS:
        sobre.CATALOGO.setdefault((t.nombre, t.version), t)
