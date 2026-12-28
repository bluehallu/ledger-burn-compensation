@echo off
cd /d "%~dp0"
tasklist /FI "IMAGENAME eq vcxsrv.exe" | find /I "vcxsrv.exe" >nul
if errorlevel 1 (
    if not exist "%ProgramFiles%\VcXsrv\vcxsrv.exe" (
        echo Install VcXsrv or start it on display 0 first.
        pause
        exit /b 1
    )
    start "" "%ProgramFiles%\VcXsrv\vcxsrv.exe" :0 -multiwindow -listen tcp -nowgl
)
echo Starting PanelTest. In Speculos use Left and Right to browse, Down to exit.
echo At a save prompt use Down to approve or Left or Right to cancel.
start "" "https://bluehallu.github.io/ledger-burn-compensation/"
docker compose up --exit-code-from app
if errorlevel 1 pause
