# Serves the site on this computer only: http://localhost:8791/ and http://localhost:8791/tests/
# Run:  powershell -ExecutionPolicy Bypass -File tests\serve.ps1     Stop: Ctrl+C
$root = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..')) + '\'
$types = @{ '.html' = 'text/html; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8' }
$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add('http://localhost:8791/')
$listener.Start()
Write-Host 'Open http://localhost:8791/tests/ (Ctrl+C to stop)'
try {
  while ($listener.IsListening) {
    # Wait in short steps so Ctrl+C is noticed.
    $pending = $listener.GetContextAsync()
    while (-not $pending.Wait(300)) { }
    $context = $pending.Result
    try {
      $path = $context.Request.Url.AbsolutePath
      if ($path.EndsWith('/')) { $path += 'index.html' }
      $file = [IO.Path]::GetFullPath((Join-Path $root $path.TrimStart('/')))
      $type = $types[[IO.Path]::GetExtension($file)]
      # Only the site's own html and js files, never anything outside the project folder.
      if ($type -and $file.StartsWith($root) -and [IO.File]::Exists($file)) {
        $bytes = [IO.File]::ReadAllBytes($file)
        $context.Response.ContentType = $type
        $context.Response.Headers.Add('Cache-Control', 'no-store')
        $context.Response.OutputStream.Write($bytes, 0, $bytes.Length)
      } else { $context.Response.StatusCode = 404 }
    } catch { $context.Response.StatusCode = 500 }
    finally { $context.Response.Close() }
  }
} finally { $listener.Stop() }
