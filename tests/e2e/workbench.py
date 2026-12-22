"""Analysis workbench in a real browser: loopback server, temporary DB, synthetic data."""

from tempfile import TemporaryDirectory
import sys
from playwright.sync_api import sync_playwright, expect
from tests.e2e.browser import OUT, server, button
from tests.integration.test_diagnosis import sample_csv

SIZES = [(390, 844), (960, 720), (1366, 768), (1920, 1080)]


def shot(p, name, full=True):
    p.wait_for_timeout(250)
    p.screenshot(path=OUT / f"workbench-{name}.png", full_page=full)
    assert p.evaluate("document.documentElement.scrollWidth<=innerWidth+1"), name


def main():
    brief = "--brief" in sys.argv
    with TemporaryDirectory() as folder, sync_playwright() as pw:
        b = pw.chromium.launch()
        p = b.new_page(viewport={"width": 1366, "height": 768}, accept_downloads=True)
        p.set_default_timeout(20000)
        errors = []
        p.on("pageerror", lambda e: errors.append(str(e)))
        p.on("console", lambda m: errors.append(m.text[:200]) if m.type == "error" else None)
        p.route("**/*", lambda r: r.continue_() if r.request.url.startswith("http://127.0.0.1:") else r.abort())
        with server(folder) as url:
            p.goto(url)
            if p.locator("html").get_attribute("lang") != "ko":
                p.locator('button[title="한국어 / English"]').click()
            button(p, "새 프로젝트").first.click()
            p.locator("dialog input").first.fill("<b>진단</b> 시험")
            p.locator("dialog button.primary").click()
            expect(p.locator(".content.import")).to_be_visible()
            p.locator(".content.import input[type=file]").first.set_input_files(
                dict(name="sales.csv", mimeType="text/csv", buffer=sample_csv())
            )
            expect(p.locator(".importPanel")).to_contain_text("방문자")
            button(p, "가져오기 확정").click()
            expect(p.locator(".gridLayout")).to_be_visible()

            p.get_by_role("button", name="분석 워크벤치").first.click()
            expect(p.locator(".wbEmpty")).to_be_visible()
            shot(p, "empty")
            expect(p.locator(".segmented [aria-pressed=true]")).to_have_text("R")
            button(p, "종합 진단 실행").click()
            expect(p.locator(".wbFindings .finding").first).to_be_visible(timeout=60000)
            found = p.locator(".wbFindings").inner_text()
            for text in ["형식이 맞지 않는 값", "완전히 같은 행", "강한 선형 관계", "평균 차이가 뚜렷함", "후반 평균"]:
                assert text in found, text
            expect(p.locator(".consolePane .source").first).to_contain_text("R 4")
            assert p.locator(".console .entry").count() >= 6
            expect(p.locator(".scriptPane .code")).to_contain_text("read.csv")
            p.get_by_role("tab", name="Python").click()
            expect(p.locator(".scriptPane .code")).to_contain_text("pd.read_csv")
            # Each console entry drives the plot pane.
            p.locator(".console .entry").nth(1).click()
            expect(p.locator(".plotPane .plotSvg")).to_be_visible()
            for phase in ["1단계", "2단계", "3단계", "4단계"]:
                expect(p.locator(".wbPlan")).to_contain_text(phase)
            first = p.locator(".wbPlan .phase li input").first
            first.check()
            expect(p.locator(".wbPlan .phase li.done")).to_have_count(1)

            # Python engine gives the same findings.
            p.locator(".segmented button", has_text="Python").click()
            button(p, "다시 진단").click()
            expect(p.locator(".consolePane .source").first).to_contain_text("Python", timeout=60000)
            assert p.locator(".wbFindings").inner_text().count("강한 선형 관계") == found.count("강한 선형 관계")

            if brief:
                button(p, "요약 만들기").click()
                expect(p.locator(".wbBrief .meaning")).to_be_visible(timeout=180000)
                text = p.locator(".wbBrief .meaning").inner_text()
                assert not any(c.isdigit() for c in text), text

            with p.expect_download() as report:
                button(p, "보고서 HTML").click()
            html = report.value.path().read_text(encoding="utf-8")
            assert "<b>진단</b>" not in html and "&lt;b&gt;진단&lt;/b&gt;" in html
            assert "<script" not in html and "핵심 진단과 해결점" in html and "aov(" in html

            for w, h in SIZES:
                p.set_viewport_size({"width": w, "height": h})
                for lang in ["ko", "en"]:
                    if p.locator("html").get_attribute("lang") != lang:
                        p.locator('button[title="한국어 / English"]').click()
                    for theme in ["light", "dark"]:
                        if p.locator("html").get_attribute("data-theme") != theme:
                            p.locator("header.top button").last.click()
                        expect(p.locator(".wbFindings")).to_be_visible()
                        shot(p, f"{w}-{lang}-{theme}")
            p.set_viewport_size({"width": 1366, "height": 768})
            if p.locator("html").get_attribute("lang") != "ko":
                p.locator('button[title="한국어 / English"]').click()

            # A plan step opens the analysis page with the suggested method.
            p.locator(".finding", has_text="평균 차이가 뚜렷함").get_by_role("button", name="분석 열기").click()
            expect(p.locator(".controls")).to_be_visible()
            p.get_by_role("button", name="분석 워크벤치").first.click()
            expect(p.locator(".wbEmpty")).to_be_visible()
        b.close()
    assert not errors, errors
    print("workbench browser check passed")


if __name__ == "__main__":
    main()
