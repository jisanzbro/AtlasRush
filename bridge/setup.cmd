@echo off
setlocal
cd /d "%~dp0"
where uv >nul 2>nul || (echo Install uv from astral.sh/uv first. & goto failed)
where ffmpeg >nul 2>nul || (echo Install FFmpeg first. & goto failed)
where ffprobe >nul 2>nul || (echo Install ffprobe first. & goto failed)
set "RUNTIME=%LOCALAPPDATA%\AtlasRush\runtime"
if not exist "%RUNTIME%\Scripts\python.exe" uv venv --python 3.13 "%RUNTIME%" || goto failed
uv pip install --upgrade --python "%RUNTIME%\Scripts\python.exe" "yt-dlp[default]>=2025.12.8" || goto failed
"%RUNTIME%\Scripts\python.exe" -I install.py || goto failed
if /I not "%~1"=="--quiet" pause
exit /b 0
:failed
if /I not "%~1"=="--quiet" pause
exit /b 1
