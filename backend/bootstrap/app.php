<?php

use App\Http\Middleware\AuthenticateMmePeer;
use App\Http\Middleware\LogPhiAccess;
use App\Http\Middleware\RecordRequestMetrics;
use App\Http\Middleware\RecordUserActivity;
use App\Http\Middleware\RequestId;
use App\Http\Middleware\RequireAssignedAccount;
use App\Http\Middleware\SecurityHeaders;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Auth\AuthenticationException;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Validation\ValidationException;
use Spatie\Permission\Middleware\PermissionMiddleware;
use Spatie\Permission\Middleware\RoleMiddleware;
use Spatie\Permission\Middleware\RoleOrPermissionMiddleware;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withBroadcasting(
        __DIR__.'/../routes/channels.php',
        // SPA uses Sanctum bearer tokens, so the broadcast-auth route must run
        // under the sanctum guard (not the default session/web guard).
        ['middleware' => ['auth:sanctum', RequireAssignedAccount::class]],
    )
    ->withMiddleware(function (Middleware $middleware) {
        // Run first so a correlation id is available to all other middleware/logs.
        $middleware->prepend(RequestId::class);
        $middleware->append(RecordRequestMetrics::class);
        $middleware->append(SecurityHeaders::class);
        $middleware->appendToGroup('api', RecordUserActivity::class);

        $middleware->alias([
            'role' => RoleMiddleware::class,
            'permission' => PermissionMiddleware::class,
            'role_or_permission' => RoleOrPermissionMiddleware::class,
            'mme.peer' => AuthenticateMmePeer::class,
            'audit.phi' => LogPhiAccess::class,
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions) {
        $exceptions->renderable(function (ModelNotFoundException $e, $request) {
            if ($request->expectsJson() || $request->is('api/*')) {
                return response()->json([
                    'success' => false,
                    'message' => 'Resource not found.',
                    'errors' => null,
                ], 404);
            }
        });

        $exceptions->renderable(function (ValidationException $e, $request) {
            if ($request->expectsJson() || $request->is('api/*')) {
                return response()->json([
                    'success' => false,
                    'message' => 'Validation failed.',
                    'errors' => $e->errors(),
                ], 422);
            }
        });

        $exceptions->renderable(function (AuthenticationException $e, $request) {
            if ($request->expectsJson() || $request->is('api/*')) {
                return response()->json([
                    'success' => false,
                    'message' => 'Unauthenticated.',
                    'errors' => null,
                ], 401);
            }
        });

        $exceptions->renderable(function (AuthorizationException $e, $request) {
            if ($request->expectsJson() || $request->is('api/*')) {
                return response()->json([
                    'success' => false,
                    'message' => 'Forbidden.',
                    'errors' => null,
                ], 403);
            }
        });

        $exceptions->renderable(function (HttpExceptionInterface $e, $request) {
            if ($request->expectsJson() || $request->is('api/*')) {
                $status = $e->getStatusCode();

                return response()->json([
                    'success' => false,
                    'message' => $status === 404 ? 'Resource not found.' : ($e->getMessage() ?: 'Request failed.'),
                    'errors' => null,
                ], $status, $e->getHeaders());
            }
        });

        $exceptions->renderable(function (Throwable $e, $request) {
            if ($request->expectsJson() || $request->is('api/*')) {
                $message = ! config('app.debug') || app()->environment(['production', 'beta'])
                    ? 'An unexpected error occurred.'
                    : $e->getMessage();

                return response()->json([
                    'success' => false,
                    'message' => $message,
                    'errors' => null,
                ], 500);
            }
        });
    })->create();
