@echo off
echo Building Auditory Pareidolia for Vercel deployment...
echo.

echo Step 1: Building production assets...
call npm run build
if %errorlevel% neq 0 (
    echo Build failed!
    pause
    exit /b 1
)

echo.
echo Step 2: Verifying build output...
dir dist
if not exist "dist\index.html" (
    echo Build output missing!
    pause
    exit /b 1
)

echo.
echo Step 3: Deploying to Vercel...
vercel --prod
if %errorlevel% neq 0 (
    echo Deployment failed!
    pause
    exit /b 1
)

echo.
echo ✅ Deployment successful!
echo Your app should be live at the URL shown above.
pause
