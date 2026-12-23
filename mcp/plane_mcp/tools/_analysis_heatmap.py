"""Bounded heatmap summaries; never truncate cells or merge metric identities."""
from decimal import Decimal, ROUND_HALF_UP


def summarize_heatmap(value, metric, detail):
    def total(cells, dimension, index):
        observed = [c for c in cells if c["rows"]]
        def summed(field):
            if not observed or any(c[field] is None for c in observed):
                return None
            return sum((Decimal(c[field]) for c in observed), Decimal(0))
        def money(number):
            return str(number.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)) if number is not None else None
        spend, impressions, clicks = (summed(field) for field in ("spend", "impressions", "clicks"))
        if metric in ("ctr", "cpm"):
            numerator = clicks if metric == "ctr" else spend
            amount = money(numerator * (100 if metric == "ctr" else 1000) / impressions) if impressions and numerator is not None else None
        elif metric == "spend":
            amount = money(spend)
        else:
            amount = impressions if metric == "impressions" else clicks
            amount = int(amount) if amount is not None else None
        return {dimension: index, "spend": money(spend), "value": amount, "observed_cells": len(observed)}

    groups = []
    for group in value["groups"]:
        cells = group["cells"]
        hours = [total([c for c in cells if c["hour"] == h], "hour", h) for h in range(24)]
        days = [total([c for c in cells if c["weekday"] == d], "weekday", d) for d in range(7)]
        def top(rows, dimension, limit):
            return sorted((r for r in rows if r["spend"] is not None),
                          key=lambda r: (-Decimal(r["spend"]), r[dimension]))[:limit]
        groups.append({**{key: val for key, val in group.items() if key != "cells"},
            "totals_by_day": days, "totals_by_hour": hours,
            "top_hours_by_spend": top(hours, "hour", 5), "top_days_by_spend": top(days, "weekday", 2),
            **({"cells": cells} if detail else {})})
    return {**{key: value[key] for key in ("schema", "filters", "count", "retention_days", "windows")},
        **{key: value[key] for key in ("project_id", "project_ids") if key in value},
        "metric": metric, "notice": "Last 14 days in each account's local calendar. Hourly leads and CPL are unavailable. "
            "Retained provider hours only; daily totals are never distributed. Coverage counts observations, not completeness. "
            "Rankings use spend; weekdays use Monday=0. DST-ambiguous labels are counted once.",
        "groups": groups}
