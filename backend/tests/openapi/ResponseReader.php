<?php

namespace Tests\openapi;

use App\Http\Helpers\ApiResponse;
use Illuminate\Contracts\Validation\ValidatesWhenResolved;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Routing\Route;
use Illuminate\Support\Str;
use PhpParser\Node;
use PhpParser\Node\Expr;
use PhpParser\Node\Scalar;
use PhpParser\NodeFinder;
use PhpParser\NodeTraverser;
use PhpParser\NodeVisitor\NameResolver;
use PhpParser\ParserFactory;
use ReflectionMethod;
use ReflectionNamedType;
use stdClass;
use Symfony\Component\HttpFoundation\Response;

/**
 * Reads the responses a controller method can return from its source code.
 *
 * It recognises the ways this codebase builds responses. A status that is computed at
 * run time cannot be read and falls under the operation's "default" response.
 *
 * @phpstan-type Found array{status: int, message: ?string, type: ?string, schema: mixed}
 */
final class ResponseReader
{
    private const ERROR = ['$ref' => '#/components/schemas/Error'];

    /** @var array<string, array<Node>> */
    private static array $files = [];

    /** @var list<Found> */
    private array $found = [];

    /** @var array<string, true> */
    private array $visited = [];

    /** @var array<int, string|null> content types set with ->header(), by response node */
    private array $contentTypes = [];

    /** @return array<int, array<string, mixed>> OpenAPI responses keyed by status */
    public static function read(Route $route): array
    {
        $reader = new self;
        $class = $route->getControllerClass();
        $method = $route->getActionMethod();
        $reader->visit($class, $method, []);
        $reader->readSignature(new ReflectionMethod($class, $method));

        return $reader->responses();
    }

    /** @return list<string> keys of the array literal a method returns */
    public static function returnedKeys(string $class, string $method): array
    {
        $return = (new NodeFinder)->findFirst(
            self::method(new ReflectionMethod($class, $method))->stmts ?? [],
            fn (Node $node): bool => $node instanceof Node\Stmt\Return_ && $node->expr instanceof Expr\Array_,
        );

        return $return === null ? [] : array_map(fn (Node\ArrayItem $item) => $item->key->value, $return->expr->items);
    }

    /** @param array<string, Expr> $scope arguments passed by the caller */
    private function visit(string $class, string $name, array $scope): void
    {
        $key = "{$class}::{$name}";
        if (isset($this->visited[$key]) || ! method_exists($class, $name)) {
            return;
        }
        $this->visited[$key] = true;
        $reflection = new ReflectionMethod($class, $name);
        if (! str_starts_with($reflection->getDeclaringClass()->getName(), 'App\\')) {
            return;
        }

        $method = self::method($reflection);
        $scope += $this->assignments($method);
        foreach ((new NodeFinder)->findInstanceOf($method->stmts ?? [], Expr::class) as $call) {
            // PHP first-class callable syntax creates a reference. Its
            // placeholder is not an argument or an invocation to follow.
            if ($call instanceof Expr\CallLike && $call->isFirstClassCallable()) {
                continue;
            }
            match (true) {
                $call instanceof Expr\StaticCall => $this->readStatic($call, $scope),
                $call instanceof Expr\MethodCall => $this->readMethod($call, $scope, $class),
                $call instanceof Expr\FuncCall => $this->readFunction($call, $scope),
                default => null,
            };
        }
    }

    /** @param array<string, Expr> $scope */
    private function readStatic(Expr\StaticCall $call, array $scope): void
    {
        $class = $call->class instanceof Node\Name ? $call->class->toString() : '';
        $name = $this->name($call);
        if ($class === ApiResponse::class) {
            match ($name) {
                'success' => $this->add(
                    $this->argument($call, 2, 'code'), 200, $scope, $this->argument($call, 1, 'message'),
                    fn (): array => self::envelope(
                        $this->schema($this->argument($call, 0, 'data'), $scope),
                        ($meta = $this->argument($call, 3, 'meta')) ? $this->schema($meta, $scope) : null,
                    ),
                ),
                'error' => $this->add(
                    $this->argument($call, 1, 'code'), 400, $scope, $this->argument($call, 0, 'message'),
                    fn (): array => self::ERROR,
                ),
                'paginated' => $this->add(
                    null, 200, $scope, $this->argument($call, 1, 'message'),
                    fn (): array => self::paginated(new stdClass),
                ),
                default => null,
            };
        } elseif ($name === 'authorize' && class_basename($class) === 'Gate') {
            $this->failure(403, 'The user may not perform this action.');
        } elseif (in_array($name, ['findOrFail', 'firstOrFail'], true)) {
            $this->failure(404, 'Resource not found.');
        }
    }

    /** @param array<string, Expr> $scope */
    private function readMethod(Expr\MethodCall $call, array $scope, string $class): void
    {
        $name = $this->name($call);
        $on = $call->var;
        $onResponse = $on instanceof Expr\FuncCall && $on->args === [] && $on->name instanceof Node\Name
            ? $on->name->getLast() : '';

        // Request::header('X-Request-Id') reads a header. Only a response setter
        // with a value can supply the content type of the modified response.
        if ($name === 'header' && ($key = $this->argument($call, 0, 'key')) instanceof Scalar\String_
            && strcasecmp($key->value, 'Content-Type') === 0
            && ($value = $this->argument($call, 1, 'values')) instanceof Expr) {
            $this->contentTypes[spl_object_id($on)] = $this->contentType(new Expr\Array_([
                new Node\ArrayItem($value, $key),
            ]));
        }

        match (true) {
            $onResponse === 'response' && $name === 'json' => $this->add(
                $this->argument($call, 1, 'status'), 200, $scope, null,
                fn (): mixed => $this->schema($this->argument($call, 0, 'data'), $scope),
                $this->contentType($this->argument($call, 2, 'headers')) ?? 'application/json',
            ),
            $onResponse === 'response' && $name === 'noContent' => $this->add(
                $this->argument($call, 0, 'status'), 204, $scope, null, null,
            ),
            $onResponse === 'redirect' => $this->add($this->argument($call, 1, 'status'), 302, $scope, null, null),
            in_array($name, ['download', 'streamDownload'], true) => $this->add(
                null, 200, $scope, null, fn (): array => ['type' => 'string', 'format' => 'binary'],
                $this->contentType($this->argument($call, 2, 'headers')) ?? '*/*',
            ),
            in_array($name, ['findOrFail', 'firstOrFail', 'sole'], true) => $this->failure(404, 'Resource not found.'),
            $name === 'authorize' => $this->failure(403, 'The user may not perform this action.'),
            $name === 'validate' && $on instanceof Expr\Variable && $on->name === 'request' => $this->failure(
                422, 'Validation failed.',
            ),
            $on instanceof Expr\Variable && $on->name === 'this' => $this->follow($call, $class, $scope),
            default => null,
        };
    }

    /** @param array<string, Expr> $scope */
    private function readFunction(Expr\FuncCall $call, array $scope): void
    {
        $name = $call->name instanceof Node\Name ? $call->name->getLast() : '';
        if ($name === 'response' && $call->args !== []) {
            $body = $this->argument($call, 0, 'content');
            $empty = $body instanceof Scalar\String_ && $body->value === '';
            $this->add(
                $this->argument($call, 1, 'status'), 200, $scope, null,
                $empty ? null : fn (): array => ['type' => 'string'],
                $this->contentType($this->argument($call, 2, 'headers')) ?? $this->contentTypes[spl_object_id($call)] ?? 'text/html',
            );
        } elseif (in_array($name, ['abort', 'abort_if', 'abort_unless'], true)) {
            $offset = $name === 'abort' ? 0 : 1;
            $this->add(
                $this->argument($call, $offset, 'code'), 500, $scope, $this->argument($call, $offset + 1, 'message'),
                fn (): array => self::ERROR,
            );
        }
    }

    /** @param array<string, Expr> $scope */
    private function follow(Expr\MethodCall $call, string $class, array $scope): void
    {
        $name = $this->name($call);
        if ($name === '' || ! method_exists($class, $name)) {
            return;
        }
        $passed = [];
        foreach ((new ReflectionMethod($class, $name))->getParameters() as $parameter) {
            $value = $this->argument($call, $parameter->getPosition(), $parameter->getName());
            if ($value instanceof Expr\Variable && is_string($value->name)) {
                $value = $scope[$value->name] ?? null;
            }
            if ($value !== null) {
                $passed[$parameter->getName()] = $value;
            }
        }
        $statuses = array_filter($passed, fn (Expr $value): bool => $value instanceof Scalar\Int_);
        // A helper that takes a status, such as oidcError(), differs per call.
        if ($statuses !== []) {
            unset($this->visited["{$class}::{$name}"]);
        }
        $this->visit($class, $name, $passed);
    }

    private function readSignature(ReflectionMethod $method): void
    {
        foreach ($method->getParameters() as $parameter) {
            $type = $parameter->getType();
            if (! $type instanceof ReflectionNamedType || $type->isBuiltin()) {
                continue;
            }
            if (is_subclass_of($type->getName(), Model::class)) {
                $this->failure(404, 'Resource not found.');
            }
            if (is_subclass_of($type->getName(), ValidatesWhenResolved::class)) {
                $this->failure(422, 'Validation failed.');
            }
        }
    }

    /**
     * @param  array<string, Expr>  $scope
     * @param  (callable(): mixed)|null  $schema  null when the response has no body
     */
    private function add(
        ?Expr $status, int $default, array $scope, ?Expr $message, ?callable $schema, string $type = 'application/json',
    ): void {
        $text = $message instanceof Scalar\String_ ? $message->value : null;
        foreach ($status === null ? [$default] : $this->statuses($status, $scope) as $code) {
            $this->found[] = [
                'status' => $code, 'message' => $text,
                'type' => $schema === null ? null : $type,
                'schema' => $schema === null ? null : $schema(),
            ];
        }
    }

    private function failure(int $status, string $message): void
    {
        $this->found[] = [
            'status' => $status, 'message' => $message, 'type' => 'application/json', 'schema' => self::ERROR,
        ];
    }

    /**
     * @param  array<string, Expr>  $scope
     * @return list<int> empty when the status is only known at run time
     */
    private function statuses(Expr $status, array $scope): array
    {
        return match (true) {
            $status instanceof Scalar\Int_ => [$status->value],
            $status instanceof Expr\Ternary && $status->if !== null => [
                ...$this->statuses($status->if, $scope), ...$this->statuses($status->else, $scope),
            ],
            $status instanceof Expr\ClassConstFetch && $status->class instanceof Node\Name
                && is_int($value = constant($status->class->toString().'::'.$status->name)) => [$value],
            $status instanceof Expr\Variable && isset($scope[$status->name])
                && $scope[$status->name] !== $status => $this->statuses($scope[$status->name], []),
            default => [],
        };
    }

    /** @param array<string, Expr> $scope */
    private function schema(?Expr $value, array $scope): mixed
    {
        if ($value instanceof Expr\Variable && is_string($value->name)) {
            $value = $scope[$value->name] ?? $value;
        }

        return match (true) {
            $value === null, $value instanceof Expr\ConstFetch && $value->name->toLowerString() === 'null' => [
                'nullable' => true, 'description' => 'Always null.',
            ],
            $value instanceof Scalar\String_, $value instanceof Scalar\InterpolatedString,
            $value instanceof Expr\BinaryOp\Concat, $value instanceof Expr\Cast\String_ => ['type' => 'string'],
            $value instanceof Scalar\Int_, $value instanceof Expr\Cast\Int_ => ['type' => 'integer'],
            $value instanceof Expr\ConstFetch, $value instanceof Expr\Cast\Bool_,
            $value instanceof Expr\BooleanNot => ['type' => 'boolean'],
            $value instanceof Expr\Array_ => $this->arraySchema($value, $scope),
            default => new stdClass,
        };
    }

    /**
     * @param  array<string, Expr>  $scope
     * @return array<string, mixed>
     */
    private function arraySchema(Expr\Array_ $array, array $scope): array
    {
        $properties = [];
        foreach ($array->items as $item) {
            if ($item->unpack) {
                return ['type' => 'object'];
            }
            if ($item->key === null) {
                return ['type' => 'array', 'items' => new stdClass];
            }
            if (! $item->key instanceof Scalar\String_) {
                return ['type' => 'object'];
            }
            $properties[$item->key->value] = $this->schema($item->value, $scope);
        }

        return $properties === []
            ? ['type' => 'array', 'items' => new stdClass]
            : ['type' => 'object', 'required' => array_keys($properties), 'properties' => $properties];
    }

    /** @return array<int, array<string, mixed>> */
    private function responses(): array
    {
        $responses = [];
        foreach (collect($this->found)->groupBy('status')->sortKeys() as $status => $group) {
            $messages = $group->pluck('message')->filter()
                ->unique(fn (string $message): string => strtolower(rtrim($message, '.')))
                ->map(fn (string $message): string => rtrim($message, '.').'.')->values()->all();
            $response = ['description' => implode(' ', $messages) ?: (Response::$statusTexts[$status] ?? 'Response').'.'];
            foreach ($group->whereNotNull('type')->groupBy('type') as $type => $bodies) {
                $schemas = $bodies->pluck('schema')->unique(fn (mixed $schema): string => serialize($schema))->values()->all();
                $response['content'][$type] = ['schema' => count($schemas) === 1 ? $schemas[0] : ['anyOf' => $schemas]];
            }
            $responses[$status] = $response;
        }

        return $responses;
    }

    /** @return array<string, mixed> */
    public static function envelope(mixed $data, mixed $meta = null): array
    {
        return [
            'type' => 'object',
            'required' => ['success', 'message', 'data', ...($meta === null ? [] : ['meta'])],
            'properties' => [
                'success' => ['type' => 'boolean', 'example' => true],
                'message' => ['type' => 'string'],
                'data' => $data,
                ...($meta === null ? [] : ['meta' => $meta]),
            ],
        ];
    }

    /** @return array<string, mixed> */
    public static function paginated(mixed $item): array
    {
        return self::envelope(
            ['type' => 'array', 'items' => $item],
            ['$ref' => '#/components/schemas/Pagination'],
        );
    }

    /**
     * Variables assigned exactly once, so their value is certain.
     *
     * @return array<string, Expr>
     */
    private function assignments(Node\Stmt\ClassMethod $method): array
    {
        $values = [];
        $changed = [];
        foreach ((new NodeFinder)->find($method->stmts ?? [], fn (Node $node): bool => $node instanceof Expr\Assign
            || $node instanceof Expr\AssignOp) as $node) {
            $target = $node->var;
            while ($target instanceof Expr\ArrayDimFetch) {
                $target = $target->var;
            }
            if ($target instanceof Expr\Variable && is_string($target->name)) {
                $changed[$target->name] = ($changed[$target->name] ?? 0) + 1;
                $values[$target->name] = $node->expr;
            }
        }

        return array_filter($values, fn (string $name): bool => $changed[$name] === 1, ARRAY_FILTER_USE_KEY);
    }

    private function argument(Expr\CallLike $call, int $position, string $name): ?Expr
    {
        foreach ($call->getArgs() as $index => $argument) {
            if ($argument->name === null ? $index === $position : $argument->name->toString() === $name) {
                return $argument->value;
            }
        }

        return null;
    }

    private function contentType(?Expr $headers): ?string
    {
        foreach ($headers instanceof Expr\Array_ ? $headers->items : [] as $item) {
            if ($item->key instanceof Scalar\String_ && strtolower($item->key->value) === 'content-type'
                && $item->value instanceof Scalar\String_) {
                return trim(Str::before($item->value->value, ';'));
            }
        }

        return null;
    }

    private function name(Expr\StaticCall|Expr\MethodCall $call): string
    {
        return $call->name instanceof Node\Identifier ? $call->name->toString() : '';
    }

    private static function method(ReflectionMethod $method): Node\Stmt\ClassMethod
    {
        $file = $method->getFileName();
        if (! isset(self::$files[$file])) {
            $traverser = new NodeTraverser(new NameResolver);
            self::$files[$file] = $traverser->traverse(
                (new ParserFactory)->createForHostVersion()->parse((string) file_get_contents($file)) ?? [],
            );
        }

        return (new NodeFinder)->findFirst(self::$files[$file], fn (Node $node): bool => $node instanceof Node\Stmt\ClassMethod
            && $node->name->toString() === $method->getName()
            && $node->getStartLine() <= $method->getStartLine() && $node->getEndLine() === $method->getEndLine());
    }
}
