# Reverb operation and verification

Aurora uses Laravel Reverb. Laravel stores messages and broadcasts updates. Echo uses the Pusher protocol. Browser clients authenticate channel subscriptions through Laravel. The transport carries live changes and presence. Persisted messages remain available when a socket is down.

## Private beta

The standalone [beta stack](beta.md) owns the Reverb service. Its web proxy forwards websocket upgrades to the internal server. The browser connects to the same origin it used to open Aurora. The queue, Redis and Reverb remain internal.

1. Run `scripts/beta.sh status` and `scripts/beta.sh metrics`. Check that Reverb, worker and scheduler are healthy.
2. Use two different assigned accounts in separate browser profiles. Join General, confirm both accounts appear present and send a message. The second user should see it without navigating. Reply in a thread and confirm the first account receives the notification.
3. Verify older replies can load, and that reopening the thread does not duplicate them. With a disconnected socket, confirm polling recovers new messages. Presence and typing require a live socket.
4. Run `scripts/beta.sh test` for the two-account test. Run `scripts/beta.sh baseline` separately for the five-client sample. Store no authorization headers, session cookies, names or message text in reports.

## Hosted verification

On 2026-12-29 two separate Chromium contexts signed in through the [hosted HTTPS origin](hosted-beta.md), joined General and received private and presence acknowledgements and a typing signal via WSS. Both clients signed out. Durable message, thread and notification tests ran separately in the local rehearsal. The hosted test posts no fixture messages.

## Connected configuration

| Component | Settings and checks |
|---|---|
| Laravel publisher | Set `BROADCAST_CONNECTION=reverb`, a site-specific application ID, public app key and server-only secret. The publishing address and port must be reachable from PHP. |
| Reverb | Use the same application identity and limit allowed origins to the intended browser hosts. Configure the bind address separately from the publishing address. |
| Browser | Build with the public `VITE_REVERB_APP_KEY`, `VITE_REVERB_HOST`, `VITE_REVERB_PORT` and `VITE_REVERB_SCHEME` for that site. Use the HTTPS origin for a hosted pilot. A server secret never belongs in a browser build. |
| Ingress | Check the actual reverse proxy forwards websocket upgrades on the app route and the browser can reach channel authorization. Do not publish the internal management endpoint. |

Rebuild the static bundle after a public setting changes. Restart long-running services after approved server setting changes. Verify real delivery from the target origin before marking W1-T07 complete. Do not run competing Docker and systemd instances on the same port.

## Failure guide

| Symptom | Check |
|---|---|
| No socket connection attempted | Browser build settings and live transport indicator |
| Connection fails before channel subscription | Browser origin, scheme, proxy route and upgrade response |
| Connection succeeds but updates never arrive | Application identity, membership, subscription acknowledgement, backend broadcaster and the other user's channel |
| A reconnect loses a message | Confirm latest-message and active-thread refresh, cursor merge and database persistence |
| Notifications are missing but replies arrive | Check the recipient's subscription and preferences. Email and SMS are disabled in the beta. |

Connection health alone cannot establish delivery. See [monitoring](beta-monitoring.md) for the distinction between service state and a user journey.
