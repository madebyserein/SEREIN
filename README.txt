Edit src/, then rebuild the script the page loads:
npx esbuild@0.25.0 src/main.js --bundle --minify --format=iife --loader:.glb=binary --outfile=assets/app.min.js
