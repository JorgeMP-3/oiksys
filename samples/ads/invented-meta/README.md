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

The reader uses authenticated GETs. `--account 100` serves only the bakery and
`--account 700` only the music school. For the latter, mount the six PNG files in the
[`school`](school/) directory beside `graph.py`, read-only. Without this option, the reader
serves both accounts when the directory is present and just the bakery when mounted alone.
An installed school should select 700 so that even a different assignment cannot read the bakery.
The school has six adverts in five campaigns, with the piano as the second picture of the
guitar carousel and a still image for the video. The recital has a scheduled end in January.
All the figures are invented. The December example spends about €500 in the last 30 days.

For account 100, the original three queries still give 401
and its 35 days to 2.0.2. The two additional queries page through all eleven adverts and daily rows.
Past figures are tied to the calendar day. The bakery has running and stopped adverts, including a
video, carousels and one without figures. The reader fetches only the first image. Temporary PNGs
expire after 60 seconds or when the next list starts, and refuse credentials. A continuation
deliberately echoes the invented word in `paging.next`. Never log responses or follow that address.
Rebuild the approved query with `paging.cursors.after`. See the [contract](../../../docs/contracts/oiksys-adverts-v1.md).

### Two local rehearsal orders

On the machine running the plain HTTP fixture, inside its container if applicable, run one command
and press **Leer ahora**. Both commands send a single POST to loopback. The server refuses these
orders from other addresses, even on a private listener. The fixture has no host port.

```sh
python3 graph.py --order correct
python3 graph.py --order fail
```

After at least one complete report, `correct` adds €10 once to 401 seven days back. Later reads
keep that figure. `fail` cuts the second page of the next advert list in half. The following
attempt is normal. The fixture forgets its changes on restart.

When the entire server listens on loopback only, `POST /fixture` also accepts form fields
`correct=28`, `interrupt=ads`, `interrupt=read` (insights), `interrupt=limit` (Graph error 80000),
`mode=missing` (without 401), `mode=empty`, `mode=gap`, `mode=dollars`, `mode=expired` and
`mode=complete`. `GET /fixture` counts authorized reads and picture downloads.
