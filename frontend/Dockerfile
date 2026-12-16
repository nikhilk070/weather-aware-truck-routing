# syntax=docker/dockerfile:1
# --- Weather-Aware Truck Routing: React SPA (built, served by nginx) ---

# 1) Build the static bundle. VITE_API_BASE is inlined at build time.
FROM node:24-alpine AS build
WORKDIR /app
ARG VITE_API_BASE=http://localhost:8000
ENV VITE_API_BASE=$VITE_API_BASE
# Optional Google map imagery; empty means OpenStreetMap.
ARG VITE_GOOGLE_MAPS_API_KEY=
ENV VITE_GOOGLE_MAPS_API_KEY=$VITE_GOOGLE_MAPS_API_KEY
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

# 2) Serve with nginx (tiny, fast, SPA-aware).
FROM nginx:1.27-alpine AS serve
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
