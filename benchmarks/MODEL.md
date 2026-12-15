---
datasets:
  - harsheetsingh35/doodle-derby-bodies
tags:
  - graph-neural-network
  - evolutionary-computation
  - javascript
---

# Doodle Derby shared controller

Experimental 58-parameter controller for simulated spring bodies in Doodle Derby physics v2. One network produces actions for a variable number of joints and springs. The inputs are points and edges in a normalized 2D coordinate system. This model has no physical robot validation.

[Training code and benchmarks](https://github.com/harsheet35/doodle-derby/tree/physics-v2/benchmarks) · [Dataset](https://huggingface.co/datasets/harsheetsingh35/doodle-derby-bodies)

## Run a single trial

Use Node.js 22.12 or later in the model directory. Save the following as `run.mjs` and run `node run.mjs`.

```js
import { generations, normalized } from "./generated-engine.mjs";
import { controller } from "./graph.mjs";
import model from "./model.json" with { type: "json" };
const points = normalized([{x:0,y:90},{x:30,y:0},{x:120,y:80}]);
const trial = generations({
  points, edges: [[0,1],[1,2]], physics:model.physics,
  course:"meadow", policy:controller(), replay:model.weights
}).next().value;
console.log(trial.score / 130);
```

## Training

A four-channel node encoder uses phase, relative position, velocity, ground clearance, contact and terrain ahead. Each edge combines endpoint features with the mean of neighboring features, stretch and spatial phase terms. Control runs at 30 Hz. An evolutionary search with seed 9317 scored 24 candidates per generation on a common batch of 12 training examples. Every fourth generation the batch winner ran on all 24 validation shapes and three tracks. The best mean inverse hyperbolic sine of distance selected generation 84 of 120.

## Evaluation

The fixed controller traveled forward in 121 of 192 simulations on 64 held-out synthetic drawings across three courses. Mean displacement was 0.181 body lengths. Removing neighbor features at inference reduced mean displacement to 0.093. Selecting the best of 24 random rhythmic controllers per drawing and course reached 0.847. The network won 24 of 192 matchups against that baseline. It struggled especially with closed loops. These comparisons have different inference budgets. Results cover a single training seed and a procedural data distribution.
