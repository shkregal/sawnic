# Optional server charts for Sawnic

Sawnic works with ordinary Navidrome accounts. This companion adds the all-time Top 50 and artist play totals. Without it, Sawnic hides those sections and keeps the listener’s personal Most played list.

## Scope

- The companion reads existing track counters in Navidrome’s SQLite database. It sums plays from all accounts, including plays reported by other clients. It has no listening history of its own.
- Every request is checked against Navidrome’s getMusicFolders endpoint. Only tracks in libraries visible to the requesting account are returned. The response contains track IDs and aggregate counts. No account names or listening events are returned.
- All accounts with access to a shared library can see its totals. In small groups, someone may infer another member’s activity from changes in those totals. Enable this feature only where aggregate statistics are appropriate.
- The database schema is internal to Navidrome. This implementation targets 0.66.0. Test before upgrading. An unavailable endpoint or incompatible schema must leave normal playback and personal statistics usable.

## Local setup

Use Python 3.10 or later with SQLite support. Run from this directory. The standard library server binds only to 127.0.0.1 for development.

    python3 -B -m unittest discover
    NAVIDROME_DB=/path/to/navidrome.db NAVIDROME_URL=http://127.0.0.1:4533 python3 -B charts.py

For a persistent installation, serve the WSGI factory charts:from_env() with a production WSGI server on a private interface. Set NAVIDROME_URL to the trusted Navidrome origin, including its base path. Use HTTPS or a trusted local connection. Give the service read-only access to the database and SQLite sidecars. Keep the database directory outside the web root. The counter snapshot is held in memory for up to ten minutes per worker.

Route only POST /rest/getSawnicCharts.view on the same origin as Navidrome to the companion. Preserve the form body and enforce the same authentication gateway, TLS and request limits as for Navidrome. For a base path, strip that prefix on the route to the companion. Do not cache responses or log request bodies. Keep the remaining /rest routes on Navidrome.

Example for an existing Nginx server with Navidrome at the root and the companion listening on the same machine:

    location = /rest/getSawnicCharts.view {
        client_max_body_size 256k;
        proxy_cache off;
        proxy_pass http://127.0.0.1:8547;
    }

The clients send a normal Subsonic form with a fresh salt and token. With no id parameter the response lists up to 50 tracks. Repeated id parameters request counts for up to 250 tracks per batch, so even large artist profiles include songs outside the Top 50. Only positive counts are returned. The companion forwards only authentication fields to Navidrome, never the requested track IDs.
