# Static design preview only (Dokploy preview deployments); not part of the product.
FROM nginx:1-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY index.html app.js bar.js data.json /usr/share/nginx/html/
COPY v /usr/share/nginx/html/v
