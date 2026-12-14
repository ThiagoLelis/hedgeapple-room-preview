# Room Preview for HedgeApple

A working prototype: upload a photo of a room and place real HedgeApple pieces in it, sized from each product's listed dimensions.

Static site, no build step. Everything runs in the browser; uploaded photos never leave the device.

## Run locally

```sh
python3 -m http.server 8000 -d public
```

## How it works

- `public/catalog.json` + `public/products/`: 40 real products, cut out with ML background removal (`tools/build_catalog.py`, rembg `isnet-general-use`) and measured from each product page (`tools/fix_dims.py` picks the height field per category, since vendors disagree on which one it is).
- Scale (`app.js`, `boxFor`): pinhole camera model. With the eye level at image row `horizon` and the camera `cameraHeightIn` above the floor, a piece standing at row `yb` is `(yb - horizon) * H / cameraHeightIn` pixels per inch tall. Sample rooms are calibrated against objects of known size in each photo.
- Room read and recommendations (`analyze.js`): k-means palette, wall and floor tone, warmth; products scored on floor contrast, temperature match and palette echo.

## Sample photo credits

- Warm living room: Paulo O, CC BY 2.0
- Fireplace room: Ryan Snyder, CC BY 2.0
- Bright corner: aismallard, CC BY-SA 3.0

Independent prototype, not affiliated with HedgeApple. Product names, photos and prices belong to HedgeApple and its brands.
