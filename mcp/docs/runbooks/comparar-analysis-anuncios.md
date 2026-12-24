# Compare the `analysis*` reads through Analysis and through Anuncios

`tools/comparar_anuncios.py` makes the same call for each of the 22 reads that can be served by Anuncios
(`plane_mcp.anuncios.READS`) to two connectors of the same image: A, with `ANUNCIOS_TOOLS` empty (the Analysis route),
and B, with those reads switched on. It follows every page, compares what the agent sees and prints one line per tool.
It decides which reads are switched on, and in what order.

## Who authorizes it

- Whoever administers the installation authorizes the live read and the start of B. Nothing is written, B is undone by
  stopping it and deleting its volume, and the output holds no secrets.
- They also create the synthetic person: it is an account. B reads the same Anuncios credential as A, on the same
  machine and without copying it.
- Never run it with a real person's connection. Tokens are opaque and the tool cannot check whose they are: whoever
  runs it checks on each side that the token belongs to the synthetic account before passing
  `--identidad-sintetica-confirmada`, which is a statement, not a check.

## What it guarantees

- **It does not write.** It only calls names in `READS`, and first checks in `tools/list` on both sides that the tool
  is announced with `readOnlyHint`. The 9 writes that can be routed come out as `excluida (escritura)`, and the 3 that
  write to Meta as `excluida (Meta)`: those can never be switched on (`ANALYSIS_ONLY`).
- **It prints no data.** It only names the fields listed for each tool (`CAMPOS`); any other key (a client, a date, an
  ID) comes out as `<clave>`. Errors give their class (`http 503`, `herramienta`, `red`), never their text.
- **It never says `igual` without having seen everything.** See «Coverage».

## What it needs

1. A synthetic person with `analysis · leer`, `anuncios · leer`, `crm · leer` and `plane · leer` for the one client
   compared, and nothing with `editar`.
2. Two connectors of the same image. B has `ANUNCIOS_TOOLS` with the 22 reads, `ANUNCIOS_SERVICE_URL`,
   `ANUNCIOS_SERVICE_TOKEN_FILE` and **its own state volume**, never the one in use. Anuncios only accepts the `mcp`
   credential from the connector's address, so B runs on the same machine. Stop it when finished. The read of links
   also needs `ANUNCIOS_SERVICIO_ESCRITURA` on in Anuncios.
3. An access token of the synthetic person for each side, obtained by connecting normally, in a `0600` file outside the
   repository. Delete them when finished.

The 22 reads, for B:

```sh
python -c 'from plane_mcp.anuncios import READS; print(",".join(sorted(READS)))'
```

## Run it

Inside the connector's image, with the repository mounted and network access to both sides:

```sh
python tools/comparar_anuncios.py \
  --analysis http://<A>/mcp --analysis-token-file <file A> \
  --anuncios http://<B>/mcp --anuncios-token-file <file B> \
  --identidad-sintetica-confirmada --workspace <slug> --proyecto <project UUID> \
  --anuncio <ad UUID> --linea <business line, e.g. marca:vn> \
  --desde YYYY-MM-DD --hasta YYYY-MM-DD [--limite 25]
```

- Without `--anuncio`, `get_analysis_ad` and `get_analysis_ad_image` come out as `omitida`; without `--linea`, so does
  `get_analysis_creative_patterns`.
- The default window is the 30 days that end yesterday (UTC). The wall tools use `last_30_days`.
- Run it just after a synchronization: data that arrives between the two calls looks like a difference.
- Exit code: 0 if everything compared is `igual`; 1 with any `difiere`, `sin datos`, `parcial` or `error`; 2 if the
  arguments are wrong.

## How to read it

```text
list_analysis_proposals: igual [excepciones: mode, schema_version]
get_analysis_totals: difiere groups[].totals.ad.spend, connector:solo-analysis
list_analysis_ads: parcial (anuncios: salida recortada, baja --limite)
get_analysis_wall: error anuncios: herramienta
get_analysis_ad: omitida (falta --anuncio)
create_analysis_comment: excluida (escritura)
resumen: igual 1, difiere 1, error 1, excluida 12, omitida 1, parcial 1, sin ruta 0
```

| Result | Meaning |
|---|---|
| `igual` | Same fields and values on every page. It can be switched on. `[excepciones: …]` names the exceptions that covered a difference |
| `sin datos` | Both sides are empty or cannot calculate it. It proves nothing |
| `difiere <fields>` | A different value (`path`), a field only one side gives (`path:solo-analysis`, `path:solo-anuncios`), other elements in a list (`path[]:elementos`) or another type (`path:tipo`). Not switched on until explained |
| `parcial (<reason>)` | It could not be compared whole. If it also saw differences, they follow |
| `error <side>: <class>` | That side did not answer |

### Coverage

- The 7 paginated reads (`PAGINADAS`) are followed with `next_cursor` to the last page on each side and all rows are
  compared together, because the pages may be cut in different places.
- Those that accept `detail` are asked with `detail=true`, which does not shorten texts.
- It is `parcial` with more than 40 pages, a repeated cursor, a cursor left unfollowed inside the answer, or a page the
  connector shortened (`truncated_fields`): repeat it with a smaller `--limite`.

### Rules for each field

- **Rounding:** only amounts (`IMPORTES`) are compared to the cent, as a number or as text. Everything else is exact
  and keeps its type: `"1.56"` is not `"1.560"`, and `9000` is not `"9000"`.
- **Times:** compared as instants (`…T06:00:00Z` equals `…T07:00:00+01:00`).
- **Lists:** matched by their identity (`id`, `ad_id`, `account_id`, `date`, `key`, `hour`…), whatever the order.
  Without a unique one, they are compared as a whole, counting repetitions.
- **Images:** type and sha256 of the bytes, which are not kept.

### Exceptions

They live in `EXCEPCIONES`, by tool and path, each with its reason. They are only design differences that do not change
what the agent can know. A field Anuncios does not give yet is a `difiere`, not an exception.

| Path | Tools | Kind | Reason |
|---|---|---|---|
| `schema` | all but patterns and image | ignored | Each side names its own schema |
| `schema_version` | proposals, comments | ignored | The same, where it has that name |
| `mode` | those with the Anuncios envelope | only Anuncios | Anuncios adds `mode='ads'`; if both give it, it is compared |
| `size_note` | all but the image | ignored | The connector's own note about page size |
| `ad.thumbnail`, `ad.creative.images[].list`, `ad.creative.images[].detail` | `get_analysis_ad` | ignored | Analysis points at its storage and Anuncios gives `url=None`. The image itself is compared in `get_analysis_ad_image` |
| `cohorts[].groups[].examples.items[].ad_name` | `get_analysis_creative_patterns` | only Anuncios | Anuncios adds the ad's name |

Every `analysis*` read and `get_winning_ads` has a route, so nothing comes out as `sin ruta`. The three tools that
write to Meta stay on Analysis until Anuncios has its own single path to write there.
