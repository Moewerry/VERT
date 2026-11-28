FROM oven/bun AS builder

WORKDIR /app

ARG PUB_ENV=production
ARG PUB_HOSTNAME
ARG PUB_PLAUSIBLE_URL
ARG PUB_DISABLE_ALL_EXTERNAL_REQUESTS=false

ENV PUB_ENV=${PUB_ENV}
ENV PUB_HOSTNAME=${PUB_HOSTNAME}
ENV PUB_PLAUSIBLE_URL=${PUB_PLAUSIBLE_URL}
ENV PUB_DISABLE_ALL_EXTERNAL_REQUESTS=${PUB_DISABLE_ALL_EXTERNAL_REQUESTS}

COPY package.json bun.lock ./

RUN bun install --frozen-lockfile

COPY . ./

RUN bun run build

FROM caddy:2-alpine

EXPOSE 80/tcp

COPY Caddyfile /etc/caddy/Caddyfile
COPY --from=builder /app/build /srv

HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
	CMD wget -q -O /dev/null http://127.0.0.1/ || exit 1
