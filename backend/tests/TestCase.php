<?php

namespace Tests;

use Illuminate\Foundation\Testing\TestCase as BaseTestCase;

abstract class TestCase extends BaseTestCase
{
    protected $exceptTables = [
        'migrations',
        'roles',
        'permissions',
        // User IDs restart on every truncation. Keep role definitions only,
        // otherwise the next fixture inherits the previous user's roles.
        'role_has_permissions',
    ];

    /**
     * Boot the application for tests, with a hard data-safety guard on the database.
     *
     * The php container exports a real OS env var DB_DATABASE=aurora (via docker-compose
     * env_file). Laravel's immutable dotenv will NOT let .env.testing override a real OS
     * env var, and `php artisan test` does not reliably honor phpunit.xml's <env force>.
     * Without this guard the DatabaseTruncation feature suite TRUNCATES the dev `aurora`
     * database. We force EVERY pgsql connection onto a *_test database before any trait
     * (DatabaseTruncation/RefreshDatabase) can touch it. Runs only inside the test suite.
     *
     * This must cover the named `app`/`clinical` connections too — not just the default —
     * because `exists:app.users` / `Rule::unique('app.phenotype_features')` validation rules
     * resolve `app`/`clinical` as CONNECTION names; if those still pointed at the live
     * `aurora` DB, validation would query prod (no test data) and writes could hit prod.
     */
    public function createApplication()
    {
        // The OIDC settings cast can resolve the encrypter during provider boot.
        // Give this process a single transient key before Laravel is bootstrapped.
        if (empty($_SERVER['APP_KEY']) && empty($_ENV['APP_KEY']) && ! getenv('APP_KEY')) {
            $_SERVER['APP_KEY'] = $_ENV['APP_KEY'] = 'base64:'.base64_encode(random_bytes(32));
        }
        $app = parent::createApplication();
        $app['config']->set('services.ai.token', bin2hex(random_bytes(32)));

        foreach ((array) $app['config']->get('database.connections') as $name => $config) {
            if (($config['driver'] ?? null) !== 'pgsql') {
                continue;
            }

            // DATABASE_URL-style DSNs take precedence over individual settings.
            // The isolated fixture supplies separate host, user and database fields.
            if (! empty($config['url'])) {
                $app['config']->set("database.connections.{$name}.url", null);
                $app['db']->purge($name);
            }
            $database = (string) ($config['database'] ?? '');
            if ($database !== '' && ! str_ends_with($database, '_test')) {
                $app['config']->set("database.connections.{$name}.database", $database.'_test');
                $app['db']->purge($name);
            }
        }

        return $app;
    }
}
