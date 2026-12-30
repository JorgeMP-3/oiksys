# The photo of a person: `oiksys.photos.v1`

Each person of the team puts their own photo and takes it away. Whoever does not want one has their initials, which the page writes
from the name. Nobody puts or removes the photo of another person.

- **It is for the team.** Never for a guest, and never without a session.
- **When it is taken away it is no longer served**, and it is deleted. The same happens when its person leaves the company or stops
  being of the team. Each request looks at it again.
- **The file is never served as it came:** the browser draws it, and the server decodes that and writes another from its pixels. So the
  place and the date of a photograph do not get here.

| Route | What it does |
|---|---|
| `GET /api/bff/v1/my-photo` | The own one |
| `PUT /api/bff/v1/my-photo` | `{"png": "<base64>"}`: puts it, or another one. 256 × 256 at most, and 300,000 bytes |
| `DELETE /api/bff/v1/my-photo` | Takes it away, also the one they put when they entered in their other way (their account, or Plane). Without a photo it answers the same |
| `GET /api/bff/v1/people/<person>/photo/<id>.png` | The picture. Its address comes with the person: nobody builds it |

The first three answer `{"schema_version": "oiksys.photos.v1", "photo": {"src": "/api/bff/v1/people/<uuid>/photo/<uuid>.png", "width": 256, "height": 256}}`,
or `"photo": null`. The writes carry `Origin` and `X-CSRF-Token`. Another photo has another address, and the one before stops existing.
The same photo sent twice keeps its address.

**The pages find it beside the name,** in [`oiksys.bff-people.v1`](oiksys-bff-people-v1.md). In the server, whatever gives people to the
team asks `photosOf(tx, ids)` (`src/photos.mjs`), which only gives the photo of whoever is of the team now.

| Answer | When |
|---|---|
| 400 `invalid_request`, `picture_invalid` | Parameters or another field; a picture that is not a PNG of that size |
| 401, 403 `forbidden` | No session; a guest, or a write without its origin or its CSRF |
| 404 `not_found` | That photo does not exist now, or its person is not of the team, without saying which |
| 405, 413, 415 | Another method, a body that is too large, a body that is not JSON |
| 503 | It cannot be read or kept |
