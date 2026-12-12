# Pulse Assist Hub routes

Native sidebar Assist talks only to these Hub routes. WordPress God Mode widget routes are a separate stack.

## Auth

Session Bearer or cookie. Unsigned live requests return 401. Local `neopulse.local` may auto-sign the default user.

OpenRouter keys stay on the Hub. The browser does not send `X-OpenRouter-Api-Key` on Assist calls.

## Routes

| Method | Path | Submode | Response |
| --- | --- | --- | --- |
| POST | `/api/pulse-assist/ack` | Ask / Plan / Build | JSON ack text |
| POST | `/api/pulse-assist/stream` | Ask / Plan | NDJSON, CORS applied |
| POST | `/api/pulse-assist` | Build | JSON card |

Full tool list: [`action-tools.md`](action-tools.md).
