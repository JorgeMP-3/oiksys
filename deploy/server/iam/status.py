"""Aggregate only. Never print addresses, submitted identifiers or event payloads."""
from datetime import timedelta
import sys

from django.db.models import Sum
from django.utils.timezone import now
from authentik.events.models import Event, EventAction
from authentik.policies.reputation.models import Reputation

sys.path.insert(0, "/app")
from configure import ATTEMPTS, TEXT, WINDOW

active = Reputation.objects.filter(identifier="")
attempts = active.aggregate(total=Sum("score"))["total"] or 0
blocked = active.filter(score__gt=ATTEMPTS).count()
failed = Event.objects.filter(action=EventAction.LOGIN_FAILED, created__gte=now() - timedelta(hours=24)).count()
print(TEXT["loginStatus"].format(attempts=attempts, blocked=blocked, failed=failed, seconds=WINDOW))
