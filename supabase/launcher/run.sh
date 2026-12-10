#!/bin/sh
# Starts the local Supabase with the CLI, and stops it when this container is stopped.

# The CLI reaches the database and API at 127.0.0.1; here that is this container,
# so forward Supabase's local ports (54321-54329) to the Mac, where Docker publishes them.
for port in 54321 54322 54323 54324 54325 54326 54327 54328 54329; do
  socat TCP-LISTEN:$port,bind=127.0.0.1,fork,reuseaddr TCP:host.docker.internal:$port &
done

stop() { echo "Stopping local Supabase..."; supabase stop; exit 0; }
trap stop TERM INT
supabase start || exit 1
echo "Local Supabase is running."
sleep infinity & wait $!
