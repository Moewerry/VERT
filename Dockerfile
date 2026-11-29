ARG BUN_IMAGE=docker.1ms.run/oven/bun:1.4.5
ARG CADDY_IMAGE=docker.1ms.run/library/caddy:2-alpine

FROM ${BUN_IMAGE} AS builder

WORKDIR /app

ARG NPM_REGISTRY=https://mirrors.huaweicloud.com/repository/npm

ENV DO_NOT_TRACK=1

COPY package.json bun.lock ./

# Registry overrides must also cover the Vectorizer WASM tarball in the manifest and lockfile.
RUN sed -i "s|https://mirrors\.huaweicloud\.com/repository/npm/|${NPM_REGISTRY%/}/|g" package.json bun.lock \
    && bun install --frozen-lockfile --ignore-scripts --registry "${NPM_REGISTRY}"

COPY . ./

ARG PUB_ENV=production
ARG PUB_HOSTNAME
ARG PUB_PLAUSIBLE_URL
ARG PUB_DISABLE_ALL_EXTERNAL_REQUESTS=false

ENV PUB_ENV=${PUB_ENV}
ENV PUB_HOSTNAME=${PUB_HOSTNAME}
ENV PUB_PLAUSIBLE_URL=${PUB_PLAUSIBLE_URL}
ENV PUB_DISABLE_ALL_EXTERNAL_REQUESTS=${PUB_DISABLE_ALL_EXTERNAL_REQUESTS}

RUN --network=none bun run build \
    && gzip -k build/_app/immutable/assets/pandoc.*.wasm

FROM ${CADDY_IMAGE}

EXPOSE 80/tcp

COPY Caddyfile /etc/caddy/Caddyfile
COPY --from=builder /app/build /srv

HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
	CMD wget -q -O /dev/null http://127.0.0.1/ || exit 1
