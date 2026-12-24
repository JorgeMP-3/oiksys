"""With Anuncios, the connector's brand is the campaign's (`campaign_brand`), as in the portal.

A fake Anuncios that really filters, like `lecturas._selection`: `brand` by the line's brand and `campaign_brand` by the
campaign's. The portal sends its «Marca» chip as `campaign_brand`, so the rule is that the same filter gives the same
`count` as the portal. Synthetic data: no real clients or names.
"""
import sys

import httpx
import pytest

from plane_mcp import anuncios
from test_a8_anuncios import CLIENT, fake, token, PREFIX, ANALYSIS, anuncios_ad, anuncios_wall
from test_m3_tools import native, BASE, PROJECT
from test_oauth import _call

NO_BRAND = "none"
BRUMELA = {"key": "brumela", "name": "Brumela"}
CENDRA = {"key": "cendra", "name": "Cendra"}


def line(status, brand=None):
    if status != "recognized":
        return {"status": status, "key": None, "brand": None, "activity": None}
    return {"status": "recognized", "key": f"{brand['key']}:vn", "brand": brand, "activity": {"key": "vn", "name": "VN"}}


def ad(n, business_line, campaign_brand):
    return {**anuncios_ad(), "id": f"a{n:07d}-0000-4000-8000-000000000000", "name": f"Sintético {n}",
            "business_line": business_line, "campaign_brand": campaign_brand}


# Four ads: the line recognizes one brand; the campaign, three (and one really without a brand: Brumela and Cendra).
ADS = [ad(1, line("recognized", BRUMELA), {**BRUMELA, "source": "line"}),
       ad(2, line("mixed"), {**BRUMELA, "source": "names"}),
       ad(3, line("unclassified"), {**CENDRA, "source": "account"}),
       ad(4, line("mixed"), None)]


def line_key(row):
    return (row["business_line"].get("brand") or {}).get("key") or NO_BRAND


def campaign_key(row):
    return (row.get("campaign_brand") or {}).get("key") or NO_BRAND


def portal_brand(row):
    """The portal's `marca()`: the campaign's; if it does not come, the line's."""
    found = row.get("campaign_brand")
    if isinstance(found, dict) and found.get("key"):
        return found["key"]
    return (row["business_line"].get("brand") or {}).get("key") or NO_BRAND


def anuncios_selection(params):
    """The Anuncios wall over ADS, with both brand filters and their facets (every filter but its own)."""
    tests = {"brand": line_key, "campaign_brand": campaign_key}
    def keep(row, skip=None):
        return all(fn(row) == params[name] for name, fn in tests.items() if name in params and name != skip)
    def facet(name):
        counts = {}
        for row in ADS:
            if keep(row, name):
                counts[tests[name](row)] = counts.get(tests[name](row), 0) + 1
        return [{"value": k, "name": k, "count": n} for k, n in sorted(counts.items())]
    selected = [row for row in ADS if keep(row)]
    value = anuncios_wall()
    value.update(count=len(selected), results=selected, next_cursor=None,
                 filters={"brand": params.get("brand"), **({"campaign_brand": params["campaign_brand"]}
                                                           if "campaign_brand" in params else {})},
                 facets={"brands": facet("brand"), "campaign_brands": facet("campaign_brand")})
    return value


@pytest.fixture
def wall(fake, monkeypatch):
    previous = anuncios.transport.handler
    def respond(request):
        if request.url.path == f"{PREFIX}/{CLIENT}/ads":
            fake["calls"].append(request)
            return httpx.Response(200, json=anuncios_selection(dict(request.url.params)))
        return previous(request)
    monkeypatch.setattr(anuncios, "transport", httpx.MockTransport(respond))
    fake["switch"]("get_analysis_wall", "get_analysis_wall_readings")
    return fake


@pytest.mark.parametrize("key", ["brumela", "cendra", NO_BRAND])
def test_the_same_brand_filter_gives_the_same_count_as_the_portal(client, token, wall, key):
    portal = sum(portal_brand(row) == key for row in ADS)
    result = _call(client, token, "get_analysis_wall", {**BASE, "filters": {"brand": key}})
    assert result["count"] == portal
    [request] = wall["calls"]
    params = dict(request.url.params)
    assert params.get("campaign_brand") == key and "brand" not in params  # the same as the portal's chip sends


def test_before_the_fix_the_line_brand_gave_another_number():
    # What the connector counted filtering `brand` by the line, against the portal: the disagreement this fixed.
    assert sum(line_key(row) == "brumela" for row in ADS) == 1
    assert sum(portal_brand(row) == "brumela" for row in ADS) == 2


def test_cards_show_the_campaign_brand_and_its_source(client, token, wall):
    result = _call(client, token, "get_analysis_wall", {**BASE, "fields": ["name", "brand"]})
    assert [(r["brand"], r.get("campaign_brand_source")) for r in result["results"]] == [
        ("brumela", "line"), ("brumela", "names"), ("cendra", "account"), (None, None)]
    readings = _call(client, token, "get_analysis_wall_readings", {**BASE, "fields": ["brand"], "filters": {"brand": "brumela"}})
    assert [r["brand"] for r in readings["results"]] == ["brumela", "brumela"]


def test_detail_echoes_the_filter_and_the_facet_of_the_campaign_brand(client, token, wall):
    result = _call(client, token, "get_analysis_wall", {**BASE, "filters": {"brand": "brumela"}, "detail": True})
    assert result["filters"]["brand"] == "brumela" and "campaign_brand" not in result["filters"]
    # The `brands` facet is the campaign's, the one the portal presses: each number is a filter that gives that `count`.
    assert {f["value"]: f["count"] for f in result["facets"]["brands"]} == {"brumela": 2, "cendra": 1, NO_BRAND: 1}
    assert "campaign_brands" not in result["facets"]
    assert [r["brand"] for r in result["results"]] == ["brumela", "brumela"]


def test_without_campaign_brand_the_card_keeps_the_line_brand(client, token, wall, monkeypatch):
    old = [{k: v for k, v in row.items() if k != "campaign_brand"} for row in ADS]  # an older Anuncios
    monkeypatch.setattr(sys.modules[__name__], "ADS", old)
    result = _call(client, token, "get_analysis_wall", {**BASE, "fields": ["brand"]})
    assert [r["brand"] for r in result["results"]] == ["brumela", None, None, None]
    assert all("campaign_brand_source" not in r for r in result["results"])


@pytest.mark.parametrize("tool,path", [("get_analysis_heatmap", "heatmap"), ("get_analysis_wall_series", "wall/series")])
def test_every_wall_selection_sends_the_campaign_brand(client, token, fake, tool, path):
    fake["routes"][f"{PREFIX}/{PROJECT}/{path}"] = {"schema": "oiksys-ads.synthetic", "client_id": PROJECT,
                                                    "periods": [], "groups": [], "filters": {"campaign_brand": "brumela"},
                                                    "count": 0, "retention_days": 14, "windows": []}
    fake["switch"](tool)
    _call(client, token, tool, {**BASE, "filters": {"brand": "brumela"}})
    params = dict(fake["calls"][-1].url.params)
    assert params.get("campaign_brand") == "brumela" and "brand" not in params


def test_workspace_wall_sends_the_campaign_brand(client, token, fake):
    fake["routes"]["/api/anuncios/servicio/v1/wall"] = {**anuncios_wall(), "client_ids": [PROJECT], "clients": []}
    fake["switch"]("get_analysis_workspace_wall")
    _call(client, token, "get_analysis_workspace_wall",
          {"workspace_slug": "synthetic", "project_ids": [PROJECT], "filters": {"brand": "cendra"}})
    params = dict(fake["calls"][-1].url.params)
    assert params.get("campaign_brand") == "cendra" and "brand" not in params


def test_with_analysis_the_brand_filter_does_not_change(client, token, native, fake):
    native["routes"][("GET", ANALYSIS + "wall/")] = {"schema": "analysis.wall.v1", "project_id": PROJECT,
                                                     "count": 0, "results": []}
    fake["switch"]()  # Analysis is the source: without `campaign_brand`, as today
    _call(client, token, "get_analysis_wall", {**BASE, "filters": {"brand": "brumela"}})
    assert fake["calls"] == []
    params = dict(native["calls"][-1].url.params)
    assert params.get("brand") == "brumela" and "campaign_brand" not in params


def provenance_rows(**extra):
    """Brumela from the campaign without `campaign_brand.source`; `extra` adds what Anuncios puts at the first level."""
    return [{**ADS[1], "campaign_brand": dict(BRUMELA), **extra}]


@pytest.mark.parametrize("detail", [False, True])
def test_without_any_source_only_the_brand_comes_out(client, token, wall, monkeypatch, detail):
    # Anuncios already gives `campaign_brand.source`; if it does not arrive (not even at the first level), it is not
    # invented.
    monkeypatch.setattr(sys.modules[__name__], "ADS", provenance_rows())
    args = {**BASE, "detail": True} if detail else {**BASE, "fields": ["name", "brand"]}
    [row] = _call(client, token, "get_analysis_wall", args)["results"]
    assert row["brand"] == "brumela" and "campaign_brand_source" not in row


@pytest.mark.parametrize("detail", [False, True])
def test_the_top_level_source_alone_is_kept(client, token, wall, monkeypatch, detail):
    # The other shape: `campaign_brand_source` at the first level and `campaign_brand` without `source`.
    monkeypatch.setattr(sys.modules[__name__], "ADS", provenance_rows(campaign_brand_source="names"))
    args = {**BASE, "detail": True} if detail else {**BASE, "fields": ["name", "brand"]}
    [row] = _call(client, token, "get_analysis_wall", args)["results"]
    assert (row["brand"], row["campaign_brand_source"]) == ("brumela", "names")


def test_the_nested_source_wins_over_the_top_level_one(client, token, wall, monkeypatch):
    monkeypatch.setattr(sys.modules[__name__], "ADS",
                        [{**ADS[1], "campaign_brand": {**BRUMELA, "source": "account"}, "campaign_brand_source": "names"}])
    [row] = _call(client, token, "get_analysis_wall", {**BASE, "fields": ["brand"]})["results"]
    assert (row["brand"], row["campaign_brand_source"]) == ("brumela", "account")


AD_ID = ADS[1]["id"]


def anuncios_ad_read(row):
    return {"schema": "oiksys-ads.ad.v1", "client_id": PROJECT, "periods": [], "account": {"id": row["account_id"]},
            "ad": row}


@pytest.mark.parametrize("row,expected", [
    (ADS[1], {"brand": "brumela", "campaign_brand_source": "names"}),
    ({**ADS[1], "campaign_brand": dict(CENDRA)}, {"brand": "cendra"}),  # no origin: it is not invented
    (ADS[3], {"brand": None}),  # Anuncios knows it has no brand: a real «Sin marca»
])
def test_the_single_ad_gives_the_campaign_brand_with_anuncios(client, token, fake, row, expected):
    fake["routes"][f"{PREFIX}/{PROJECT}/ads/{AD_ID}"] = anuncios_ad_read(row)
    fake["switch"]("get_analysis_ad")
    result = _call(client, token, "get_analysis_ad", {**BASE, "ad_id": AD_ID, "fields": ["name", "brand"]})
    assert {k: v for k, v in result["ad"].items() if k not in ("id", "name")} == expected
    full = _call(client, token, "get_analysis_ad", {**BASE, "ad_id": AD_ID})["ad"]
    assert {k: full.get(k) for k in expected} == expected


def test_with_analysis_the_single_ad_does_not_announce_a_brand(client, token, native, fake):
    # The Analysis detail brings no brand: the column does not come out, instead of a `null` that would read «Sin
    # marca».
    native["routes"][("GET", ANALYSIS + f"ads/{AD_ID}/")] = {
        "schema": "analysis.ads.v1", "project_id": PROJECT, "mode": "ads", "account": {},
        "ad": {"id": AD_ID, "name": "Sintético 2"}}
    fake["switch"]()
    result = _call(client, token, "get_analysis_ad", {**BASE, "ad_id": AD_ID, "fields": ["name", "brand"]})
    assert result["ad"] == {"id": AD_ID, "name": "Sintético 2"}
    assert fake["calls"] == []
