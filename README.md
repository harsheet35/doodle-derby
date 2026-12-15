# Doodle Derby

[Play in your browser](https://doodle-derby.baton-lfg.workers.dev/) · [Enter the daily challenge](https://doodle-derby.baton-lfg.workers.dev/?daily)

Draw a leg. Watch the first generation flop around. Give the same body 30 generations to learn a stride and race the result against a friend.

[![A new leg on a crab, followed by a race between generation 1 and generation 30](demo.gif)](https://doodle-derby.baton-lfg.workers.dev/)

## Research branch

[Experimental model](https://huggingface.co/harsheetsingh35/doodle-derby-controller) · [Synthetic dataset](https://huggingface.co/datasets/harsheetsingh35/doodle-derby-bodies)

[Run the locomotion lab and benchmarks](benchmarks/README.md) to compare spring solvers, test an experimental graph controller on your own drawing and replay evolved body designs. The public game still uses its original physics.

## What changes when you redraw a leg?

- **Body.** Each stroke adds joints and springs. Shape matching pulls the creature back toward its original drawing. Gravity, friction and slope contact determine how it moves.
- **Controller.** Each spring combines sine and cosine inputs with evolved weights. The controller has one shared frequency. No running animation is scripted.
- **Learning.** A browser worker tries 24 controllers per generation, retaining four survivors. Each trial settles for half a second and races for three. Distance is the average horizontal joint displacement divided by the longest side of the drawing’s bounding box.
- **Daily challenge.** Everyone gets the same course and random seed each UTC day. Use up to 12 joints. Each attempt stops at generation 30. The server retrains the submitted body from scratch with the day's seed. It ranks its own result.
- **Multiplayer.** Ghost links work for seven days. Keep the invite open to watch the first guest join within ten minutes. Both browsers replay the submitted controllers against a shared start time. Network delay can shift playback slightly.

## Leaderboards

Pick a silhouette to race a ghost. Each playground course includes five labeled house runners trained during the build. The daily board contains player submissions only. Its course rotates between Meadow, Hills and Hurdles at midnight UTC. Unlimited redraws are allowed.

Posting makes your chosen racer name, geometry and controller public. Copying a ghost link shares the run with anyone who has the link. Best scores use a random browser identity. Clearing storage creates another identity. The server replays playground controllers and accepts custom weights. Daily submissions use the server's own evolved weights.

## Run locally

Open `index.html` for offline play. Multiplayer needs Node.js and pnpm.

```sh
node build.mjs
./cf dev --ip 127.0.0.1 --port 8793
```

Open http://127.0.0.1:8793 in two browser profiles. Train a racer, copy a ghost link and open it in the second profile. Local links work on this machine only. Local scores stay local.

## Architecture

`engine.js` contains the solver, seeded search and daily schedule. `app.js` draws the race and runs evolution in a Web Worker. `online.js` handles invitations and leaderboard views. The build packages a standalone page, exports the same engine for server use and trains the house runners.

`server.js` routes requests to a SQLite-backed Cloudflare Durable Object. Daily verification runs on separate objects so a search won't block room admission. `verify.js` validates connectivity, size, controller bounds and challenge rules. Room admission checks and writes the guest seat synchronously.

Run `node build.mjs` after editing the client or engine. Use `./cf deploy --dry-run` to inspect the bundle. The wrapper isolates Wrangler under `~/.config/derby-home`. For your own deployment, update the Worker name and social preview URL, then check `./cf whoami` before deploying.
