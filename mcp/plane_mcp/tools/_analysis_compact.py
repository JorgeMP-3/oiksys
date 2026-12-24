"""Analysis projections: shared provenance, native values, complete page identities."""
import json
from typing import get_args

from mcp.server.mcpserver.exceptions import ToolError

from plane_mcp.tools._analysis_filters import AdField, MetricField
from plane_mcp.tools._m3 import compact
from plane_mcp.tools._analysis_review import review_attention, review_ad_url, public_readings

AD_FIELDS = ("name", "client", "status", "spend", "leads", "cpl", "cpl_change_pct", "verdict", "ai.judgement", "ai.action")
METRICS = ("spend", "leads", "cpl", "ctr")


class Report:
    def __init__(self, value, params=None, workspace_slug=None):
        self.value, self.params = value, params or {}
        self.workspace_slug = workspace_slug
        self.shared = {key: [] for key in ("contexts", "windows", "definitions")}
        self.indices = {key: {} for key in self.shared}
        self.truncated = []
        self.missing_ai_provenance = False

    def ref(self, key, value):
        value = {k: v for k, v in value.items() if v is not None}
        fingerprint = json.dumps(value, sort_keys=True, separators=(",", ":"))
        if fingerprint not in self.indices[key]:
            self.indices[key][fingerprint] = len(self.shared[key])
            self.shared[key].append(value)
        return self.indices[key][fingerprint]

    def text(self, value, path, limit):
        path = "results[]." + path.split("].", 1)[1] if path.startswith("results[") else path
        if isinstance(value, str) and value.lstrip().startswith(("data:", "<svg", "<?xml")):
            value = "[inline asset omitted]"
            if path not in self.truncated:
                self.truncated.append(path)
        if isinstance(value, str) and len(value) > limit:
            if path not in self.truncated:
                self.truncated.append(path)
            return value[:limit] + "…"
        return value

    def context(self, group, row=None, window=None):
        row = row or {}
        definition = {**group.get("definition", {})}
        if group.get("definition_id"):
            definition["id"] = group["definition_id"]
        period = group.get("period") or window or {
            "from": self.params.get("from"), "to": self.params.get("to"),
            "timezone": group.get("timezone_name") or definition.get("timezone_name")}
        period = {k: v for k, v in period.items() if k != "account_id"}
        context = {k: group[k] for k in ("account_id", "account_ids", "currency", "data_origin", "project_id", "concept", "calendars") if k in group}
        if row.get("account_id"):
            context["account_id"] = row["account_id"]
        # A wall group may include accounts on different calendars. Retain the
        # per-account native windows even when the group's main period is headed
        # by the majority timezone; the MCP does not redefine those calendars.
        if group.get("account_ids"):
            calendars = {p["account_id"]: self.ref("windows", {k: v for k, v in p.items() if k != "account_id"})
                         for p in self.value.get("periods", []) if p.get("account_id") in group["account_ids"]}
            if calendars:
                context["account_windows"] = calendars
        if definition:
            context["definition"] = self.ref("definitions", definition)
        if any(v is not None for v in period.values()):
            context["window"] = self.ref("windows", period)
        return self.ref("contexts", context)

    def ad(self, row, fields, number):
        wanted = set(fields if fields is not None else AD_FIELDS)
        result = {"id": row.get("id")}
        for key in wanted - {"id", "client", "status", "spend", "leads", "cpl", "cpl_change_pct", "verdict"}:
            if key.startswith("ai."):
                name = key.split(".", 1)[1]
                result.setdefault("ai", {})[name] = self.text((row.get("ai") or {}).get(name), f"results[{number}].{key}", 64 if name == "action" else 160)
            elif key == "ad_url":
                result[key] = review_ad_url(self.workspace_slug, row.get("project_id") or self.value.get("project_id"), row.get("id"), self.params)
            elif key == "grapheus":
                piece = (row.get("work_item") or {}).get("grapheus")
                result[key] = {k: piece.get(k) for k in ("state", "updated_at", "url")} if piece else None
            elif key == "project_id":
                result[key] = row.get(key) or self.value.get(key)
            elif key == "brand":
                # With Anuncios, the campaign's brand (the portal's) and where it comes from; null is «no brand». Like
                # the other columns, only if the read brings it: without it, no false «no brand» is written.
                if key in row:
                    result[key] = row[key]
                    if row.get("campaign_brand_source"):
                        result["campaign_brand_source"] = row["campaign_brand_source"]
            elif key in row:
                value = row[key]
                result[key] = (self.text(value, f"results[{number}].{key}", 48) if key == "name" else
                               compact(value) if isinstance(value, (dict, list)) else value)
        if "client" in wanted:
            pid = row.get("project_id") or self.value.get("project_id")
            project = next((p for p in self.value.get("projects", []) if p.get("id") == pid), {})
            result["client"] = row.get("project_name") or project.get("name") or self.value.get("project_name")
        reading = row.get("ai") or {}
        if reading and any(key.startswith("ai.") for key in wanted):
            provenance = {key: reading[key] for key in ("window", "period", "timezone", "timezone_name") if reading.get(key) is not None}
            windows = [reading.get(key) for key in ("window", "period")]
            has_timezone = any(reading.get(key) for key in ("timezone", "timezone_name")) or any(
                isinstance(window, dict) and (window.get("timezone") or window.get("timezone_name")) for window in windows)
            if not any(windows) or not has_timezone:
                self.missing_ai_provenance = True
            for key in ("window", "period"):
                if isinstance(provenance.get(key), dict):
                    provenance[key] = self.ref("windows", provenance[key])
            if provenance:
                result.setdefault("ai", {})["context"] = self.ref("contexts", provenance)
        if "status" in wanted:
            result["status"] = row.get("effective_status")
        if "verdict" in wanted:
            verdict = row.get("effective_verdict") or row.get("verdict")
            if row.get("effective_verdict"):
                result["effective_verdict"] = row["effective_verdict"]
            result["verdict"] = verdict.get("class") if isinstance(verdict, dict) else verdict
        groups = row.get("metrics") or []
        metric_fields = wanted & {"spend", "leads", "cpl", "cpl_change_pct", "coverage", "attention"}
        def metric(group):
            current = group.get("current", group)
            projected = {k: current.get(k) for k in metric_fields - {"cpl_change_pct", "coverage", "attention"}}
            if "attention" in metric_fields:
                projected["attention"] = review_attention(group, row.get("effective_verdict"))
            if "cpl_change_pct" in metric_fields:
                projected["cpl_change_pct"] = (group.get("change") or {}).get("cpl_percent")
            projected["context"] = self.context(group, row if "account_id" in wanted else None)
            if "coverage" in metric_fields and group.get("coverage") is not None:
                projected["coverage"] = group["coverage"]
            return projected
        if metric_fields:
            if len(groups) == 1:
                result.update(metric(groups[0]))
            elif groups:
                # Multiple definitions/origins/currencies are never added or
                # represented by a deceptively selected first metric group.
                result.update({k: None for k in metric_fields})
                result["metrics"] = [metric(group) for group in groups]
            else:
                result.update({k: None for k in metric_fields})
        return result

    def finish(self, result):
        result.update({k: v for k, v in self.shared.items() if v})
        if self.truncated:
            result["truncated_fields"] = self.truncated
        if self.missing_ai_provenance:
            result["ai_provenance_note"] = "Plane does not report a window and timezone for every AI reading. Do not treat the run timestamp as the metric window."
        return result

    def metrics(self, value, fields=None, coverage=None):
        value = value or {}
        wanted = set(fields if fields is not None else METRICS)
        result = {k: value.get(k) for k in wanted if k != "coverage"}
        delivery = value.get("delivery_coverage")
        partial_delivery = delivery if isinstance(delivery, dict) and delivery.get("status") != "complete" else None
        partial_query = None
        if isinstance(coverage, str):
            partial_query = coverage if coverage != "complete" else None
        elif isinstance(coverage, dict):
            complete = (coverage.get("requested_days") is not None and
                        coverage.get("requested_days") == coverage.get("queried_days") and
                        not any(coverage.get(k) for k in ("failed_days", "partial_days", "retained_rows")))
            partial_query = None if complete else coverage
        if partial_query is not None and partial_delivery is not None:
            result["coverage"] = {"query": partial_query, "delivery": partial_delivery}
        elif partial_query is not None or partial_delivery is not None:
            result["coverage"] = partial_query if partial_query is not None else partial_delivery
        return result

    def points(self, points, fields):
        result = []
        for point in points:
            row = {"date": point.get("date")}
            if "levels" in point:
                levels = {k: v for k, v in point["levels"].items() if v is not None}
                if set(levels) == {"ad"}:
                    row.update(self.metrics(levels["ad"].get("metrics"), fields, levels["ad"].get("coverage")))
                else:
                    row.update({k: self.metrics(v.get("metrics"), fields, v.get("coverage")) for k, v in levels.items()})
            else:
                row.update(self.metrics(point, fields, point.get("coverage")))
            result.append(row)
        return result

    def group(self, group, fields=None, window=None):
        window = window or self.value.get("period") or {"from": self.value.get("from"), "to": self.value.get("to"),
                            "timezone": group.get("timezone_name") or group.get("definition", {}).get("timezone_name")}
        result = {"context": self.context(group, window=window)}
        if self.params.get("include_context") == "1" and "context" in group:
            effective = group.get("effective_verdict")
            result["analysis_context"] = effective or group["context"]
            if effective:
                result["effective_verdict"] = effective
        for key in ("series", "days"):
            if key in group:
                result[key] = self.points(group[key], fields)
        if "totals" in group:
            result["totals"] = {k: self.metrics(v, fields, (group.get("coverage") or {}).get(k)) if v is not None else None
                                for k, v in group["totals"].items()}
        # Hourly readings keep their physical bucket/timezone boundaries. They
        # never masquerade as daily observations or get added by the MCP.
        if "hours" in group:
            result["hours"] = [{**{k: v for k, v in p.items() if k in {"date", "hour", "hour_label", "hour_start", "utc_offset", "ambiguous", "ambiguity", "local_hour", "start", "end", "utc_start", "utc_end", "timezone", "offset", "fold"}},
                                **self.metrics(p, fields)} for p in group["hours"]]
        for key in ("id", "step_days", "granularity", "hourly_status", "metric_availability", "last_metrics_at", "data_until", "last_successful_sync"):
            if key in group:
                result[key] = group[key]
        if group.get("hourly_status") not in (None, "complete"):
            result["hourly_coverage"] = group.get("hourly_coverage")
        reconciliation = group.get("reconciliation")
        if reconciliation and reconciliation.get("status") != "matched":
            result["reconciliation"] = {"status": reconciliation.get("status")}
        return result


def effective_detail(value):
    """Adapt only native verdict surfaces; reader opinions and accuracy stay separate."""
    def group(item, effective=None):
        effective = item.get("effective_verdict") or effective
        if not effective:
            return item
        key = "context" if "context" in item else "verdict"
        return {**item, key: effective, "effective_verdict": effective}

    def ad(row):
        effective = row.get("effective_verdict")
        if not effective:
            return row
        return {**row, "verdict": effective,
                **({"metrics": [group(item, effective) for item in row["metrics"]]} if "metrics" in row else {})}

    return {**value,
        **({"results": [ad(row) for row in value["results"]]} if "results" in value else {}),
        **({"ad": ad(value["ad"])} if isinstance(value.get("ad"), dict) else {}),
        **({"groups": [group(item) for item in value["groups"]]} if "groups" in value else {})}


def project_report(value, kind, *, fields=None, params=None, detail=False, workspace_slug=None):
    value = public_readings(value)
    if detail or (kind == "ad" and fields is None):
        return compact(effective_detail(value), detail)
    report = Report(value, params, workspace_slug)
    result = {k: value[k] for k in ("schema", "mode", "project_id", "project_ids", "project_name", "count", "group_count", "next_cursor", "has_more", "changed", "mixed_timezones", "by") if k in value}
    if kind == "ad":
        result["ad"] = report.ad(value.get("ad") or {}, fields, 0)
    elif kind == "series":
        result.update({k: value[k] for k in ("ad_id", "from", "to", "period", "connector", "unqueried_accounts") if k in value})
        result["groups"] = [report.group(g, fields) for g in value.get("groups", [])]
    elif kind == "dealer":
        if "orders_status" in value:
            result["orders_status"] = value["orders_status"]
        for key in ("current", "previous"):
            period = value.get(key) or {}
            metrics = period.get("metrics") or {}
            result[key] = {k: period[k] for k in ("month", "orders") if k in period}
            result[key]["groups"] = [report.group(g, fields, {"from": metrics.get("from"), "to": metrics.get("to"),
                "timezone": g.get("timezone_name") or g.get("definition", {}).get("timezone_name")}) for g in metrics.get("groups", [])]
            if "connector" in metrics:
                if "connector" not in result:
                    result["connector"] = metrics["connector"]
                elif result["connector"] != metrics["connector"]:
                    result[key]["connector"] = metrics["connector"]
            if metrics.get("unqueried_accounts"):
                result[key]["unqueried_accounts"] = metrics["unqueried_accounts"]
    else:
        result["results"] = [report.ad(row, fields, i) for i, row in enumerate(value.get("results", []))]
        if report.params.get("include") == "card_series" and "card_series" in value:
            result["card_series"] = [report.group(group) for group in value["card_series"]]
        if value.get("groups"):
            result["groups"] = value["groups"]  # inventory grouping contains only identities/counts
    result = report.finish(result)
    if kind not in {"series", "dealer"} and len(json.dumps(result, ensure_ascii=False, separators=(",", ":")).encode()) >= 15_000:
        result["size_note"] = "This page exceeds the 15,000-byte text target. Select fewer fields or reduce limit. Names, metrics and cursors are not shortened further to fit."
    return result


async def read_report(bridge, path, kind, *, params=None, fields=None, detail=False, workspace_slug=None, fetch=None):
    if detail and fields is not None:
        raise ToolError("fields selects compact columns; do not combine it with detail=true.")
    allowed = get_args(MetricField if kind in {"series", "dealer"} else AdField)
    if fields is not None and not set(fields) <= set(allowed):
        raise ToolError("fields contains columns that are not available in this view.")
    if kind == "wall" and fields is not None and "attention" in fields:
        params = dict(params or {})
        includes = [part for part in str(params.get("include") or "").split(",") if part]
        if "attention_history" not in includes:
            includes.append("attention_history")
        params["include"] = ",".join(includes)
    # `fetch`: the same read served by Anuncios, already in the native Analysis shape.
    value = await fetch(params) if fetch is not None else await bridge.api(path, params, area="analysis")
    return project_report(value, kind,
                          params=params, fields=fields, detail=detail, workspace_slug=workspace_slug)
