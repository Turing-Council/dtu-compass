FROM node:26-slim AS build
RUN npm install --global pnpm@12.23.0
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY . .
# Canonical origin for og:image and other absolute URLs; pages are prerendered, so it is baked in here.
ARG SITE_URL=http://localhost:3000
ENV SITE_URL=$SITE_URL
RUN pnpm build

FROM node:26-slim
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
WORKDIR /app
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
USER node
EXPOSE 3000
CMD ["node", "server.js"]
