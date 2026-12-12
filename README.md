# Tornadogenesis Laboratory

A browser-based 3D training case for exploring supercell structure and one idealized tornadogenesis lifecycle. The application combines an analytic, time-dependent velocity field with qualitative cloud, precipitation, condensation and debris volumes.

**GitHub Pages** · [Open the laboratory](https://mefferso.github.io/Tornado_Genesis/)

## Run locally

Requires Node 24. The interactive scene uses WebGL 2. The introductory tour also has an illustrated still-image mode.

```sh
npm ci
npm run dev
```

Open the printed URL. The production path is case-sensitive and starts with `/Tornado_Genesis/`.

```sh
npm test
npm run build
npx playwright install chromium
npm run test:browser
```

Set `LAB_CHROMIUM` to use an existing Chromium binary or `LAB_TEST_URL` to run the browser suite against a deployed build. The browser tests write screenshots to `test-results/`.

## Use the laboratory

- **Start the tour** opens a five-stop introduction with short explanations and guided cameras. The tornado stop begins at **Early spin** (66:00), when dust and near-ground circulation are present before condensation. Select **Watch it form** for playback, or switch directly to **Mature funnel** (70:00). The weakening stop compares 82:00 and 86:00. **Show the wind** hides condensation and marks peak azimuthal speed in the modeled tornado component at several heights. **Find the storm** resets the guided camera at the current time. **Faster graphics** selects Low for the tour. Browsers without WebGL 2 have stills for the same checkpoints.
- **Open full lab** opens the scientific workstation paused at 59:00. Lifecycle stage selection and scrubbing leave the camera under your control. The existing ten-stop guided demonstration has its own camera and layer changes. Returning from the introductory tour restores the time and viewpoint you were using in the lab.
- The default Immersive workspace starts with diagnostic overlays off. Scientific and Hybrid switch the visible layers while retaining time, camera and tuning. Restart to view the undisturbed ambient wind profile in 3D, or use the timeline to visit any of the 12 stages. Playback speed is expressed in simulated seconds per real second.
- Orbit with a left drag, pan with a right drag and zoom with the scroll wheel. In fly-through, drag to look. Use WASD to move, Q/E to descend or ascend, R to reset and F to enter fullscreen. Space toggles playback and the left/right arrows step the clock by ten seconds.
- Use the suggested layers for each stage or choose a preset. Camera AGL and horizontal-section AGL are independent. Toggle the scalar plane or horizontal vorticity vectors, change the slice extent, and use the plan-view cursor or arrow keys to inspect the displayed field.
- Use the airflow display and color selectors to compare frozen-time direction, particles, moving dashes, wind vectors and ribbons with forward parcel paths. Set the ceiling to 500 m AGL for a boundary-layer view. Natural overlays attenuate through cloud, rain and debris. X-ray keeps the overlays visible through the scene.
- The 3D diagnostic panel uses the horizontal section's extent and its own threshold and ceiling. You can combine a vertical vorticity isosurface with horizontal vorticity vectors on the 50 m section.
- Open Camera tools for field of view, tracking, automatic orbit and saved views. The 2 m eye-level and 22 km above-anvil presets cover opposite ends of the camera range. Use Hide panels or H for an unobstructed view. Atmosphere playback and camera motion are independent.
- The guided demonstration has ten stops from environmental vorticity to occlusion. Use Next stop to advance manually or Play to progress through the prescribed lifecycle. The tornado wind kernel, circulation guide, funnel and debris switches operate independently.
- Start with Low graphics on a software renderer or older device. Balanced responds to measured frame rate by changing pixel resolution. Ground-relative instantaneous wind adds the fixed storm translation. The scene and forward parcel integrations use storm-relative coordinates.

## Reproduce the visual review

Build and start the preview, then run the capture script in another shell. Set `LAB_CHROMIUM` to test with a specific Chromium installation.

```sh
npm run build
npm run preview -- --port 4173
node tests/capture-visual.mjs http://127.0.0.1:4173/Tornado_Genesis/ ../visual-after
```

For a baseline, check out `84340662f3ebf46fcca9e70eacf30cf5433af2e3` in a separate worktree, install dependencies, build, and serve that tree on another port. Run the same capture script from this branch and point it at the baseline URL. Use the same machine, browser and quality setting for comparison. The script pins lifecycle timestamps and camera presets, captures Chromium at desktop and emulated phone sizes, and records five consecutive FPS samples per survey and mature close-up. The `--tour-only` option captures the welcome screen and tour at default quality without taking full-lab comparisons. The renderer options force SwiftShader for these repeatable software comparisons.

In the full lab, jump directly from 59:00 to Mature tornado. The 8.100 km AGL survey stays in place. In the tour, advance to Watch the tornado develop. The close-up begins at 66:00 with dust and no condensation. Use the milestone buttons for a direct comparison at 70:00 or play the formation clip. The weakening stop starts at 82:00. Toggle Show the wind at any checkpoint to see the circulation guide without changing the time or viewpoint. Rotate the camera away from the initial angle during either clip to check that both the feature and its layer retain depth.

To reproduce the audit throughput measurements, serve the audit baseline (`922f094`) and the current branch separately, then run the benchmark against each URL.

```sh
LAB_CHROMIUM=/path/to/chromium node tests/benchmark-audit.mjs http://127.0.0.1:4173/Tornado_Genesis/ ../audit-frames.json
```

The benchmark records three passes with raw animation-frame intervals, backing sizes and clock advancement. The desktop Low cases use matched stationary views. The Balanced case measures each revision's actual tour interface near 66:00, with its own backing size and playback rate. Timing from play to the clock update and timing sampled across two frames are interaction proxies.

## Deployment

The [Pages workflow](.github/workflows/pages.yml) builds and verifies pull requests. A successful run on `main` publishes `dist/`. In repository **Settings → Pages → Build and deployment**, set **Source** to **GitHub Actions**. Use **Actions → Verify and deploy Pages → Run workflow** to rerun on `main` if the source setting was changed after a merge.

## Documentation

- [Science, field provenance, and research datasets](docs/SCIENCE.md)
- [Application and provider architecture](docs/ARCHITECTURE.md)
- [Known limitations](docs/KNOWN_LIMITATIONS.md)
- [Development roadmap](docs/ROADMAP.md)
