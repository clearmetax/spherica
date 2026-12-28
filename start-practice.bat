@echo off
setlocal
cd /d "%~dp0"
if not defined PRACTICE_PORT set "PRACTICE_PORT=8790"
docker info >nul 2>&1 || (echo Practice mode needs Docker Desktop. Start it, then try again. & pause & exit /b 1)
echo Starting a private practice network. The first time takes a few minutes.
docker compose --profile practice up -d --build --wait practice
if errorlevel 1 (echo Practice mode could not start. The messages above say why. & pause & exit /b 1)
start "" http://127.0.0.1:%PRACTICE_PORT%/vaults
echo Running with play money. To stop it: docker compose --profile practice down
pause
