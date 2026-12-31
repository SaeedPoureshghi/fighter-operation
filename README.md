# Fighter Operation

A 3D air combat game that runs in the browser. Take off from a desert airbase, strike enemy convoys and infantry, protect a convoy carrying hostages, and bring your jet home.

Built with React, TypeScript, Vite, Three.js and React Three Fiber.

## The mission

1. Choose an F-22 Raptor, F/A-18 Super Hornet or MiG-29 Fulcrum.
2. Learn the controls in optional training, or go straight to the fight.
3. Take off and fly to the combat zone.
4. Destroy four enemy sites (radar, fuel depot, ammo dump and command post) and 10 convoy vehicles before the hostage convoy reaches the enemy helicopter base.
5. Destroy the helicopter at that base. Two enemy MiG-29 fighters guard it and have to be shot down first.
   On the flight home, three attack boats off the island open fire and have to be sunk before landing.
6. Return to the airbase and land.

You lose if you destroy the hostage vehicle, let the hostages reach the helicopter, crash, take three missile hits, or land before the mission is complete.

## Controls

| Input | Action |
| --- | --- |
| Mouse | Steer |
| Left click | Fire |
| `Space` | Throttle up for takeoff / afterburner |
| `W` / `S` | Speed up / brake |
| `R` / `F` | Climb / dive |
| `Q` / `E` | Roll |
| `G` | Loop |
| `X` | Immelmann turn |
| `1` / `2` | Cannon / missile |
| `A` | Auto fire |
| `C` | Flares |
| `V` | Switch between fighter and drone view |
| `Tab` | Map |
| `H` | Show controls |
| `M` | Mute |
| `Esc` / `P` | Pause menu |

## Run locally

Requires Node.js 22.

```sh
yarn install
yarn dev
```

Open http://localhost:5173.

| Command | Purpose |
| --- | --- |
| `yarn dev` | Start the development server |
| `yarn build` | Type-check and build into `dist` |
| `yarn preview` | Serve the production build |
| `yarn lint` | Run ESLint |

### Debug shortcuts

Add these to the URL while testing:

- `?skip=training` starts on the runway.
- `?mission=combat`, `?mission=hunt` or `?mission=returning` jumps to that stage.
- `?fast=1` shortens the hostage journey.
- `?attack=1` brings the first enemy missile early.
- `?jet=f22`, `?jet=f18` or `?jet=mig29` preselects a fighter.

Balance values such as objectives, timers and difficulty are in `src/missionConfig.ts`.

## Deploy to Cloudflare Pages

In the Cloudflare dashboard, go to **Workers & Pages → Create → Pages → Connect to Git** and select this repository. Use these settings:

| Setting | Value |
| --- | --- |
| Production branch | `main` |
| Framework preset | Vite |
| Build command | `yarn build` |
| Build output directory | `dist` |
| Root directory | *(leave empty)* |

Cloudflare then rebuilds and redeploys the site on every push to `main`, and creates preview deployments for other branches. The Node.js version comes from `.node-version`.

Social preview links are made absolute automatically by `functions/_middleware.js`. To pin them to one domain, set the `SITE_URL` build variable, for example `https://example.com`.

## Microsoft Store

The game is a Progressive Web App: `public/manifest.webmanifest` describes it and `pwa/sw.js` lets it run offline. To package it:

1. Push to `main` and wait for the deployment.
2. In Partner Center, reserve the app name and copy the package ID, publisher ID and publisher display name.
3. On [pwabuilder.com](https://www.pwabuilder.com), enter the site's address, choose **Package for Stores**, then **Windows**, and paste those three values.
4. Upload the `.msixbundle` and `.classic.appxbundle` to the submission. Use `https://<your domain>/privacy` as the privacy policy.

## Credits

- Ground textures ([sand](https://polyhaven.com/a/sand_01), [rock](https://polyhaven.com/a/aerial_rocks_02), [grass](https://polyhaven.com/a/aerial_grass_rock)) from Poly Haven, CC0.
- [Patrol Boat I](https://sketchfab.com/3d-models/patrol-boat-i-8df5b3bb282742a4a40fd3900502a6c0) by [gogiart](https://sketchfab.com/agt14032013), licensed under [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/). Simplified for this game.
- [Boeing F/A-18E/F "Super Hornet"](https://sketchfab.com/3d-models/boeing-fa-18ef-super-hornet-f71e9fea01e24fea9b1b380161d21d38) by [andertan](https://sketchfab.com/andertan), licensed under [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/).
- [MiG 29](https://sketchfab.com/3d-models/mig-29-e1469973864543dfa85d177c160df348) by [Uxman](https://sketchfab.com/Usman1684), licensed under [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/).
- [Bell UH-1 Iroquois (Huey)](https://sketchfab.com/3d-models/bell-uh-1-iroquois-huey-f3ca0e7bfcd5479d900e76438be0d76f) by [helijah](https://sketchfab.com/helijah), under the [Sketchfab Standard license](https://sketchfab.com/licenses).
