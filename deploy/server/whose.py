"""Of which installation are the settings that live outside it: those of the nightly copy, the notice and the Friday mail.

No copy of the company carries them, so that a restored one does not do everything a second time. That also means that
the next company on the same server finds there what the one before turned on. Each installation makes the identifier of
its first owner for itself, and that one does travel in the copies.
"""
from contextlib import suppress
import json


def identifiers(state):
    """Of the owners that there are now."""
    with suppress(OSError, ValueError):
        return [one.lower() for one in json.loads((state / "secrets/owners").read_text())]
    return []


def ours(place, state):
    """Whether this installation wrote these settings. None if nobody can tell: they do not say it, or the owners cannot
    be read. One owner in common is enough, so that a second one changes nothing."""
    then, today = place.get("owners"), identifiers(state)
    return bool(set(then) & set(today)) if then and today else None


def chosen(place, state, untold):
    """The settings, if they are on and of this installation. `untold`: what counts when nobody can tell."""
    if not place or not place["on"]:
        return None
    mine = ours(place, state)
    return place if mine or mine is None and untold else None


def signed(place, state):
    """The settings with the owners of now. Written at each start, so that a change of all of them, one after another, is
    still the same company."""
    return {**place, "owners": identifiers(state) or place.get("owners", [])}
