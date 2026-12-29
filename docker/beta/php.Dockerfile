FROM php:8.4-fpm-alpine AS base
RUN apk add --no-cache postgresql-dev libzip-dev libpng-dev libjpeg-turbo-dev \
        freetype-dev icu-dev linux-headers unzip fcgi \
    && docker-php-ext-configure gd --with-freetype --with-jpeg \
    && docker-php-ext-install -j4 gd pdo_pgsql pgsql zip intl bcmath opcache pcntl sockets \
    && printf 'upload_max_filesize=50M\npost_max_size=52M\nmemory_limit=512M\nexpose_php=0\n' > /usr/local/etc/php/conf.d/aurora.ini \
    && printf '[www]\nping.path = /fpm-ping\n' > /usr/local/etc/php-fpm.d/zz-health.conf
WORKDIR /var/www/html

FROM base AS dependencies
COPY --from=composer:2 /usr/bin/composer /usr/local/bin/composer
ENV COMPOSER_ALLOW_SUPERUSER=1
COPY backend/composer.json backend/composer.lock ./
RUN composer install --no-dev --no-autoloader --no-interaction --no-scripts --prefer-dist --no-progress
COPY backend/app app
COPY backend/bootstrap bootstrap
COPY backend/config config
COPY backend/database database
COPY backend/routes routes
COPY backend/resources resources
COPY backend/artisan artisan
COPY backend/public/index.php public/index.php
RUN mkdir -p bootstrap/cache storage/app/public storage/app/private storage/logs \
        storage/framework/cache/data storage/framework/sessions storage/framework/views \
    && composer dump-autoload --no-dev --optimize --no-scripts \
    && php artisan package:discover --no-interaction \
    && chmod -R a+rX /var/www/html \
    && chown -R www-data:www-data bootstrap/cache storage

# Only built by the isolated test project. Release images retain --no-dev.
FROM dependencies AS tests
RUN apk add --no-cache --virtual .coverage-build $PHPIZE_DEPS \
    && pecl install pcov-1.0.12 && docker-php-ext-enable pcov \
    && apk del .coverage-build
COPY backend/phpunit.xml backend/phpstan.neon ./
COPY backend/tests tests
COPY backend/public/docs/openapi.yaml public/docs/openapi.yaml
RUN composer install --no-scripts --prefer-dist --no-interaction --no-progress \
    && php artisan package:discover --no-interaction \
    && chmod -R a+rX /var/www/html \
    && mkdir -p vendor/pestphp/pest-plugin-mutate/.temp vendor/pestphp/pest/.temp \
    && chown -R www-data:www-data storage bootstrap/cache vendor/pestphp/*/.temp
USER www-data

FROM base
COPY --from=dependencies /var/www/html/ /var/www/html/
COPY --chmod=0755 docker/beta/initialize.sh /usr/local/bin/aurora-initialize
USER www-data
CMD ["php-fpm", "-F"]
