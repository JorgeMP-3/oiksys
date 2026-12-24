"""Expose native review facts; classification and eligibility stay with Plane."""


def review_attention(group, effective=None):
    attention = group.get("attention")
    if attention is None:
        return None
    algorithm = group.get("verdict") or {}
    verdict = effective or algorithm
    classification = verdict.get("class")
    if verdict.get("trend") == "worsening" and classification in {"good", "warn"}:
        classification = "worsening"
    label = "Jev: " + str(classification) if effective and effective.get("source") == "jev" else "No Jev reading"
    parts = [label]
    currency = group.get("currency") or ""
    cpl = (group.get("current") or {}).get("cpl")
    if cpl is not None:
        parts.append(f"CPL {cpl} {currency}".rstrip())
    return {**attention, "verdict": verdict, "reason": "; ".join(parts),
            **({"effective_verdict": effective} if effective else {})}


def review_ad_url(workspace_slug, project_id, ad_id, selection=None):
    if not workspace_slug or not project_id or not ad_id:
        return None
    if isinstance(project_id, str) and project_id.startswith('cl_'):
        return None  # A client ID is not a Plane project URL.
    from urllib.parse import quote, urlencode
    from plane_mcp.config import get_settings
    base = get_settings().plane_public_url.rstrip("/")
    slug, project, ad = (quote(str(value), safe="") for value in (workspace_slug, project_id, ad_id))
    period = {key: selection[key] for key in ("period", "from", "to") if (selection or {}).get(key) is not None}
    query = "?" + urlencode(period) if period else ""
    return f"{base}/{slug}/projects/{project}/analysis/{ad}{query}"


def public_readings(value):
    """Retired optional metadata is nullable; never expose its stored signal to a reader."""
    if isinstance(value, list):
        return [public_readings(item) for item in value]
    if not isinstance(value, dict):
        return value
    result = {key: None if key in {"algorithm_signal", "fallback_reason"} else public_readings(item)
              for key, item in value.items()}
    if result.get("source") == "algorithm":
        result.update(source="none", **{"class": "unknown"})
        for key in ("cause", "trend", "confidence", "probabilities", "read_at"):
            if key in result:
                result[key] = None
        if "rule_version" in result:
            result["rule_version"] = "analysis-jev.v1"
    # A backend predating the Jev projection must not expose its old class or history.
    for key in ("verdict", "context"):
        legacy = result.get(key)
        if isinstance(legacy, dict) and "class" in legacy and legacy.get("source") != "jev":
            projection = result.get("effective_verdict")
            result[key] = projection if projection else {
                name: "unknown" if name == "class" else "analysis-jev.v1" if name == "rule_version"
                else "none" if name == "source" else None for name in legacy}
    if isinstance(result.get("attention"), dict) and "change" in result["attention"]:
        result["attention"]["change"] = None
    return result
