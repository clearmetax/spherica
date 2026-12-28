@echo off
cd /d "%~dp0"
where node >nul 2>&1 && node --test
docker info >nul 2>&1 && docker compose --profile chain run --rm --build chain-tests
docker info >nul 2>&1 && docker compose --profile chain run --rm chain-tests node chain-tests/squads.mjs
docker info >nul 2>&1 && docker compose --profile chain run --rm chain-tests node chain-tests/platform.mjs
docker info >nul 2>&1 && docker compose --profile proofs run --rm --build proofs
pause
