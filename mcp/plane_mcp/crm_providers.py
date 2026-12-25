"""The CRM providers of the installation and how far the lead identifiers of each one are trusted.

PLANE_MCP_OIKSYS_CRM_PROVIDERS is a JSON object: the identifier the CRM service gives to each provider, and one rule.

    {"crm-one": {"manual_only": true}, "crm-two": {"lead_id_pattern": "[0-9]{8}"}}

`manual_only`: only a manual capture can be trusted. `lead_id_pattern`: in a capture that is not manual, every lead
identifier has to match the whole regular expression. A provider without a rule stops the start: nothing is assumed.
"""
import json
import re

NAME = 'PLANE_MCP_OIKSYS_CRM_PROVIDERS'


def _unique(pairs):
    value = dict(pairs)
    if len(value) != len(pairs):
        raise ValueError(f'{NAME} repeats a key')  # JSON would keep the last rule without saying so
    return value


def parse(raw):
    """The rule of each provider, in the order given: a compiled pattern, or None if only manual captures count."""
    if not raw.strip():
        return {}
    try:
        value = json.loads(raw, object_pairs_hook=_unique)
    except json.JSONDecodeError:
        raise ValueError(f'{NAME} is not valid JSON') from None
    if not isinstance(value, dict):
        raise ValueError(f'{NAME} must be a JSON object')
    rules = {}
    for provider, rule in value.items():
        # Agents read these names in the schema of the tools, so only plain identifiers are accepted.
        if not re.fullmatch(r'[a-z0-9][a-z0-9_-]{0,63}', provider):
            raise ValueError(f'{NAME} has an invalid provider identifier')
        rule = rule if isinstance(rule, dict) and len(rule) == 1 else {}
        if rule.get('manual_only') is True:
            rules[provider] = None
            continue
        pattern = rule.get('lead_id_pattern')
        if not isinstance(pattern, str) or not pattern:
            raise ValueError(f'{NAME}: {provider} needs exactly one rule, "manual_only": true or "lead_id_pattern"')
        try:
            rules[provider] = re.compile(pattern)
        except (re.error, OverflowError, RecursionError):
            raise ValueError(f'{NAME}: the lead_id_pattern of {provider} is not a valid regular expression') from None
    return rules


def trusted(rule, capture, lead_ids):
    """Whether the lead identifiers of a source can be stored. Any capture that is not manual follows the rule."""
    if capture == 'manual':
        return True
    return rule is not None and all(value is None or rule.fullmatch(value) for value in lead_ids)
