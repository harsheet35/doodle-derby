---
size_categories:
  - n<1K
configs:
  - config_name: default
    data_files:
      - split: train
        path: train.jsonl
      - split: validation
        path: validation.jsonl
      - split: test
        path: test.jsonl
tags:
  - simulation
  - graphs
---

# Doodle Derby body graphs

[Generation code and benchmarks](https://github.com/harsheet35/doodle-derby/tree/physics-v2/benchmarks) · [Experimental controller](https://huggingface.co/harsheetsingh35/doodle-derby-controller)

184 synthetic bodies produced with a seeded JavaScript generator. The 96 training and 24 validation examples contain chains, branching trees and closed loops. The test split has 32 new loops and 32 hub constructions. A training tree can have hub topology. Test geometries are distinct, and these splits do not guarantee topology disjointness.

Each JSON line has a unique name, split, construction family, points and edges. Points are unit-mass joints with x and y coordinates. Positive y points downward. The longest side of the bounding box spans 130 simulation units. Each edge contains two zero-based node indices. Graphs have 3 to 10 joints. No user drawings, player names, uploaded runs or tracking data are included.

These examples support deterministic simulation. They have no target labels. Performance on user drawings or larger bodies may differ from these benchmarks.
