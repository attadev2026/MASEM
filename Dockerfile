FROM node:24-alpine AS build

WORKDIR /app
COPY package.json package-lock.json ./
COPY masem-frontend/package.json ./masem-frontend/package.json
COPY masem-backend/package.json ./masem-backend/package.json
RUN npm ci

COPY masem-frontend ./masem-frontend
COPY masem-backend ./masem-backend
RUN npm run build
RUN npm prune --omit=dev

FROM node:24-alpine AS runtime

WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/package-lock.json ./package-lock.json
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/masem-backend/package.json ./masem-backend/package.json
COPY --from=build /app/masem-backend/src ./masem-backend/src
COPY --from=build /app/masem-backend/database ./masem-backend/database
COPY --from=build /app/masem-frontend/package.json ./masem-frontend/package.json
COPY --from=build /app/masem-frontend/dist ./masem-frontend/dist

EXPOSE 8080
CMD ["npm", "start"]
