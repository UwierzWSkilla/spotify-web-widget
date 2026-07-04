param(
    [string]$SpotifyClientId
)

$projectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $projectRoot

if (-not $SpotifyClientId) {
    $SpotifyClientId = $env:SPOTIFY_CLIENT_ID
}

if (-not $SpotifyClientId) {
    Write-Host "Podaj SPOTIFY_CLIENT_ID jako parametr albo ustaw zmienna srodowiskowa SPOTIFY_CLIENT_ID." -ForegroundColor Yellow
    Write-Host "Przyklad: .\start-widget.ps1 -SpotifyClientId abc123" -ForegroundColor Yellow
    exit 1
}

$env:SPOTIFY_CLIENT_ID = $SpotifyClientId

if (-not (Test-Path "$projectRoot\node_modules")) {
    Write-Host "Instaluje zaleznosci npm..." -ForegroundColor Cyan
    npm install
    if ($LASTEXITCODE -ne 0) {
        exit $LASTEXITCODE
    }
}

Write-Host "Uruchamiam widget pod http://127.0.0.1:43123" -ForegroundColor Green
npm start