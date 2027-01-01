# Optional server charts for Sawnic

Sawnic works with ordinary Navidrome accounts. This companion adds the all-time Top 50 and artist play totals. Without it, Sawnic hides those sections and keeps the listener’s personal Most played list.

## Scope

- The companion reads existing track counters in Navidrome’s SQLite database. It sums plays from all accounts, including plays reported by other clients. It has no listening history of its own.
- The companion requires a deployment key in the `X-Sawnic-API-Key` header. The reverse proxy supplies this key on the internal request to the companion.
- Every request is checked against Navidrome’s getMusicFolders endpoint. Only tracks in libraries visible to the requesting account are returned. The response contains track IDs and aggregate counts. No account names or listening events are returned.
- All accounts with access to a shared library can see its totals. In small groups, someone may infer another member’s activity from changes in those totals. Enable this feature only where aggregate statistics are appropriate.
- The database schema is internal to Navidrome. This implementation targets 0.66.0. Test before upgrading. An unavailable endpoint or incompatible schema must leave normal playback and personal statistics usable.

## Docker deployment

The image uses Gunicorn on port 8547 and runs as an unprivileged user. Load the supplied Linux x86-64 image archive from the bundle root.

    docker image load -i sawnic-charts-0.6.4-linux-amd64.tar.gz

To build the image from source on the target architecture, run this from the repository or bundle root.

    docker build -f server/Dockerfile -t sawnic-charts:0.6.4 .

Set the following values for the target host.

    export NAVIDROME_DATA_DIR=/host/path/to/navidrome-data
    export NAVIDROME_NETWORK=navidrome_default
    export NAVIDROME_URL=http://navidrome:4533
    export SAWNIC_UID=1000
    export SAWNIC_GID=1000

- `NAVIDROME_DATA_DIR` is the host directory mounted as `/data` in a typical Navidrome container. Mount the directory so SQLite can read `navidrome.db` and its `-wal` and `-shm` files together. Navidrome keeps managing those files.
- `NAVIDROME_NETWORK` is an existing Docker network that can resolve and reach the Navidrome service.
- `NAVIDROME_URL` is the trusted Navidrome origin reachable from the charts container. Include the Navidrome base path if configured.
- Set `SAWNIC_UID` and `SAWNIC_GID` to a non-root identity with read and directory traversal access to the database and its sidecars. The example uses 1000:1000. The image defaults to 10001:10001.

Generate a key on the target host once. Keep the key file outside the source tree. Compose mounts the file with its host permissions. Grant access to the service's group.

    export SAWNIC_CHARTS_API_KEY_FILE=/etc/sawnic/charts-api-key
    sudo install -d -m 0750 -o root -g "$SAWNIC_GID" /etc/sawnic
    openssl rand -hex 32 | sudo sh -c 'umask 077; set -C; cat > "$1"' sh "$SAWNIC_CHARTS_API_KEY_FILE"
    sudo chgrp "$SAWNIC_GID" "$SAWNIC_CHARTS_API_KEY_FILE"
    sudo chmod 0440 "$SAWNIC_CHARTS_API_KEY_FILE"
    docker compose -f server/compose.yaml config --quiet
    docker compose -f server/compose.yaml up -d

The Compose file publishes 8547 on host loopback for a reverse proxy running on the host. A containerized proxy can join the same Docker network and reach `sawnic-charts:8547`.

Route `/rest/getSawnicCharts.view` on the Navidrome HTTPS origin to the companion and preserve the POST form body. For a base path, strip that prefix on the route to the companion. Keep the other routes on Navidrome. Disable caching and request-body logging on the chart route.

For Nginx on the same host, create a private include from the key file. The configuration line replaces any header supplied by a client.

    sudo sh -c 'umask 077; key=$(cat "$1"); printf "proxy_set_header X-Sawnic-API-Key %s;\n" "$key" > /etc/sawnic/charts-nginx.conf' sh "$SAWNIC_CHARTS_API_KEY_FILE"

Inside the existing Navidrome HTTPS server block, add this location.

    location = /rest/getSawnicCharts.view {
        client_max_body_size 256k;
        proxy_cache off;
        include /etc/sawnic/charts-nginx.conf;
        proxy_pass http://127.0.0.1:8547;
    }

Validate the proxy configuration before reloading. A direct POST to the container without a key returns HTTP 401. On the public route the proxy supplies the key, and users sign in to Sawnic with their Navidrome accounts. Verify Top Charts in Sawnic 0.6.4 or newer with an account that can access tracks with play counts.

Before upgrading Navidrome, check the module against a backup migrated to the target version. Stop the companion and remove its proxy route to roll back the integration.

## Local development

Run these commands from `server/` with Python 3.10 or later.

    python3 -B -m unittest discover
    NAVIDROME_DB=/path/to/navidrome.db NAVIDROME_URL=http://127.0.0.1:4533 \
      SAWNIC_CHARTS_API_KEY_FILE=/path/to/charts-api-key python3 -B charts.py

The built-in development server binds to 127.0.0.1. In Docker, the counter snapshot is held in memory for up to ten minutes.

The clients send a normal Subsonic form with a fresh salt and token. With no id parameter the response lists up to 50 tracks. Repeated id parameters request counts for up to 250 tracks per batch, so even large artist profiles include songs outside the Top 50. Only positive counts are returned. The companion forwards only authentication fields to Navidrome, never the requested track IDs.
