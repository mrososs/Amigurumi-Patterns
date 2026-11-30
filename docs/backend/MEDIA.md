# Media pipeline (backend)

Implemented in `apps/api/src/services/{media,image-intake,image-clean,avatar}.ts` and `modules/raw.ts`. Verified by `tests/media.test.ts`, `tests/image-clean.test.ts` and `tests/update2.test.ts`.

## Upload flow (administrators)

1. `POST /admin/media/uploads` creates a `pending` asset and returns a signed, 10-minute `uploadUrl`.
2. `PUT /admin/media/uploads/{id}/content` (raw bytes, **no cookie**, signature in the query string).
3. The Worker sniffs the real type from the **magic bytes** (the `Content-Type` header is only a hint and must agree), parses the dimensions, **strips metadata** and stores the cleaned bytes in the private R2 bucket. `bytes` in the database is the cleaned size.
4. `POST /admin/media/{id}/complete` verifies the stored object (size, type, dimensions) and moves it to `ready`.

Limits: 10 MB per image, JPEG/PNG/WebP only, 2 MB for reader avatars. A `pending` asset that is never completed is deleted with its file by the 5-minute cron after one hour.

## Metadata removal (EXIF / GPS / XMP / text chunks)

Lossless: the pixel data is never re-encoded, so there is no quality loss and no CPU cost beyond a header walk.

| Format | Kept                                                                                     | Removed                                                                          |
| ------ | ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| JPEG   | JFIF, quantisation/Huffman tables, frame, scan, Adobe, ICC profile, **orientation only** | all EXIF (GPS, camera, timestamps), XMP, IPTC, comments, thumbnails, maker notes |
| PNG    | critical chunks, palette/transparency, gamma, colour profile                             | `tEXt`, `zTXt`, `iTXt`, `eXIf`, `tIME`, anything not on the allow-list           |
| WebP   | image data, `ICCP`, `ALPH`, animation chunks                                             | `EXIF`, `XMP ` chunks (the `VP8X` flags are cleared accordingly)                 |

A file that cannot be parsed is rejected (`400`), never stored as is. Orientation is preserved as a minimal EXIF segment so phones' portrait photos do not turn sideways. Tests plant a GPS block and a secret string in a JPEG, a PNG and a WebP and assert neither appears in the stored object.

## Delivery and caching

`GET /media/{id}` serves the bytes:

| Asset state                                            | `Cache-Control`             | Who can read                                              |
| ------------------------------------------------------ | --------------------------- | --------------------------------------------------------- |
| used by a **published** pattern or as a category cover | `public, no-cache` + `ETag` | everyone; every use revalidates (`If-None-Match` → `304`) |
| not published (draft, unused, pending)                 | `private, no-store`         | administrators only (cookie); `Vary: Cookie`              |
| reader avatar                                          | `private, no-store`         | the owner only                                            |

`no-cache` (not `max-age`) is deliberate: caches may store the bytes but must ask the Worker before reuse, and the Worker re-checks publication on every revalidation. **Unpublishing therefore takes effect immediately**, with no CDN purge to forget. The cost is a cheap conditional request per image instead of a download; `304` answers carry no body.

Draft media can never be served from a public cache: only assets that are currently published get a public policy, and the same URL for an unpublished asset answers `404` to the public.

## Replacing and deleting images

- Replacing a cover: upload the new asset, point the pattern at it, delete the old asset. A media asset that a pattern still references cannot be deleted (`409`), so an image is never orphaned by accident and a referenced one is never removed.
- Deleting an asset removes the R2 object and the row together. The abandoned-upload sweep and the account-deletion path (avatars) remove their objects too.
- Verified: replacement, in-use protection, orphan cleanup and removal of the avatar object on account deletion (`tests/update2.test.ts`).

## Optimisation and thumbnails without paid services

Today every asset has one variant (the original, metadata stripped). Options evaluated, all without a new paid service:

| Option                                                                    | Cost                                | Verdict                                                                                                                                                                                                |
| ------------------------------------------------------------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Client-side resize before upload** (dashboard produces 480/960 px WebP) | free, runs in the editor's browser  | **Recommended now.** The upload API already accepts several assets per image; the dashboard uploads the variants and the contract's `variants[]` lists them (`width` + `url`). No Worker CPU involved. |
| Cloudflare Images / Image Resizing                                        | paid add-on                         | not activated (no paid services without approval). Easy to add later behind the same `variants[]` shape.                                                                                               |
| Resize inside the Worker (WASM codec)                                     | free, but 10 ms CPU on Workers Free | rejected for Free; possible on Paid with a bundled codec.                                                                                                                                              |
| `cf.image` via `fetch` on a custom zone                                   | needs a zone and the paid feature   | not available on `workers.dev`.                                                                                                                                                                        |

The frontend can already render the response unchanged: `variants` is an array and the mobile app picks the best width.

## Test assets

Synthetic cover images for staging/local are generated by the seed (`apps/api/src/seed/synthetic.ts`) from code, with no third-party artwork, so there is no licence question. Uploading them goes through the same admin flow as real images.
