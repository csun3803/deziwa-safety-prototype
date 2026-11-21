$ErrorActionPreference = "Stop"

# The HTML prototype was frozen on 2026-11-20 and removed from the repo root.
# Static assets in public/ are now the source of truth for this React app.
# Running this script would overwrite later CSS/data edits with the frozen copy.
# Comments in this file stay ASCII: Windows PowerShell 5.1 parses .ps1 as ANSI.

Write-Host ""
Write-Host "sync:prototype is disabled." -ForegroundColor Yellow
Write-Host "The HTML prototype was frozen on 2026-11-20."
Write-Host "  read-only source : ..\archive\prototype-html-20261120"
Write-Host "  zip snapshot     : ..\archive\迪兹瓦安全预警平台原型-HTML历史版-20261120.zip"
Write-Host ""
Write-Host "Edit CSS / data / assets in this project's public\ directory."
Write-Host "Edit pages and logic in src\."
Write-Host ""
exit 1
