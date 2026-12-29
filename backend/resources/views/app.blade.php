<!DOCTYPE html>
<html lang="en" class="dark">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta name="description" content="Aurora — Advanced Clinical Case Intelligence Platform">
    <title>Aurora</title>
    <link rel="icon" type="image/svg+xml" href="/favicon.svg">
    <link rel="icon" type="image/x-icon" href="/favicon.ico" sizes="16x16 32x32 48x48">
    <link rel="apple-touch-icon" href="/favicon.svg">
    @php
        $manifest = null;
        $manifestPath = public_path('build/.vite/manifest.json');
        if (file_exists($manifestPath)) {
            $manifest = json_decode(file_get_contents($manifestPath), true);
        }
    @endphp
    @if($manifest && isset($manifest['index.html']))
        @foreach($manifest['index.html']['css'] ?? [] as $css)
            <link rel="stylesheet" href="/build/{{ $css }}">
        @endforeach
    @endif
</head>
<body class="antialiased" style="background-color: #080816; color: #E8ECF4;">
    <div id="root"></div>
    @if($manifest && isset($manifest['index.html']))
        <script type="module" src="/build/{{ $manifest['index.html']['file'] }}"></script>
    @else
        <p style="text-align:center;margin-top:100px;color:#D7DFEE;">Aurora is waiting for its frontend build. Please contact the workspace administrator.</p>
    @endif
</body>
</html>
