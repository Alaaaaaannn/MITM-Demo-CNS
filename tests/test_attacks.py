"""End-to-end attack scenarios over real TCP sockets (Alice <-> Mallory <-> Bob)."""

import pytest

from securechat.scenarios import SCENARIOS, run_scenario


@pytest.mark.parametrize("scenario", SCENARIOS, ids=lambda s: f"s{s.number}-{s.mode}-{s.attack}")
def test_scenario_behaves_as_expected(scenario, tmp_path):
    passed, outcome = run_scenario(scenario, tmp_path, echo=False)
    assert passed, f"{scenario.title}: {outcome}"
