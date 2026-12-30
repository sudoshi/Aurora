# Optional imaging viewer (OHIF)

The viewer is **disconnected by default**: `/orthanc/` returns 404 and
`POST /api/imaging/viewer-session` returns 404. Enabling it is a separate,
deliberate deployment step.

The synthetic beta has its own version, limited to a fixed list of public scans.
See [example scans](hosted-beta.md#example-scans).

## How access works

1. The signed-in app calls `POST /api/imaging/viewer-session` with its bearer
   token and receives the `aurora_imaging` cookie: encrypted, HttpOnly,
   SameSite=Strict, limited to `/orthanc/`, valid for 15 minutes.
2. nginx asks Laravel to authorize every image request. It is allowed only if
   the user is active, the app token still exists (logout ends access), and the
   study is registered in Aurora. The PACS may be shared with other
   applications, so being signed in is not sufficient on its own.
3. nginx rebuilds the upstream request from the validated UID and path. Only
   `GET`/`HEAD` for study lookup, metadata, frames, renderings and bulk data are
   proxied. Orthanc's REST API, uploads and archive browsing are not reachable.

Each user/study pair is written to the audit log once per 15 minutes
(`feature = imaging-viewer`). If that write fails, the images are not served.

## Enabling

1. Create an Orthanc account for Aurora that is restricted to read-only
   DICOMweb. nginx already blocks writes; this is the second barrier.
2. In the root `.env`, set:
   - `ORTHANC_PROXY_UPSTREAM`: origin only, no trailing slash,
     e.g. `http://host.docker.internal:8042`
   - `ORTHANC_PROXY_AUTH`: full header value, `Basic <base64 of user:password>`
3. Deploy the updated `docker/ohif/app-config.js` with the OHIF static files.
4. Add the overlay:
   `docker compose -f docker-compose.yml -f docker-compose.imaging.yml up -d`

To disconnect, run `up -d` again without the overlay.

## Verifying

`docker/nginx/test-imaging-proxy.sh` runs the real templates against Laravel and
a throwaway Orthanc with synthetic studies. It publishes no ports and reads no
`.env`. Set `NGINX_TEMPLATE=dev.conf.template` to test the dev template.
