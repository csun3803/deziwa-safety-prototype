param([int]$Port = 8080, [switch]$NoBrowser)

# Minimal zero-dependency static file server (PowerShell + TcpListener).
# Frozen HTML prototype snapshot. Do not edit product files in this folder.
# Usage: powershell -NoProfile -ExecutionPolicy Bypass -File serve.ps1 -Port 8080

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path $PSScriptRoot).Path

$mime = @{
  '.html' = 'text/html; charset=utf-8'
  '.htm'  = 'text/html; charset=utf-8'
  '.js'   = 'text/javascript; charset=utf-8'
  '.mjs'  = 'text/javascript; charset=utf-8'
  '.css'  = 'text/css; charset=utf-8'
  '.json' = 'application/json; charset=utf-8'
  '.svg'  = 'image/svg+xml'
  '.png'  = 'image/png'
  '.jpg'  = 'image/jpeg'
  '.jpeg' = 'image/jpeg'
  '.webp' = 'image/webp'
  '.gif'  = 'image/gif'
  '.ico'  = 'image/x-icon'
  '.woff' = 'font/woff'
  '.woff2'= 'font/woff2'
  '.ttf'  = 'font/ttf'
  '.mp4'  = 'video/mp4'
  '.webm' = 'video/webm'
  '.md'   = 'text/plain; charset=utf-8'
  '.txt'  = 'text/plain; charset=utf-8'
  '.map'  = 'application/json; charset=utf-8'
}

function Send-Response($stream, [int]$status, [string]$statusText, [string]$contentType, [byte[]]$body, [bool]$head) {
  $header = "HTTP/1.1 $status $statusText`r`n" +
            "Content-Type: $contentType`r`n" +
            "Content-Length: $($body.Length)`r`n" +
            "Cache-Control: no-cache`r`n" +
            "Connection: close`r`n`r`n"
  $hb = [System.Text.Encoding]::ASCII.GetBytes($header)
  $stream.Write($hb, 0, $hb.Length)
  if (-not $head -and $body.Length -gt 0) { $stream.Write($body, 0, $body.Length) }
  $stream.Flush()
}

$listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $Port)
try {
  $listener.Start()
} catch {
  Write-Host "Port $Port is busy. Try: .\serve.ps1 -Port 8081" -ForegroundColor Yellow
  exit 1
}

$homeUrl = "http://localhost:$Port/index.html#/t1/overview"
Write-Host ""
Write-Host "  HTML history snapshot (frozen 2026-11-20)" -ForegroundColor Green
Write-Host "  Root : $root"
Write-Host "  URL  : $homeUrl"
Write-Host "  Stop : Ctrl + C"
Write-Host ""
if (-not $NoBrowser) { Start-Process $homeUrl }

while ($true) {
  $client = $listener.AcceptTcpClient()
  try {
    $stream = $client.GetStream()
    $stream.ReadTimeout = 5000

    $buffer = New-Object byte[] 8192
    $sb = New-Object System.Text.StringBuilder
    while ($true) {
      $read = $stream.Read($buffer, 0, $buffer.Length)
      if ($read -le 0) { break }
      [void]$sb.Append([System.Text.Encoding]::ASCII.GetString($buffer, 0, $read))
      if ($sb.ToString().Contains("`r`n`r`n")) { break }
    }

    $text = $sb.ToString()
    if (-not $text) { $client.Close(); continue }

    $requestLine = ($text -split "`r`n")[0]
    $parts = $requestLine -split ' '
    if ($parts.Length -lt 2) { $client.Close(); continue }

    $method = $parts[0].ToUpper()
    $head = ($method -eq 'HEAD')
    if ($method -ne 'GET' -and -not $head) {
      Send-Response $stream 405 'Method Not Allowed' 'text/plain' ([System.Text.Encoding]::UTF8.GetBytes('Method Not Allowed')) $false
      $client.Close(); continue
    }

    $target = $parts[1]
    $q = $target.IndexOf('?')
    if ($q -ge 0) { $target = $target.Substring(0, $q) }
    $target = [System.Uri]::UnescapeDataString($target)
    if ($target -eq '/' -or $target -eq '') { $target = '/index.html' }

    $relative = $target.TrimStart('/').Replace('/', [System.IO.Path]::DirectorySeparatorChar)
    $full = [System.IO.Path]::GetFullPath((Join-Path $root $relative))

    $isInside = $full.StartsWith($root + [System.IO.Path]::DirectorySeparatorChar, [System.StringComparison]::OrdinalIgnoreCase)
    if (-not $isInside) {
      Send-Response $stream 403 'Forbidden' 'text/plain' ([System.Text.Encoding]::UTF8.GetBytes('Forbidden')) $head
      $client.Close(); continue
    }

    if (-not (Test-Path -LiteralPath $full -PathType Leaf) -and [System.IO.Path]::GetExtension($full) -eq '') {
      $full = Join-Path $root 'index.html'
    }

    if (Test-Path -LiteralPath $full -PathType Leaf) {
      $ext = [System.IO.Path]::GetExtension($full).ToLowerInvariant()
      $ct = $mime[$ext]
      if (-not $ct) { $ct = 'application/octet-stream' }
      $body = [System.IO.File]::ReadAllBytes($full)
      Send-Response $stream 200 'OK' $ct $body $head
      Write-Host ("  200 " + $target)
    } else {
      $body = [System.Text.Encoding]::UTF8.GetBytes('404 Not Found: ' + $target)
      Send-Response $stream 404 'Not Found' 'text/plain; charset=utf-8' $body $head
      Write-Host ("  404 " + $target) -ForegroundColor DarkYellow
    }
  } catch {
    # ignore single-connection failures, keep the server alive
  } finally {
    $client.Close()
  }
}
