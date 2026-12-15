# Doodle Derby locomotion lab

Run from the repository root with Node.js 22.12 or later. Results below used Node.js 26.0.0 on macOS. Floating point results may vary between runtimes. The benchmark scripts write machine-readable JSON to standard output. The longer searches also print summaries to standard error.

```sh
node build.mjs
node benchmarks/physics.mjs
node benchmarks/locomotion.mjs > /tmp/locomotion.json
node benchmarks/evaluate.mjs > /tmp/evaluation.json
node benchmarks/archive.mjs
node benchmarks/lab.mjs
open public/lab.html
```

The standalone lab runs offline. Select **Legacy spring order** and **V2 spring order** with Nacho to compare the same controller on two solvers. Try a custom drawing with **Best of 24 random controllers**. Click an archive cell to replay the winning design, then pick any retained ancestor.

## Physics

The v1 solver updates each endpoint immediately. Each subsequent damper can see partially updated velocities. V2 accumulates impulses from a shared state in canonical edge order, then applies them together. Each muscle retains its original weight pair. Search uses canonical order and converts the result back to drawing order. V2 uses semi-implicit Euler at 240 Hz, increasing to 360 or 480 Hz for high-degree nodes. For ground contact it estimates the fraction of the step remaining after impact and applies the corrected tangential velocity during that fraction. The initial frame now precedes the first update. Playback stays at 30 Hz.

`frozen.json` contains the three presets and nine selected generated bodies from the launch experiments. Each body has five controllers trained on Meadow with v1 at revision `e7bb8fd`, using 30 generations and seeds 17, 33, 67, 111 and 205. These are fixed regression examples, not a representative sample of player drawings. Each trial measures horizontal center-of-mass displacement over three seconds, normalized by the longest side of the starting bounding box. No retraining occurs between paired replays.

| Course | V1 at 120 Hz | V1 at 240 Hz | V2 at 240 Hz | V2 worst |
| --- | ---: | ---: | ---: | ---: |
| Meadow | 0.312 | 0.222 | 0.046 | 1.849 |
| Hills | 0.163 | 0.210 | 0.043 | 1.775 |
| Hurdles | 0.200 | 0.199 | 0.065 | 1.554 |

Each entry is the median absolute change in body lengths when doubling the listed solver rate, except the last column, which gives the largest absolute change. Across 180 trials the number changing by more than 10% went from 124 at the old default to 59 at the new default. Near-zero scores make percentages volatile. Hurdles accounted for 28 of the remaining 59. The solver still has contact sensitivity. These checks measure convergence, not agreement with physical experiments.

Reversing spring order and endpoint orientation while remapping weights produced identical v2 frames in all 180 cases. The suite checks the search permutation separately, original v1 score agreement, a passive body, a 24-joint hub at extreme activation, finite positions, sampled floor penetration, recorded displacement, and server replay of all 30 built-in ghosts.

Game submissions use the server's solver settings. Unversioned saved bodies and old invite IDs retain v1 behavior. Newly drawn racers use v2 unless challenging a legacy rival. Course records, house IDs and board categories are versioned. Replays already downloaded as HTML contain the original frames.

## Locomotion

The three searches each evaluate 720 candidates per shape and seed on Meadow. Random search samples fresh weights in [-1, 1]. Evolution can mutate outside that range. Reflex adds three shared coefficients for contact, mean vertical velocity and fractional stretch. The controller is frozen before the eight environments run.

| Mean distance | Random | Rhythm | Reflex |
| --- | ---: | ---: | ---: |
| Meadow | 1.504 | 3.934 | 4.197 |
| Hills | 0.865 | 1.666 | 1.750 |
| Hurdles | 0.676 | 1.664 | 1.863 |
| Hills shifted by 12 units and 20% taller | 0.566 | 0.898 | 1.227 |
| Friction 0.28 | 0.675 | 1.195 | 1.057 |
| Gravity multiplied by 1.5 | 0.700 | 1.748 | 1.094 |
| Horizontal velocity change of -180 at one second | 0.772 | 2.197 | 2.419 |
| First muscle disabled, spring retained | 0.324 | 0.721 | 0.703 |

Reflex beat rhythm on mean distance over all environments in 32 of 60 paired runs. It remains experimental. The report includes per-run distance, displacement during the final second, fraction of steps without contact and positive actuator work per joint. Work integrates positive active spring power. It is a simulation proxy. Recovery is the difference between final-second displacement with and without the push. Failures count controllers with any nonpositive result.

## Shared controller and body evolution

[Controller specification and limitations](MODEL.md) · [Dataset description](DATA.md)

A first pilot trained on chains and trees moved forward in 29 of 96 loop trials. The supplied revision adds spatial phase features and loop examples, expands training, and uses a fresh split. Several variables changed together. The trials do not isolate the effect of each change.

The new model got one attempt per held-out drawing and track. It averaged 0.181 lengths versus 0.847 for the best of 24 random controllers. It won 24 of 192 pairings. Removing neighbor messages reduced mean travel to 0.093. This is a research baseline. The shared model stays outside ranked play.

`archive.mjs` starts from a three-joint body and the shared weights. It tries 1,800 designs with seed 741, changing limb count, joint location and controller weights. MAP-Elites keeps the greatest Meadow distance per cell, grouped by joint count and airborne fraction in 20-point intervals. The run filled 34 of 50 cells. Its highest score was 6.503. The displayed lineage retains accepted designs, including intermediate ancestors. This run does not measure generalization.

To retrain and replace the local model and synthetic splits, then rebuild the archive and export portable files, run

```sh
node benchmarks/train.mjs
node benchmarks/evaluate.mjs
node benchmarks/archive.mjs
node benchmarks/lab.mjs
node benchmarks/package.mjs /tmp/derby-release
```

The release folder contains separate model and dataset directories with documentation and a standalone inference example. These commands do not upload anything.
