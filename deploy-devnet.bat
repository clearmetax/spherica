@echo off
cd /d "%~dp0"
docker info >nul 2>&1 || (echo This needs Docker Desktop. Start it, then try again. & pause & exit /b 1)
docker compose --profile deploy run --rm --build deploy-devnet
pause
