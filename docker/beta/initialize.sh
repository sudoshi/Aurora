#!/bin/sh
set -eu
cd /var/www/html
if [ "$APP_ENV" != beta ] || [ "$DB_HOST" != db ] || [ "$DB_DATABASE" != aurora_beta ] || [ "$AURORA_SYNTHETIC_BETA" != true ]; then
    echo "The beta initializer requires an isolated synthetic beta database." >&2
    exit 1
fi
php artisan migrate --no-interaction
# Avoid rerunning the scenario seeders on a populated database.
state=$(php -r '
    $pdo = new PDO("pgsql:host=db;dbname=aurora_beta", getenv("DB_USERNAME"), getenv("DB_PASSWORD"));
    echo $pdo->query("SELECT CASE WHEN NOT EXISTS (SELECT FROM app.users) THEN 0
        WHEN EXISTS (SELECT FROM app.users WHERE email = \$\$reviewer@aurora.example\$\$) THEN 1
        ELSE 2 END")->fetchColumn();
')
case "$state" in
    0) php artisan db:seed --no-interaction
       php artisan db:seed --class=BetaTestSeeder --no-interaction ;;
    1) echo "Synthetic users already initialized. Preserving saved work." ;;
    *) echo "Incomplete fixture. Review the initializer log before retrying." >&2; exit 1 ;;
esac
