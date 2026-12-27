@echo off
setlocal
title Character studio - setup
if not defined GRAND_CITY_STUDIO set "GRAND_CITY_STUDIO=%USERPROFILE%\GrandCityStudio"
set "PY=%GRAND_CITY_STUDIO%\env\Scripts\python.exe"
set PYTHONDONTWRITEBYTECODE=1
echo Setting up the character studio in "%GRAND_CITY_STUDIO%"
echo This downloads about 300 MB and needs about 500 MB of free space.
if not exist "%GRAND_CITY_STUDIO%" mkdir "%GRAND_CITY_STUDIO%"
if not exist "%PY%" py -3.12 -m venv "%GRAND_CITY_STUDIO%\env"
if not exist "%PY%" goto nopython
"%PY%" -m pip --version >nul 2>&1 || "%PY%" -m ensurepip >nul 2>&1
"%PY%" -m pip install --quiet --disable-pip-version-check --no-cache-dir -r "%~dp0requirements.txt" || goto failed
"%PY%" "%~dp0setup.py" || goto failed
echo.
echo Checking that it works...
pushd "%~dp0"
"%PY%" -m pytest -q --no-header -p no:cacheprovider test_character.py test_view.py || goto failed
popd
echo.
echo All done. Open make-character.bat to make someone.
if not defined STUDIO_QUIET pause
exit /b 0
:nopython
echo.
echo Python 3.12 is missing. Get it from https://www.python.org/downloads/ and open this file again.
if not defined STUDIO_QUIET pause
exit /b 1
:failed
echo.
echo Setup stopped. The lines above say why. Check your internet and free disk space, then open this file again.
if not defined STUDIO_QUIET pause
exit /b 1
