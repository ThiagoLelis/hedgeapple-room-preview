# Room Preview for HedgeApple

A working prototype: upload a photo of a room and place real HedgeApple pieces in it (a sofa and two chairs), in 3D and at their real size. Drag them across the floor, turn them, and they cast shadows on the photo.

Static site, no build step (three.js is vendored in `public/vendor/`). Everything runs in the browser; uploaded photos never leave the device.

## Run locally

```sh
python3 -m http.server 8000 -d public
```

## How it works

- **Catalog** (`public/catalog.json`, `public/products/`): real products with prices, links and dimensions scraped from each product page (`tools/build_catalog.py`, `tools/fix_dims.py`; vendors disagree on which field is the height, so it is picked per category).
- **3D models** (`public/models/`): generated from the catalog photos with an image-to-3D service, saved as `build3d/<product-id>.glb`, then made web-sized with `cd tools && npm i && node import3d.mjs <product-id>` (glTF-Transform: ~50k triangles, 1024px WebP textures, quantized, ~1.2 MB). At load time the app centres each model, puts it on the floor and scales it to the listed size.
- **Camera matched to the photo** (`app.js`, `setupCamera`): a three.js camera at the lens height, pitched so the horizon lands on the photo's eye level, with a 35mm-equivalent focal length. The floor is an invisible shadow catcher; pieces are dragged by raycasting onto it. Sample rooms are calibrated in `rooms.js` against objects of known size in each photo.
- **Room read** (`analyze.js`): k-means palette, wall and floor tone and warmth, which tint the lights and drive the recommendations.

## Sample photo credits

- Warm living room: Paulo O, CC BY 2.0
- Fireplace room: Ryan Snyder, CC BY 2.0
- Bright corner: aismallard, CC BY-SA 3.0

Independent prototype, not affiliated with HedgeApple. Product names, photos and prices belong to HedgeApple and its brands.
