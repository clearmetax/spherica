@echo off
setlocal
cd /d "%~dp0"
if not exist .env copy .env.example .env >nul
if not defined PORT for /f "usebackq tokens=1,* delims==" %%a in (`findstr /b "PORT=" .env`) do set "PORT=%%b"
if not defined PORT set "PORT=8787"
docker info >nul 2>&1
if errorlevel 1 goto node
echo Starting Spherica in Docker on http://127.0.0.1:%PORT%
docker compose up -d --build --wait app
if errorlevel 1 (echo Docker could not start Spherica. The messages above say why. & pause & exit /b 1)
start "" http://127.0.0.1:%PORT%
echo Running. To stop it: docker compose down
pause
exit /b 0
:node
echo Docker is not running, so using Node.js instead.
where node >nul 2>&1 || (echo Start Docker Desktop, or install Node.js 22 or newer from https://nodejs.org/ & pause & exit /b 1)
node -e "if(+process.versions.node.split('.')[0]<22)process.exit(1)" || (echo Node.js 22 or newer is required. & pause & exit /b 1)
start "Spherica server" cmd /k "node --env-file=.env server.mjs"
powershell -NoProfile -Command "Start-Sleep -Seconds 2"
start "" http://127.0.0.1:%PORT%
