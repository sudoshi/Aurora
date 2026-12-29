# Aurora backend image for the federation smoke test. Same PHP version, database
# extensions and locked dependencies as docker/Dockerfile.api, without php-fpm setup.
FROM php:8.4-cli-alpine

RUN apk add --no-cache postgresql-dev libzip-dev unzip linux-headers \
    && docker-php-ext-install pdo_pgsql pgsql zip bcmath pcntl sockets

COPY --from=composer:2 /usr/bin/composer /usr/bin/composer

WORKDIR /var/www/html
COPY backend/composer.json backend/composer.lock ./
RUN composer install --no-dev --no-scripts --no-autoloader --prefer-dist --no-interaction

COPY backend/ .
RUN mkdir -p bootstrap/cache storage/logs storage/app \
        storage/framework/cache/data storage/framework/sessions storage/framework/views \
    && composer dump-autoload --no-dev --optimize --no-scripts \
    && install -d -o www-data -g www-data -m 0700 /snapshot \
    && chown -R www-data:www-data storage bootstrap/cache

COPY federation/integration/seed.php /opt/smoke/seed.php
# Checkouts made under a restrictive umask are unreadable to www-data otherwise.
RUN chmod -R a+rX /var/www/html /opt/smoke
USER www-data
