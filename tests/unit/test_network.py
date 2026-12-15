import pytest

from apps.backend import data, network


@pytest.mark.parametrize(
    ("header", "direction", "unit"),
    [
        ("수신 트래픽 (Mbps)", "rx", "Mbps"),
        ("송신 전송률 [Gbps]", "tx", "Gbps"),
        ("Traffic In (Kbit/s)", "rx", "Kbps"),
        ("Traffic Out (Mbit/s)", "tx", "Mbps"),
        ("RX_bps", "rx", "bps"),
        ("TX (MB/s)", "tx", "MB/s"),
        ("Bits received", "rx", ""),
        ("Bits sent", "tx", ""),
        ("Inbound", "rx", ""),
        ("Outbound (kbps)", "tx", "Kbps"),
    ],
)
def test_rate_hints(header, direction, unit):
    hints = network.suggest(data.profile({"cols": [header], "rows": [["12"], ["8"]]}))
    assert hints["detected"]
    assert hints["mapping"][direction] == 0
    assert hints["mapping"][direction + "Unit"] == unit


def test_ambiguous_and_unsafe_headers():
    cols = [
        "RX (Mbps)",
        "RX (Gbps)",
        "TX",
        "ifHCInOctets",
        "TX bytes",
        "RX (%)",
        "송신 누적량",
        "수신 패킷",
        "TX (GB/s)",
        "RX latency (ms)",
        "RX (bps / Mbps)",
    ]
    table = {"cols": cols, "rows": [["1"] * len(cols)]}
    hints = network.suggest(data.profile(table))
    assert hints["ambiguous"] == ["rx"]
    assert hints["mapping"] == {
        "rx": -1,
        "tx": 2,
        "time": -1,
        "rxUnit": "",
        "txUnit": "",
    }
    for i in range(3, len(cols)):
        assert i in hints["blocked"]
        with pytest.raises(ValueError, match="network"):
            network.validate(table, network.Mapping(rx=i, rxUnit="Mbps"))


def test_plain_table():
    cols = ["날짜", "매출", "Invoice", "Check In", "min", "In stock", "Interface"]
    hints = network.suggest(data.profile({"cols": cols, "rows": [["1"] * len(cols)]}))
    assert not hints["detected"]


@pytest.mark.parametrize(
    ("value", "reason"),
    [("-1", "positive"), ("invalid", "numeric"), ("NaN", "numeric")],
)
def test_bad_value_beyond_preview(value, reason):
    table = {"cols": ["RX"], "rows": [["1"]] * 6 + [[value]]}
    with pytest.raises(ValueError, match=reason):
        network.validate(table, network.Mapping(rx=0, rxUnit="Mbps"))
