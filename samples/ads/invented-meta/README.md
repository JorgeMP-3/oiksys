# Invented Meta

Run `python3 graph.py` in a disposable container. Only the Python standard library is needed. It listens on `127.0.0.1:8090`, ignores credentials and resets on restart. Never give it real credentials. It accepts optional Graph version prefixes.

```sh
base=http://127.0.0.1:8090
curl "$base/300/ads"
curl -d 'time_range={"since":"2026-11-25","until":"2026-12-29"}' "$base/act_100/insights"
curl "$base/800"
curl "$base/800/insights"
```

The first report is 800. Each POST snapshots the current mode under a new ID. Account 100 uses UTC and EUR. Campaign 200 contains ad set 300, ads 401–403 and creative 500. Only these original ads have history. The 35 days end on the requested `until`, inclusive. Spend is the ad number (1–3) in euros plus the day index (0–34) in cents. Leads equal the ad number.

| Before a new 35-day report | Rows | EUR | Leads |
| --- | ---: | ---: | ---: |
| Default or `curl -d mode=complete "$base/fixture"` | 105 | 227.85 | 210 |
| `curl -d mode=gap "$base/fixture"` omits day 12 | 102 | 221.49 | 204 |
| `curl -d mode=corrected "$base/fixture"` restores it and changes ad 402 on day 5 to EUR 9.99 and 7 leads | 105 | 235.79 | 215 |

POST form data to `/401` with `status=PAUSED` or to `/act_100/ads` with `name`, `adset_id`, `creative={"creative_id":"500"}` and `status`. Send `interrupt=status` or `interrupt=create` to `/fixture` first to cut the next matching response in half **after** applying the write. GET `/fixture` lists writes, including duplicates. The fixture accepts any caller and does not model Meta's permissions, review, billing or pagination.
