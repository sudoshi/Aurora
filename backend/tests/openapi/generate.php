<?php

/**
 * Regenerate the committed OpenAPI spec, or verify that it is current.
 *
 *     php tests/openapi/generate.php           write public/docs/openapi.yaml
 *     php tests/openapi/generate.php --check   exit 1 if it is out of date
 *
 * Reads routes, controllers and validation rules only. No endpoint is called, .env is
 * not read, and the database, cache and mail settings point nowhere.
 */

namespace Knuckles\Scribe\Extracting {
    /** Scribe writes the current time into date examples; pin it so output is repeatable. */
    function time(): int
    {
        return 1767225600; // 2026-01-01T00:00:00Z
    }
}

namespace {
    use Illuminate\Contracts\Console\Kernel;
    use Illuminate\Filesystem\Filesystem;
    use Illuminate\Support\Carbon;
    use Symfony\Component\Console\Output\BufferedOutput;

    chdir(dirname(__DIR__, 2));
    require 'vendor/autoload.php';

    foreach ([
        'APP_ENV' => 'testing', 'APP_DEBUG' => 'false', 'APP_KEY' => 'base64:'.base64_encode(str_repeat('0', 32)),
        'APP_URL' => 'http://localhost', 'APP_TIMEZONE' => 'UTC', 'APP_LOCALE' => 'en', 'APP_FAKER_LOCALE' => 'en_US',
        'DB_CONNECTION' => 'pgsql', 'DB_URL' => '', 'DB_HOST' => '127.0.0.1', 'DB_PORT' => '1',
        'REDIS_URL' => '', 'REDIS_HOST' => '127.0.0.1', 'REDIS_PORT' => '1',
        'CACHE_STORE' => 'array', 'SESSION_DRIVER' => 'array', 'QUEUE_CONNECTION' => 'sync',
        'MAIL_MAILER' => 'array', 'BROADCAST_CONNECTION' => 'null', 'LOG_CHANNEL' => 'null',
    ] as $name => $value) {
        putenv("{$name}={$value}");
        $_ENV[$name] = $_SERVER[$name] = $value;
    }

    $app = require 'bootstrap/app.php';
    $app->loadEnvironmentFrom('.env.not-used-by-openapi');
    if (is_file($app->getCachedConfigPath()) || is_file($app->getCachedRoutesPath())) {
        fwrite(STDERR, "Cached config or routes would hide changes. Run: php artisan optimize:clear\n");
        exit(2);
    }
    $app->make(Kernel::class)->bootstrap();
    // Laravel's handler prints an uncaught exception but exits 0, which would read as success.
    set_exception_handler(function (Throwable $error): never {
        fwrite(STDERR, 'Generation failed: '.$error->getMessage()."\n");
        exit(2);
    });
    Carbon::setTestNow(Carbon::createFromTimestamp(1767225600));

    $files = new Filesystem;
    $work = sys_get_temp_dir().'/aurora-openapi-'.bin2hex(random_bytes(6));
    $files->makeDirectory($work, 0700);
    $committed = 'public/docs/openapi.yaml';

    try {
        config(['scribe.static.output_path' => "{$work}/docs"]);
        $output = new BufferedOutput;
        $status = $app->make(Kernel::class)->call('scribe:generate', [
            '--force' => true, '--no-upgrade-check' => true, '--scribe-dir' => "{$work}/scribe", '--no-interaction' => true,
        ], $output);
        $log = $output->fetch();
        if ($status !== 0 || ! is_file("{$work}/docs/openapi.yaml")) {
            fwrite(STDERR, $log."Generation failed.\n");
            exit(2);
        }
        $generated = $files->get("{$work}/docs/openapi.yaml");
    } finally {
        $files->deleteDirectory($work);
    }

    if (in_array('--check', $argv, true)) {
        if (! is_file($committed) || $files->get($committed) !== $generated) {
            fwrite(STDERR, "{$committed} is out of date. Run: php tests/openapi/generate.php\n");
            exit(1);
        }
        echo "{$committed} is current.\n";
        exit(0);
    }

    $files->ensureDirectoryExists(dirname($committed));
    $files->put($committed, $generated);
    echo "Wrote {$committed}\n";
}
