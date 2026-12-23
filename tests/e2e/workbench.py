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
            shot(p, "import", full=False)
            # One click: import → statistics → AI interpretation → conclusion.
            button(p, "가져와서 바로 분석").click()
            expect(p.locator(".stepper")).to_be_visible()
            shot(p, "running", full=False)

            nav = lambda: p.get_by_role("button", name="결론과 향후 계획").first.click()
            tab = lambda name: p.get_by_role("tab", name=name).click()
            expect(p.locator(".conclusion .headline")).to_be_visible(timeout=60000)
            expect(p.locator(".stepper li.done")).to_have_count(4, timeout=180000)
            if p.locator(".stepper li.skipped").count() == 0:
                text = p.locator(".wbBrief .meaning").inner_text()
                assert text and not any(c.isdigit() for c in text), text
            expect(p.locator(".segmented [aria-pressed=true]")).to_have_text("R")
            shot(p, "conclusion", full=False)

            # The executive report opens in the app.
            p.locator(".headline").get_by_role("button", name="보고서 보기").click()
            frame = p.frame_locator(".execDialog iframe")
            for part in ["핵심 요약", "주요 지표", "강점·약점·기회·위험 분석", "실행 로드맵", "데이터 신뢰도", "분석 방법과 용어", "R 재현 스크립트"]:
                expect(frame.locator("h2", has_text=part)).to_be_visible()
            expect(frame.locator(".chart svg")).to_have_count(2)
            expect(frame.locator(".cover h1")).to_have_text("<b>진단</b> 시험")
            assert frame.locator("thead th", has_text="담당").count() == 1
            p.wait_for_timeout(300)
            p.screenshot(path=OUT / "workbench-report.png")
            with p.expect_download() as saved:
                p.locator(".execDialog").get_by_role("button", name="HTML 저장").click()
            doc = saved.value.path().read_text(encoding="utf-8")
            assert "<b>진단</b>" not in doc and "&lt;b&gt;진단&lt;/b&gt;" in doc and "<script" not in doc
            p.locator(".execDialog").get_by_role("button", name="닫기").click()

            # Plain-language conclusion is the first view.
            head = p.locator(".conclusion .headline p").inner_text()
            assert "늘었습니다" in head and "다만" in head, head
            strengths = p.locator(".kind.strength").inner_text()
            assert "‘매출’이 최근" in strengths and "‘서울’의 ‘매출’이 가장 좋습니다" in strengths, strengths
            assert "‘대전’의 ‘매출’이 가장 뒤처집니다" in p.locator(".kind.weakness").inner_text()
            assert "많을수록 ‘매출’도 좋아집니다" in p.locator(".kind.opportunity").inner_text()
            for when in ["이번 주", "이번 달", "다음 분기", "정기 점검"]:
                expect(p.locator(".actionPlan")).to_contain_text(when)
            expect(p.locator(".actionPlan")).to_contain_text("전체 평균 485")
            # Saying lower is better for sales turns its growth into a weakness, and it is remembered.
            p.get_by_label("매출 판단 기준").select_option("down")
            expect(p.locator(".kind.weakness")).to_contain_text("‘매출’이 최근")
            p.get_by_role("button", name="데이터 편집").first.click()
            expect(p.locator(".gridLayout")).to_be_visible()
            nav()
            button(p, "분석 시작").click()
            expect(p.get_by_label("매출 판단 기준")).to_have_value("down", timeout=60000)
            p.get_by_label("매출 판단 기준").select_option("up")
            expect(p.locator(".kind.strength")).to_contain_text("‘매출’이 최근")

            # Expert views stay available.
            tab("데이터 점검")
            expect(p.locator(".wbFindings .finding").first).to_be_visible()
            found = p.locator(".wbFindings").inner_text()
            for text in ["형식이 맞지 않는 값", "완전히 같은 행", "강한 선형 관계", "평균 차이가 뚜렷함", "후반 평균"]:
                assert text in found, text
            for phase in ["1단계", "2단계", "3단계", "4단계"]:
                expect(p.locator(".wbPlan")).to_contain_text(phase)
            p.locator(".wbPlan .phase li input").first.check()
            expect(p.locator(".wbPlan .phase li.done")).to_have_count(1)
            tab("분석 작업대")
            expect(p.locator(".consolePane .source").first).to_contain_text("R 4")
            assert p.locator(".console .entry").count() >= 7
            expect(p.locator(".scriptPane .code")).to_contain_text("read.csv")
            p.get_by_role("tab", name="Python").click()
            expect(p.locator(".scriptPane .code")).to_contain_text("pd.read_csv")
            p.locator(".console .entry").nth(1).click()
            expect(p.locator(".plotPane .plotSvg")).to_be_visible()

            # Python engine gives the same conclusion.
            p.locator(".segmented button", has_text="Python").click()
            button(p, "다시 분석").click()
            expect(p.locator(".conclusion .headline p")).to_have_text(head, timeout=60000)
            tab("분석 작업대")
            expect(p.locator(".consolePane .source").first).to_contain_text("Python")
            tab("결론과 계획")


            p.locator(".toolbar, .wbToolbar").get_by_role("button", name="보고서 보기").click()
            with p.expect_download() as report:
                p.locator(".execDialog").get_by_role("button", name="HTML 저장").click()
            html = report.value.path().read_text(encoding="utf-8")
            assert "<b>진단</b>" not in html and "&lt;b&gt;진단&lt;/b&gt;" in html
            assert "<script" not in html and "실행 로드맵" in html and "aov(" in html and "매출=높을수록 좋음" in html
            assert "‘대전’의 ‘매출’이 가장 뒤처집니다" in html
            p.locator(".execDialog").get_by_role("button", name="닫기").click()

            for w, h in SIZES:
                p.set_viewport_size({"width": w, "height": h})
                for lang in ["ko", "en"]:
                    if p.locator("html").get_attribute("lang") != lang:
                        p.locator('button[title="한국어 / English"]').click()
                    for theme in ["light", "dark"]:
                        if p.locator("html").get_attribute("data-theme") != theme:
                            p.locator(f'[data-theme-choice="{theme}"]').click()
                        expect(p.locator(".conclusion .swot")).to_be_visible()
                        shot(p, f"{w}-{lang}-{theme}")
                        if w in (390, 1366) and theme == "light":
                            p.locator(".viewTabs button").nth(1).click()
                            shot(p, f"check-{w}-{lang}")
                            p.locator(".viewTabs button").nth(2).click()
                            shot(p, f"bench-{w}-{lang}")
                            p.locator(".viewTabs button").nth(0).click()
            p.set_viewport_size({"width": 1366, "height": 768})
            if p.locator("html").get_attribute("lang") != "ko":
                p.locator('button[title="한국어 / English"]').click()

            # A finding opens the analysis page with the suggested method.
            tab("데이터 점검")
            p.locator(".finding", has_text="평균 차이가 뚜렷함").get_by_role("button", name="분석 열기").click()
            expect(p.locator(".controls")).to_be_visible()
            nav()
            expect(p.locator(".wbEmpty")).to_be_visible()
        b.close()
    assert not errors, errors
    print("workbench browser check passed")


if __name__ == "__main__":
    main()
