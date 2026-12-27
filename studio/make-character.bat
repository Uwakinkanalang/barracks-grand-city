@echo off
setlocal
title Character studio - make a character
if not defined GRAND_CITY_STUDIO set "GRAND_CITY_STUDIO=%USERPROFILE%\GrandCityStudio"
set "PY=%GRAND_CITY_STUDIO%\env\Scripts\python.exe"
set PYTHONDONTWRITEBYTECODE=1
if not exist "%PY%" echo Open setup.bat first. & pause & exit /b 1
set NUMBER=1
set /p "NUMBER=Any whole number. Each one is a different person: "
"%PY%" "%~dp0character.py" --seed %NUMBER%
if errorlevel 1 echo That did not work. The lines above say why. & pause & exit /b 1
echo.
echo Opening the 3D view. Close this window when you have finished looking.
"%PY%" "%~dp0view.py" "person-%NUMBER%"
if errorlevel 1 pause
