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
- **Right**: its settings, how it looks, and export as STL, OBJ or G-code.
- **Bottom**: the readings, for the shapes that use them. Drag the handles to use only part of them.
- **On a phone**: categories and shapes are at the top; settings, readings and export are in the
  drawer at the bottom.

Check the printer settings (temperature, centre, bed height) before printing: the defaults are for
one specific machine. All sizes are in mm and z is up.

## Adding a shape

Add an entry to `src/generators/index.ts`. The settings panel, view and exports follow from it:

- `build` returns `paths` (tubes, printable) or `meshes`.
- `grow` is a generator function for slow shapes; every path it yields is shown right away.

## Where things are

| Folder                   | Contents                                               |
| ------------------------ | ------------------------------------------------------ |
| `src/generators`         | all the shapes and their settings                      |
| `src/shapeGen`           | from readings to paths, smoothing and rounding         |
| `src/babylon/geometry`   | tubes, curves, growth, half-edge cells                 |
| `src/babylon/production` | G-code reading and writing, STL and OBJ                |
| `src/babylon/shaders`    | the shader patterns (`shaders.ts` is what the app uses) |
| `src/Components`         | the interface                                          |
