"""Tests for training, saving and reloading a correction model, on made-up data."""

from pathlib import Path

import numpy as np
from model import save, train
from sim.correction import load, predict


def test_a_saved_model_reloads_with_the_same_predictions(tmp_path: Path) -> None:
    rng = np.random.default_rng(0)
    features = rng.normal(size=(3000, 2)).astype(np.float32)
    wanted = np.column_stack([0.5 * features[:, 0], -0.2 * features[:, 1]])
    fit, check = (features[:2000], wanted[:2000]), (features[2000:], wanted[2000:])
    boosters, rmse = train(("a", "b"), fit, check, {"num_leaves": 15, "min_data_in_leaf": 50})
    assert rmse < 0.5 * np.sqrt((wanted**2).sum(axis=1).mean())
    save(boosters, tmp_path, "toy")
    np.testing.assert_array_equal(
        predict(boosters, features), predict(load(tmp_path, "toy"), features)
    )
