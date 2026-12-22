"""README gallery: key Data Studio scenes from synthetic data in a temporary store.

Run from the project root: python -m scripts.readme_gallery
Writes PNGs to docs/screenshots/readme/. Uses a loopback test server and a
temporary database; nothing from the user's own projects is opened.
"""

import base64
from pathlib import Path
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright, expect
from tests.e2e.browser import server, button
from tests.integration.test_diagnosis import sample_csv

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "docs/screenshots/readme"
NAME = "2026 상반기 지역별 매출"


def hero(b, conclusion: Path, report: Path):
    """Banner: title band with the conclusion screen and the report cover."""
    p = b.new_page(viewport={"width": 1600, "height": 760})
    uri = lambda f: "data:image/png;base64," + base64.b64encode(f.read_bytes()).decode()
    p.set_content(f"""<html><body style="margin:0;font-family:'Noto Sans CJK KR','Malgun Gothic',sans-serif">
<div style="width:1600px;height:760px;background:linear-gradient(135deg,#0d1b36 0%,#12284c 55%,#2f3f9e 100%);position:relative;overflow:hidden;color:#fff">
  <div style="position:absolute;left:80px;top:96px;width:520px">
    <div style="font-size:18px;letter-spacing:.18em;color:#9fb3dc;font-weight:700">LOCAL DATA ANALYSIS</div>
    <div style="font-size:64px;font-weight:800;letter-spacing:-.03em;margin:18px 0 10px">Data Studio</div>
    <div style="font-size:27px;line-height:1.5;color:#dbe4f7;font-weight:600">엑셀을 넣으면<br>통계 분석 → AI 해석 → 결론과 실행 계획<br>그리고 보고서까지 한 번에</div>
    <div style="display:flex;gap:10px;margin-top:34px;flex-wrap:wrap">
      {''.join(f'<span style="border:1px solid #5f78b8;border-radius:999px;padding:7px 16px;font-size:16px;color:#cdd8f2">{x}</span>' for x in ["R · Python 엔진", "오프라인 로컬 AI", "강점·약점·기회·위험", "A4 보고서"])}
    </div>
  </div>
  <img src="{uri(report)}" style="position:absolute;left:1180px;top:120px;width:360px;border-radius:8px;box-shadow:0 24px 60px rgb(0 0 0/45%);transform:rotate(3deg)">
  <img src="{uri(conclusion)}" style="position:absolute;left:640px;top:150px;width:780px;border-radius:12px;box-shadow:0 30px 80px rgb(0 0 0/50%);border:1px solid #3a4f86">
</div></body></html>""")
    p.wait_for_timeout(500)
    p.screenshot(path=OUT / "hero.png")
    p.close()


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory() as folder, sync_playwright() as pw:
        b = pw.chromium.launch()
        p = b.new_page(viewport={"width": 1440, "height": 900}, accept_downloads=True)
        p.set_default_timeout(30000)
        p.route("**/*", lambda r: r.continue_() if r.request.url.startswith("http://127.0.0.1:") else r.abort())
        shot = lambda name, full=False: (p.wait_for_timeout(350), p.screenshot(path=OUT / f"{name}.png", full_page=full))
        with server(folder) as url:
            p.goto(url)
            if p.locator("html").get_attribute("lang") != "ko":
                p.locator('button[title="한국어 / English"]').click()
            button(p, "새 프로젝트").first.click()
            p.locator("dialog input").first.fill(NAME)
            p.locator("dialog button.primary").click()
            p.locator(".content.import input[type=file]").first.set_input_files(
                dict(name="sales.csv", mimeType="text/csv", buffer=sample_csv())
            )
            expect(p.locator(".importPanel")).to_contain_text("방문자")
            shot("import")
            button(p, "가져와서 바로 분석").click()
            expect(p.locator(".stepper")).to_be_visible()
            shot("running")
            expect(p.locator(".stepper li.done")).to_have_count(4, timeout=240000)
            shot("conclusion")
            p.locator(".actionPlan").scroll_into_view_if_needed()
            shot("plan")
            p.locator(".conclusion .headline").get_by_role("button", name="보고서 보기").click()
            frame = p.frame_locator(".execDialog iframe")
            expect(frame.locator("h2", has_text="핵심 요약")).to_be_visible()
            shot("report")
            frame.locator("h2", has_text="강점·약점·기회·위험").scroll_into_view_if_needed()
            shot("report-swot")
            with p.expect_download() as saved:
                p.locator(".execDialog").get_by_role("button", name="HTML 저장").click()
            doc = Path(folder) / "report.html"
            saved.value.save_as(doc)
            p.locator(".execDialog").get_by_role("button", name="닫기").click()
            p.get_by_role("tab", name="데이터 점검").click()
            shot("check")
            p.get_by_role("tab", name="분석 작업대").click()
            shot("bench")
            p.locator('button[title*="테마"], button[aria-label*="테마"]').first.click()
            p.get_by_role("tab", name="결론과 계획").click()
            shot("conclusion-dark")
            # Report cover rendered alone at A4 width for the banner.
            r = b.new_page(viewport={"width": 794, "height": 1123})
            r.goto(doc.as_uri())
            r.wait_for_timeout(300)
            r.screenshot(path=OUT / "report-cover.png")
            r.close()
        hero(b, OUT / "conclusion.png", OUT / "report-cover.png")
        b.close()
    print("\n".join(sorted(x.name for x in OUT.glob("*.png"))))


if __name__ == "__main__":
    main()
