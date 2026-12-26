# Версия Node — та же, что в .npmrc
FROM node:22.24.0-alpine AS build
WORKDIR /repo
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN pnpm install --frozen-lockfile
COPY tsconfig.base.json ./
COPY packages packages
COPY apps apps
RUN pnpm build && pnpm --filter @bc/api deploy --prod --legacy /out

FROM node:22.24.0-alpine
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8787 WEB_ROOT=/app/web
WORKDIR /app
COPY --from=build /out/package.json ./
COPY --from=build /out/node_modules ./node_modules
COPY --from=build /out/migrations ./migrations
COPY --from=build /out/dist ./dist
COPY --from=build /repo/apps/web/dist ./web
USER node
EXPOSE 8787
HEALTHCHECK --interval=10s --timeout=3s --start-period=10s CMD ["node", "-e", "fetch('http://127.0.0.1:' + process.env.PORT + '/api/health').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "--enable-source-maps", "dist/main.js"]
