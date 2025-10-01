#!/bin/bash

echo "Building Auditory Pareidolia for Vercel deployment..."
echo

echo "Step 1: Building production assets..."
npm run build
if [ $? -ne 0 ]; then
    echo "Build failed!"
    exit 1
fi

echo
echo "Step 2: Verifying build output..."
ls -la dist/
if [ ! -f "dist/index.html" ]; then
    echo "Build output missing!"
    exit 1
fi

echo
echo "Step 3: Deploying to Vercel..."
vercel --prod
if [ $? -ne 0 ]; then
    echo "Deployment failed!"
    exit 1
fi

echo
echo "✅ Deployment successful!"
echo "Your app should be live at the URL shown above."
