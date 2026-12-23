"""Use a real loopback server, temporary DB, and generated test fixtures."""

from contextlib import contextmanager
from tempfile import TemporaryDirectory
import time
import threading
import secrets
import socket
import uvicorn
from playwright.sync_api import sync_playwright, expect
from apps.backend.main import create, ROOT
from apps.backend.data import export
import io
from openpyxl import load_workbook

OUT = ROOT / "artifacts/screens"
OUT.mkdir(exist_ok=True, parents=True)


@contextmanager
def server(folder):
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
        key = secrets.token_urlsafe(28)
        app = create(folder, port, key)
        instance = uvicorn.Server(
            uvicorn.Config(
                app, host="127.0.0.1", port=port, log_level="error", access_log=False
            )
        )
        thread = threading.Thread(
            target=instance.run, kwargs={"sockets": [sock]}, daemon=True
        )
        thread.start()
        for i in range(120):
            if instance.started:
                break
            time.sleep(0.05)
        assert instance.started
        try:
            yield f"http://127.0.0.1:{port}/#access={key}"
        finally:
            instance.should_exit = True
            thread.join(5)


def snap(p, name):
    p.wait_for_timeout(220)
    p.screenshot(path=OUT / (name + ".png"))
    assert p.evaluate("document.documentElement.scrollWidth<=innerWidth+1"), name


def button(p, name):
    return p.get_by_role("button", name=name, exact=True).first


def check_operations(page):
    panel = page.locator(".linkComparison")
    panel.locator(":scope > summary").click()
    button(panel, "합성 예제 3회선 · 2개월 불러오기").click()
    expect(panel.locator(".linkFile")).to_have_count(6)
    button(panel, "월별 재분석").click()
    create = panel.locator(".resultHeader .reportButton")
    expect(create).to_be_visible(timeout=90000)
    create.click()
    report = page.locator(".reportDialog[open]")
    preview = report.locator(".reportSheet")
    expect(preview.locator(".operations section")).to_have_count(6)
    expect(preview).not_to_contain_text("순편익")
    button(report, "경영진 요약").click()
    offer = report.locator(".reportSettings").first
    offer.locator("summary").click()
    button(offer, "가상 견적 3개로 연습").click()
    rate = offer.locator(".quoteRow").first.locator("input").nth(1)
    rate.fill("0")
    expect(button(report, "HTML 저장")).to_be_disabled()
    rate.fill("2000")
    offer.locator("summary").click()
    expect(preview.locator("article")).to_have_count(1)
    expect(preview).to_contain_text("+1,086,000")
    expect(preview.locator(".bestQuote")).to_contain_text("C")
    button(report, "엔지니어 상세").click()
    expect(preview).not_to_contain_text("1,086,000")
    button(report, "경영진 요약").click()
    expect(preview).to_contain_text("+1,086,000")
    with page.expect_download() as event:
        button(report, "HTML 저장").click()
    summary = event.value.path().read_text(encoding="utf-8")
    assert "544 Mbps" in summary and "2026-01" not in summary and "+1,086,000" in summary and "월별 운영 상세" not in summary
    assert "<script" not in summary and "default-src 'none'" in summary
    page.keyboard.press("Escape")
    expect(report).to_have_count(0)
    expect(create).to_be_focused()
    for width, height in [(960, 720), (1280, 720), (1920, 1080), (2560, 1440)]:
        page.set_viewport_size({"width": width, "height": height})
        for lang in ["en", "ko"]:
            if page.locator("html").get_attribute("lang") != lang:
                page.locator('button[title="한국어 / English"]').click()
            for theme in ["dark", "light"]:
                if page.locator("html").get_attribute("data-theme") != theme:
                    page.locator(f'[data-theme-choice="{theme}"]').click()
                create.click()
                expect(preview).to_contain_text("43.5%")
                expect(preview.locator("article")).to_have_count(1)
                snap(page, f"operations-{width}-{lang}-{theme}")
                page.keyboard.press("Escape")
                expect(report).to_have_count(0)
    button(panel, "비교 초기화").click()
    expect(report).to_have_count(0)
    panel.locator(":scope > summary").click()
    page.set_viewport_size({"width": 1280, "height": 720})


def main():
    with TemporaryDirectory() as folder, sync_playwright() as pw:
        b = pw.chromium.launch()
        p = b.new_page(viewport={"width": 1280, "height": 720}, accept_downloads=True)
        p.set_default_timeout(4500)
        errors = []
        p.on("pageerror", lambda e: errors.append(str(e)))
        p.on("console", lambda m: print(m.text[:160]) if m.type == "error" else None)
        p.on("dialog", lambda d: d.accept())
        p.route(
            "**/*",
            lambda r: (
                r.continue_()
                if r.request.url.startswith("http://127.0.0.1:")
                else r.abort()
            ),
        )
        try:
            with server(folder) as url:
                p.goto(url)
                expect(p.locator(".drop")).to_be_visible()
                snap(p, "home")
                check_operations(p)
                plans = p.locator(".contracts:not(.lineReview):not(.linkComparison)")
                plans.locator("summary").click()
                expect(plans).to_contain_text("+5,500원")
                plans.locator("select").first.select_option("static")
                expect(plans).to_contain_text("+16,500원")
                plans.locator("select").last.select_option("0")
                expect(plans.locator(".trafficStats strong")).to_have_count(2)
                plans.locator("select").first.select_option("office")
                plans.locator("select").last.select_option("36")
                plans.locator("input").last.fill("33000")
                expect(plans).to_contain_text("+99,000원")
                with p.expect_download() as comparison:
                    button(plans, "비교표 CSV").click()
                assert "231000" in comparison.value.path().read_text(
                    encoding="utf-8-sig"
                )
                plans.locator("summary").click()
                for i, ext in enumerate(["csv", "xlsx"]):
                    if i:
                        button(p, "홈").click()
                    button(p, "새 프로젝트").first.click()
                    p.locator("dialog input").first.fill("한글 시험 " + str(i))
                    p.locator("dialog button.primary").click()
                    expect(p.locator(".content.import")).to_be_visible()
                    rows = [
                        ["측정", "장소"],
                        ["1", "서울"],
                        ["", "대구"],
                        ["3", "부산"],
                    ]
                    raw = (
                        "\r\n".join(",".join(row) for row in rows).encode("cp949")
                        if not i
                        else export(rows, "xlsx")
                    )
                    p.locator("input[type=file]").set_input_files(
                        dict(
                            name="지연." + ext,
                            mimeType="application/octet-stream",
                            buffer=raw,
                        )
                    )
                    expect(p.locator(".importPanel")).to_contain_text("서울")
                    snap(p, "import-" + ext)
                    button(p, "가져오기 확정").click()
                    field = p.locator('[aria-label="측정 1"]')
                    expect(field).to_have_value("1")
                    # Hold the final project refresh after the updated row is visible.
                    pending = []
                    p.route("**/api/projects", lambda route: pending.append(route), times=1)
                    field.fill("7")
                    field.press("Enter")
                    expect(field).to_have_value("7")
                    expect(p.locator(".gridLayout")).to_have_attribute("inert", "")
                    until = time.monotonic() + 5
                    while not pending and time.monotonic() < until:
                        p.wait_for_timeout(20)
                    assert pending, "Expected a project refresh after saving the cell"
                    pending.pop().continue_()
                    expect(p.locator(".gridLayout")).to_have_attribute("aria-busy", "false")
                    button(p, "평균으로 채우기").click()
                    expect(p.locator('[aria-label="측정 2"]')).to_have_value("5.0")
                    snap(p, "grid")
                    button(p, "분석하기").click()
                    expect(p.locator(".controls .seg .on")).to_have_text("R")
                    button(p, "분석 실행").click()
                    expect(p.locator(".result > .explain")).to_contain_text("평균은 5")
                    expect(p.locator("canvas").first).to_be_visible()
                    snap(p, "result-" + ext)
                    button(p, "보고서 만들기").click()
                    stats = p.locator(".reportDialog[open]")
                    expect(stats.locator(".reportSheet")).to_contain_text("평균은 5")
                    with p.expect_download() as report:
                        button(stats, "HTML 저장").click()
                    html = report.value.path().read_text(encoding="utf-8")
                    assert "평균은 5" in html and "<input" not in html and "<script" not in html
                    button(stats, "결과로 돌아가기").click()
            with server(folder) as url:
                p.goto(url)
                p.locator(".projectLink").first.click()
                button(p, "작업 이력").click()
                p.locator(".entry").first.click()
                expect(p.locator(".result > .explain")).to_contain_text("평균은 5")
                with p.expect_download() as info:
                    button(p, "XLSX").click()
                assert ("mean", 5) in [
                    row[:2]
                    for row in load_workbook(
                        io.BytesIO(info.value.path().read_bytes())
                    ).active.values
                ]
                button(p, "홈").click()
                p.locator(".sample").first.click()
                button(p, "분석 실행").click()
                expect(p.locator(".result > .explain")).to_contain_text("Mbps")
                expect(p.locator("canvas").first).to_be_visible()
                panel = p.locator(".trafficReview")
                expect(panel.locator(".trafficStats strong").first).to_have_text("3")
                button(panel, "송신").click()
                expect(panel.locator(".trafficStats strong").first).to_have_text("0")
                button(panel, "수신").click()
                button(panel, "주별").click()
                expect(panel).to_contain_text("2026-W20")
                button(panel, "월별").click()
                expect(panel).to_contain_text("2026-05")
                plans.locator("summary").click()
                expect(plans).to_contain_text("771.725 Mbps")
                plans.locator("summary").click()
                review = p.locator(".reportDialog[open]")
                button(p, "보고서 만들기").click()
                sheet = review.locator(".reportSheet")
                expect(sheet.locator(".investment")).to_have_count(1)
                expect(sheet).to_contain_text("견적 미입력")
                quotes = review.locator(".reportSettings").first
                quotes.locator("summary").click()
                button(quotes, "가상 견적 3개로 연습").click()
                quotes.locator("summary").click()
                assumptions = review.locator(".reportSettings").last
                assumptions.locator("summary").click()
                assumptions.locator("input").first.fill("150")
                expect(button(review, "HTML 저장")).to_be_disabled()
                assumptions.locator("input").first.fill("15")
                assumptions.locator("input").nth(2).fill("500")
                expect(sheet).to_contain_text("+552,000")
                expect(sheet).not_to_contain_text("271.725 부족")
                with p.expect_download() as report:
                    button(review, "HTML 저장").click()
                doc = report.value.path().read_text(encoding="utf-8")
                assert "38,000원 절감" in doc and "+552,000" in doc and "가상 견적" in doc
                assert "5. 장애 상황별 수용 가능 용량" not in doc
                button(review, "엔지니어 상세").click()
                expect(review.locator("section")).to_have_count(7)
                expect(sheet).to_contain_text("271.725 부족")
                expect(sheet).not_to_contain_text("552,000")
                button(review, "결과로 돌아가기").click()
                expect(plans).to_have_count(1)
                expect(panel).to_have_count(1)
                button(p, "내보내기").click()
                button(p.locator("dialog[open]"), "보고서 만들기").click()
                expect(button(review, "엔지니어 상세")).to_have_attribute("aria-pressed", "true")
                expect(review).to_contain_text("271.725 부족")
                expect(review.locator("section")).to_have_count(7)
                with p.expect_download() as report:
                    button(review, "HTML 저장").click()
                detailed=report.value.path().read_text(encoding="utf-8")
                assert "7. 증설 외 운영 개선 대안" in detailed and "6. 증설 전 선행 검토 사항" in detailed
                assert "552,000" not in detailed and "최장 구간" in detailed
                button(review, "스마트 AI로 분석").click()
                smart = p.locator(".content.smart")
                expect(smart.locator(".smartEvidence")).to_contain_text("핵심 발견")
                with p.expect_download() as notes:
                    button(smart, "분석 메모 저장 · TXT").click()
                text = notes.value.path().read_text(encoding="utf-8-sig")
                assert "엔지니어 상세" in text and "552,000" not in text
                button(smart, "이전 화면").click()
                button(p, "보고서 만들기").click()
                expect(sheet).to_contain_text("271.725 부족")
                review.locator("summary").click()
                button(review, "가정 초기화").click()
                expect(review.locator("input").first).to_have_value("")
                button(review, "결과로 돌아가기").click()
                snap(p, "network")
                for w, h in [(960, 720), (1280, 720), (1920, 1080), (2560, 1440)]:
                    p.set_viewport_size({"width": w, "height": h})
                    for lang in ["ko", "en"]:
                        if p.locator("html").get_attribute("lang") != lang:
                            p.locator('button[title="한국어 / English"]').click()
                        for theme in ["light", "dark"]:
                            if p.locator("html").get_attribute("data-theme") != theme:
                                p.locator(f'[data-theme-choice="{theme}"]').click()
                            key = f"{w}-{lang}-{theme}"
                            snap(p, "analysis-" + key)
                            expect(panel).to_be_visible()
                            p.locator(".resultHeader .reportButton").click()
                            review.screenshot(path=OUT / ("review-" + key + ".png"))
                            p.keyboard.press("Escape")
                            expect(review).to_have_count(0)
                            panel.screenshot(path=OUT / ("traffic-" + key + ".png"))
                            p.locator(".rail button.nav").first.click()
                            snap(p, "home-" + key)
                            p.locator(".projectLink").first.click()
                            expect(p.locator(".gridPane")).to_be_visible()
                            snap(p, "grid-" + key)
                            p.locator(
                                ".rail .group:nth-child(3) button.nav"
                            ).last.click()
                            p.locator(".entry").first.click()
                            expect(p.locator("canvas").first).to_be_visible()
                            print(key, flush=True)
                # Import both directions with different rate units, then switch the analysis.
                if p.locator("html").get_attribute("lang") != "ko":
                    p.locator('button[title="한국어 / English"]').click()
                button(p, "데이터 가져오기").click()
                p.locator("input[type=file]").set_input_files(
                    ROOT / "examples/datasets/network-rates.csv"
                )
                mapping = p.locator(".networkFields select")
                for i, value in enumerate(["1", "2", "Gbps", "3", "MB/s"]):
                    expect(mapping.nth(i)).to_have_value(value)
                mapping.nth(1).select_option("3")
                expect(button(p, "가져오기 확정")).to_be_disabled()
                mapping.nth(1).select_option("2")
                mapping.nth(2).select_option("")
                expect(button(p, "가져오기 확정")).to_be_disabled()
                mapping.nth(2).select_option("Gbps")
                for width, height in [
                    (960, 720),
                    (1280, 720),
                    (1920, 1080),
                    (2560, 1440),
                ]:
                    p.set_viewport_size({"width": width, "height": height})
                    for language in ["en", "ko"]:
                        if p.locator("html").get_attribute("lang") != language:
                            p.locator('button[title="한국어 / English"]').click()
                        for theme in ["light", "dark"]:
                            if p.locator("html").get_attribute("data-theme") != theme:
                                p.locator(f'[data-theme-choice="{theme}"]').click()
                            snap(p, f"rates-{width}-{language}-{theme}")
                button(p, "가져오기 확정").click()
                expect(p.locator(".gridPane")).to_be_visible()
                button(p, "분석하기").click()
                controls = p.locator(".controls select")
                for i, value in enumerate(["capacity", "2", "1", "Gbps"]):
                    expect(controls.nth(i)).to_have_value(value)
                controls.nth(1).select_option("3")
                expect(controls.nth(3)).to_have_value("MB/s")
                button(p, "분석 실행").click()
                expect(p.locator(".result > .explain")).to_contain_text("Mbps")

                button(p, "홈").click()
                button(p, "14일 트래픽 추세").click()
                button(p, "분석 실행").click()
                expect(panel.locator(".trafficStats strong").first).to_have_text("10")
                expect(panel).to_contain_text("15:00, 16:00")
                button(panel, "송신").click()
                expect(panel.locator(".trafficStats strong").first).to_have_text("4")

                # A running pre-upgrade server serves new assets but lacks the
                # network field and rejects unknown options, even null.
                def old_import(route):
                    if b'"network":' in route.request.post_data_buffer:
                        route.fulfill(status=400, json={"error": "format"})
                        return
                    response = route.fetch()
                    payload = response.json()
                    payload.pop("network", None)
                    route.fulfill(response=response, json=payload)

                p.route("**/api/projects/*/import", old_import)
                button(p, "데이터 가져오기").click()
                # Chromium omits file-backed bytes in intercepted multipart bodies.
                # Use an in-memory fixture so route.fetch forwards the complete CSV.
                sample = ROOT / "examples/datasets/network-rates.csv"
                p.locator("input[type=file]").set_input_files(
                    {"name": sample.name, "mimeType": "text/csv", "buffer": sample.read_bytes()}
                )
                expect(p.locator(".importPanel [role=status]")).to_contain_text(
                    "이전 버전"
                )
                expect(p.locator(".networkFields")).to_have_count(0)
                expect(p.locator(".importPanel tbody tr")).to_have_count(6)
                button(p, "가져오기 확정").click()
                expect(p.locator(".gridPane")).to_be_visible()
                button(p, "홈").click()
                p.locator(".sample").first.click()
                expect(p.locator(".controls")).to_be_visible()
                assert not errors, errors
        except Exception:
            p.screenshot(path=OUT / "failure.png")
            print(errors, p.locator("body").inner_text()[:290])
            raise
        finally:
            b.close()


if __name__ == "__main__":
    main()
