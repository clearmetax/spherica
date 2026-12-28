@echo off
setlocal
where cargo-build-sbf >nul 2>&1 || (echo Install the Solana CLI first: https://solana.com/docs/intro/installation & exit /b 1)
for %%p in (agent-kernel hold vault) do (cd /d "%~dp0programs\%%p" && cargo build-sbf || exit /b 1)
echo Built all three programs. Nothing was deployed.
