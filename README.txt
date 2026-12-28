SEREIN®

Portfolio site for SEREIN, an independent web design and development practice. Visitors scroll through a 3D world of floating islands, with Sero the mascot travelling between them.

Live site: https://madebyserein.github.io/SEREIN/

Features
Interactive 3D world built with Three.js
Eight sections: home, intro, studio, work, services, process, about and contact
Layouts for desktop, tablet and phone that keep the 3D world visible
Day and night themes
Simplified static view if the 3D scene fails to load
Built with

HTML, CSS, JavaScript, Three.js and esbuild. Fonts: Unbounded, Instrument Sans and Red Hat Mono.

Project structure
index.html            Page content
css/
  base.css            Variables and global styles
  hud.css             Header and navigation
  sections.css        Section and card styles
  responsive.css      Breakpoints
  world-space.css     Keeps the 3D world visible (load last)
src/
  boot.js             Loading watchdog
  main.js             Camera, scrolling and rendering
  config.js           Island and camera settings
  world.js, islands.js, bridges.js, sero.js, textures.js
assets/
  app.min.js          Built script used by the page (do not edit)
  work/               Project screenshots
public/
  models/             Sero 3D model
  vendor/             Three.js and add-ons
Run locally
bash
git clone https://github.com/madebyserein/SEREIN.git
cd SEREIN
python3 -m http.server 8000

Then open http://localhost:8000.

Build

After editing any file in src/ other than boot.js, rebuild the script (requires Node.js):

bash
npx esbuild@0.25.0 src/main.js --bundle --minify --format=iife --loader:.glb=binary --outfile=assets/app.min.js

Changes to HTML, CSS and boot.js need no build step.

Deployment

The site is static, so GitHub Pages can serve it directly from the repository.
