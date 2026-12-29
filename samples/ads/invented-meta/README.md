# Invented Meta

Run `python3 graph.py` in a disposable container. Only the Python standard library is needed.
The original loopback trial listens on `127.0.0.1:8090`, ignores credentials and resets on restart.
Never give it real credentials. It accepts optional Graph version prefixes.

## Original reports and changes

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

POST form data to `/401` with `status=PAUSED` or to `/act_100/ads` with `name`, `adset_id`, `creative={"creative_id":"500"}` and `status`. Send `interrupt=status` or `interrupt=create` to `/fixture` first to cut the next matching response in half **after** applying the write. GET `/fixture` lists writes, including duplicates. This original mode accepts any caller and does not model permissions, review, billing or pagination.

## Nightly reader

`python3 graph.py --reader` reads a single line from standard input containing the SHA-256 digest
(hex) of a throwaway invented word. The [test helper](../../../test-support/invented-meta.mjs)
generates a word in memory and sends only the digest through a pipe. It never writes the word.
The first line on standard output is the listening port. Use `--port 0` for a free port.

For a private fixture behind the [installed reader](../../../docs/install.md#panel-de-anuncios-with-invented-figures),
set `--host` to its private address, `--port` to the chosen port and `--origin` to the exact accepted
origin, such as `https://graph.example.test:8090`. Use `--certificate` and `--private-key` with that
name's test TLS files on the fixture server, or terminate TLS at a private proxy.
Only loopback offers the test controls. Do not expose this service publicly.

The reader accepts GET only. Account 100 must be reached with the invented word as a bearer header.
`/act_100/ads` returns the first advert, 401, and its creative. Its PNG address expires after 60 seconds
or when replaced and refuses credentials. `/act_100/insights` serves the same rows as above in pages.
A continuation deliberately echoes the word in `paging.next`. Never log the responses or follow that address.
Rebuild the approved query with `paging.cursors.after`. For 401 alone the complete 35 days give €40.95
and 35 leads. The last 30 give €35.85 and 30 leads. On loopback, `POST /fixture` also accepts
`interrupt=read` to cut the second page, `mode=dollars` for a non-euro account and `mode=expired`
for a rejected key (error 190).
`GET /fixture` counts authorized reads and picture downloads.
