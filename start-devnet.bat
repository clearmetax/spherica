@echo off
setlocal
cd /d "%~dp0"
if not defined DEVNET_PORT set "DEVNET_PORT=8792"
docker info >nul 2>&1 || (echo Devnet mode needs Docker Desktop. Start it, then try again. & pause & exit /b 1)
docker compose --profile devnet up -d --build --wait devnet
if errorlevel 1 (echo It could not start. The messages above say why. & pause & exit /b 1)
start "" http://127.0.0.1:%DEVNET_PORT%/vaults
echo Running on devnet. To stop it: docker compose --profile devnet down
pause
