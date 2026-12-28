# babsrects

Turns light, noise, temperature and humidity readings into shapes that can be 3D printed as one
continuous line, plus a set of other generators: differential growth, curves, voxel cells and
shader-driven surfaces.

## Run it

```bash
yarn install
yarn start      # http://localhost:8080
```

| Command          | What it does                                 |
| ---------------- | -------------------------------------------- |
| `yarn test`      | geometry, G-code and export tests            |
| `yarn typecheck` | TypeScript only                              |
| `yarn build`     | production build in `dist/`                  |
| `yarn deploy`    | builds and publishes `dist/` to GitHub Pages |

## In the app

- **Left**: pick a shape, or open a G-code file to look at it.
- **Right**: its settings, how it looks, and export as STL, GLB, USDZ or G-code.
- **Bottom**: the readings, for the shapes that use them. Drag the handles to use only part of them.
- **On a phone**: categories and shapes are at the top; settings, readings and export are in the
  drawer at the bottom.

Exports contain the shader pattern as it is at that moment, pause it with **Animate** to choose one.

**View in AR** shows up on devices that can do it, at real size:

- Android (Chrome, with ARCore): WebXR, with the shaders running live.
- iPhone and iPad (Safari): the shape is turned into a USDZ and opened in the AR viewer of Apple, so the
  pattern stands still.

WebXR only works over https (or on localhost).

Check the printer settings (temperature, centre, bed height) before printing: the defaults are for
one specific machine. All sizes are in mm and z is up.

## Adding a shape

Add an entry to `src/generators/index.ts`. The settings panel, view and exports follow from it:

- `build` returns `paths` (tubes, printable) or `meshes`.
- `grow` is a generator function for slow shapes; every path it yields is shown right away. It can also
  yield `{ preview }`, a surface to look at until the first path is there: see `blob`, which grows a mesh
  and slices it when it is done.

Besides numbers and choices, two kinds of settings bring their own controls:

- `lights`: directional lights, as arrows in the 3D view and as a list. See `tree`.
- `stages`: parts of a growth with their own character, on a timeline below the 3D view. The shape has to
  yield the number of the step with every preview, and which stage ended with it. See `blob`.

Slow shapes start again shortly after the last change, so not for every step of a drag.

## Where things are

| Folder                   | Contents                                               |
| ------------------------ | ------------------------------------------------------ |
| `src/generators`         | all the shapes and their settings                      |
| `src/shapeGen`           | from readings to paths, smoothing and rounding         |
| `src/babylon/geometry`   | tubes, curves, growth of lines, surfaces and trees, slicing, half-edge cells |
| `src/babylon/production` | baking the shader pattern, STL, GLB, USDZ and G-code   |
| `src/babylon/shaders`    | the shader patterns (`shaders.ts`), and the same in code for exports (`patterns.ts`): keep both in sync |
| `src/Components`         | the interface                                          |
| `src/Components/ui`      | [shadcn/ui](https://ui.shadcn.com) components, copied in so only what is used is shipped |

## Keeping the bundle small

- Import Babylon from its `.pure` modules (`@babylonjs/core/scene.pure`): only those can be tree-shaken.
  Importing them does nothing by itself, so what Babylon needs at runtime is switched on in
  `src/babylon/register.ts`. If the console says something "needs to be imported before", add it there.
- Babylon downloads its built-in shaders separately, when they are first used. Most of the small files in
  `dist/js` are for WebGPU and are never downloaded.
