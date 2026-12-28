from kawatt.domain.rules import Baseline, baseline, is_high, is_running


def test_no_baseline_before_96_slots():
    assert baseline([10.0] * 95) is None
    assert is_high(99.0, None) is False


def test_constant_power_uses_only_the_ratio():
    b = baseline([10.0] * 96)
    assert b == Baseline(median=10.0, upper=11.5)
    assert not is_high(11.5, b)
    assert is_high(11.51, b)


def test_only_last_480_slots_count():
    assert baseline([100.0] * 50 + [10.0] * 480).median == 10.0


def test_noisy_machine_needs_more_than_15_percent():
    b = baseline([8.0, 12.0] * 48)
    assert b.median == 10.0
    assert round(b.upper, 4) == 18.8956


def test_running_means_above_the_on_threshold():
    assert is_running(1.01, 1.0)
    assert not is_running(1.0, 1.0)
