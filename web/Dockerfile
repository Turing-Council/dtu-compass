FROM node:26-slim AS build
RUN npm install --global pnpm@12.23.0
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
# Canonical origin for og:image, canonical links and the MCP URL on /connect.
ARG SITE_URL=http://localhost:3000
ENV SITE_URL=$SITE_URL
# Sentry release and source-map upload (OPS-03). The token is a build secret, so it never lands in a layer;
# without it the build still passes and just skips the upload.
ARG SENTRY_RELEASE
RUN --mount=type=secret,id=sentry_auth_token \
    SENTRY_AUTH_TOKEN="$(cat /run/secrets/sentry_auth_token 2>/dev/null)" pnpm build

FROM node:26-slim
ARG SENTRY_RELEASE
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0 SENTRY_RELEASE=$SENTRY_RELEASE
WORKDIR /app
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
USER node
EXPOSE 3000
CMD ["node", "server.js"]
