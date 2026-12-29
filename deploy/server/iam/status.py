"""Aggregate only. Never print addresses, submitted identifiers or event payloads."""
from datetime import timedelta
import sys

from django.db.models import Sum
from django.utils.timezone import now
from authentik.events.models import Event, EventAction
from authentik.policies.reputation.models import Reputation

sys.path.insert(0, "/app")
from configure import ATTEMPTS, CEILING, COUNTER, EVERYONE, LIMIT_EVENT, TEXT, WINDOW

active = Reputation.objects.filter(identifier=COUNTER)
attempts = active.aggregate(total=Sum("score"))["total"] or 0
blocked = active.filter(score__gt=ATTEMPTS).count()
events = Event.objects.filter(created__gte=now() - timedelta(hours=24))
failed = events.filter(action=EventAction.LOGIN_FAILED).count()
over = events.filter(action=EventAction.CUSTOM_PREFIX + LIMIT_EVENT)
incidents = over.count()
said = TEXT["loginStatus"].format(attempts=attempts, blocked=blocked, failed=failed, incidents=incidents,
                                  seconds=WINDOW)
if CEILING:
    # One line for all: `oiksys status` shows only the last one.
    common = Reputation.objects.filter(identifier=EVERYONE).first()
    score, times = common.score if common else 0, over.filter(context__counter=EVERYONE.strip()).count()
    left = max(1, round((common.expires - now()).total_seconds())) if common else 0
    said += " " + TEXT["ceilingShut" if score >= CEILING else "ceilingOpen"].format(
        common=score, ceiling=CEILING, times=times, left=left)
print(said)
