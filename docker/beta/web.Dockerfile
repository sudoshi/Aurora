FROM node:22-alpine AS frontend
WORKDIR /app
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-fund --no-audit
COPY frontend/ ./
ARG VITE_REVERB_APP_KEY
ARG VITE_REVERB_HOST
ARG VITE_REVERB_PORT
ARG VITE_REVERB_SCHEME
ARG VITE_AI_CONNECTED
ENV VITE_SYNTHETIC_BETA=true
RUN npm run build

FROM nginx:1.27-alpine
COPY docker/beta/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=frontend /app/dist/ /usr/share/nginx/html/build/
COPY --chmod=0755 docker/beta/hosted-ingress.sh /docker-entrypoint.d/35-aurora-ingress.sh
COPY backend/public/favicon.* /usr/share/nginx/html/
RUN printf 'User-agent: *\nDisallow: /\n' > /usr/share/nginx/html/robots.txt
COPY backend/public/fonts/ /usr/share/nginx/html/fonts/
COPY backend/public/image/ /usr/share/nginx/html/image/
RUN chmod -R a+rX /usr/share/nginx/html
