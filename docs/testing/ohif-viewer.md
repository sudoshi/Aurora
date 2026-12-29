# Imaging viewer browser test

`docker/ohif/tests/run.sh` checks in a real browser that Aurora's study page shows images
through OHIF. It is opt-in: no other test or CI job runs it. All data is synthetic.

## Running it

Use Docker, a standard frontend build and the `e2e` packages. The runner builds its own PHP-FPM image from `docker/beta/php.Dockerfile` unless given an existing compatible image.

```bash
(cd frontend && npm ci && npm run build)
(cd e2e && npm ci)
docker build -t aurora-ohif-dist:local docker/ohif   # once, several minutes
docker/ohif/tests/run.sh
```

Allow time for uncached image builds. The runner exits with `PASS` when all checks succeed.

| Variable | Use |
|---|---|
| `SPA_DIST` | Override the built application directory, normally `frontend/dist` |
| `OHIF_DIST` | Test a folder of built OHIF files instead of the image |
| `PHP_IMAGE`, `PG_IMAGE`, `PLAYWRIGHT_IMAGE` | Use other images |
| `ARTIFACTS` | Save screenshots to this folder |

## What it runs

The built frontend, OHIF with `docker/ohif/app-config.js` and `ohif-bridge.js`, the real
nginx templates, Laravel, PostgreSQL and Orthanc, on one internal Docker network. No port
is published and nothing can reach the internet. The browser shares nginx's network, so it
opens `http://localhost`, which browsers treat as secure, like HTTPS. The PHP image includes its own application and dependencies. No host backend, storage, environment file or database is mounted. The fixture removes its own containers and network afterwards.

Each test generates an independent login for the disposable archive. Orthanc holds two generated CT studies. Each slice has four quadrants of known grey, in a
different order per slice. Only one study is registered in Aurora.

## What a pass proves

| Area | Evidence |
|---|---|
| Rendering | The four greys on screen match the generated slice, and change to the next slice on scrolling |
| Series list | OHIF's studies panel lists the series |
| Access | Requests are `GET` for the registered study only. The other study is refused with 403, and no session gives 401 |
| Session cookie | HttpOnly, SameSite=Strict, limited to `/orthanc/` |
| Content policy | The viewer works with the policy below, and is blocked by the beta policy alone |
| Measurements | A length drawn in OHIF is saved in Aurora with the value OHIF shows |
| Viewer off | The study page says the viewer is not connected, loads no iframe, requests no images and still shows metadata |
| Orthanc stopped | The proxy returns a gateway error and no image is drawn |

## Content policy

The beta policy in `docker/beta/nginx.conf` blocks the viewer, because it forbids framing,
inline scripts and WebAssembly. Keep it for Aurora's own pages. Serve `/ohif/` with
`X-Frame-Options: SAMEORIGIN` and the `/ohif/` policy in `docker/ohif/tests/csp-front.conf`.
That policy allows inline scripts, WebAssembly and `blob:` workers, but no other host.

OHIF requests Google Fonts. This policy blocks the request, and OHIF then uses a system
font. The test resolves the loopback WebSocket setting from the beta entrypoint before applying the policy.

## What it does not prove

- Real scanner data: compressed or 16-bit images, large series, colour, multi-frame,
  segmentations or 3D views.
- Measurement types other than length, or whether a length is clinically accurate.
- Browsers other than Chromium, or a real graphics card. Rendering here is in software.
- HTTPS, Apache in front of nginx, or a real PACS account.
- Complete outage diagnostics. The application has a timed retry state, and a rendered image still depends on an available archive.
