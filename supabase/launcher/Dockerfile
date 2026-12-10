FROM debian:bookworm-slim
# The Supabase CLI: keep the same version as the supabase package in package-lock.json.
ARG CLI_VERSION=2.122.0
ARG TARGETARCH
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl socat \
 && curl -fsSL "https://github.com/supabase/cli/releases/download/v${CLI_VERSION}/supabase_linux_${TARGETARCH}.tar.gz" | tar -xz -C /usr/local/bin supabase \
 && apt-get purge -y curl && rm -rf /var/lib/apt/lists/*
COPY --from=docker:28-cli /usr/local/bin/docker /usr/local/bin/docker
COPY run.sh /run.sh
ENTRYPOINT ["/bin/sh", "/run.sh"]
