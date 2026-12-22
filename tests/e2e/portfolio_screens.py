"""Capture real Data Studio controls using only the reviewed synthetic fixture."""

from hashlib import sha256
from pathlib import Path
import re
import struct
import sys
import zlib
from tempfile import TemporaryDirectory
from unittest.mock import patch
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright

from apps.backend import main
from tests.e2e.browser import server

ROOT = Path(__file__).resolve().parents[2]
SIZE = (1920, 1080)
SCREENS = {
    "home": "홈",
    "monthly": "회선별 월간 비교",
    "operations": "종합 운영 보고서",
    "projects": "프로젝트",
    "import": "네트워크 자료 가져오기",
    "grid": "데이터 편집",
    "prepare": "데이터 전처리",
    "analysis": "회선 용량 분석",
    "traffic": "방향별 트래픽과 피크",
    "investment": "가상 견적을 적용한 경영진 투자 검토",
    "review": "회선 증설 검토서",
    "contracts": "회선 계약과 비용 비교",
    "history": "작업 이력",
}
PRIVATE = re.compile(
    r"@|(?:\d{1,3}\.){3}\d{1,3}|(?:[a-f0-9]{1,4}:){3}|::|localhost|https?://"
    r"|(?:/home/|/Users/|[a-z]:[\\/]Users[\\/])|\b(?:gh[pousr]_|github_pat_|sk-|AKIA)"
    r"|password|bearer|secret|credential|token|api[ _-]?key|private key|access="
    r"|비밀번호|인증키|\b01[016789][- ]?\d{3,4}[- ]?\d{4}\b|[a-z0-9_-]{32,}",
    re.I,
)


def fixture():
    raw = (ROOT / "examples/datasets/traffic-14d.csv").read_bytes().replace(b"\r\n", b"\n")
    if sha256(raw).hexdigest() != "64d092a6ab0fe71048d4fac435e13cd68679919a25ce0b74685bfc93bd29da80":
        raise ValueError("Review synthetic fixture before capturing")
    return raw


def check_png(data):
    if not data.startswith(b"\x89PNG\r\n\x1a\n") or data[16:24] != struct.pack(">II", *SIZE):
        raise ValueError("Expected 1920 x 1080 PNG")
    offset = 8
    chunks = []
    while offset + 12 <= len(data):
        size = int.from_bytes(data[offset:offset + 4], "big")
        chunk = data[offset + 4:offset + 8]
        end = offset + 8 + size
        if end + 4 > len(data) or zlib.crc32(data[offset + 4:end]) != int.from_bytes(data[end:end + 4], "big"):
            raise ValueError("Incomplete PNG")
        if chunk in (b"tEXt", b"zTXt", b"iTXt", b"eXIf"):
            raise ValueError("Unexpected screenshot metadata")
        chunks.append(chunk)
        offset = end + 4
    if (offset != len(data) or not chunks or chunks[0] != b"IHDR"
            or b"IDAT" not in chunks or chunks[-1] != b"IEND"):
        raise ValueError("Invalid PNG structure")


def check_text(text, secret):
    if secret in text or PRIVATE.search(text):
        raise ValueError("Sensitive content suspected")


def capture(page, entry, output):
    origin, secret = entry.split("#access=")
    errors = []

    def restrict(route):
        if route.request.url.startswith(origin):
            route.continue_()
        else:
            errors.append("external request")
            route.abort()

    page.context.route("**/*", restrict)
    page.on("pageerror", lambda _: errors.append("page error"))
    page.on("response", lambda r: errors.append("HTTP error") if r.status >= 400 else None)
    page.set_default_timeout(15000)
    page.goto(entry)
    expect(page.locator(".home .drop")).to_be_visible()
    expect(page.locator(".projectLink")).to_have_count(0)

    def click(name, scope=page):
        scope.get_by_role("button", name=name, exact=True).click()

    def nav(name):
        click(name, page.locator("aside.rail"))

    def snap(name, anchor=None):
        expect(page.locator(".busy, .toast, .connect, dialog[open]:not(.reportDialog)")).to_have_count(0)
        showing_report = name in ("review", "operations", "investment")
        expect(page.locator(".reportDialog[open]")).to_have_count(int(showing_report))
        page.mouse.move(1, 1)
        if showing_report:
            expect(page.locator(".reportSheet")).to_be_in_viewport()
        elif anchor is None:
            page.evaluate("window.scrollTo(0,0)")
        else:
            anchor.evaluate("el => window.scrollBy(0, el.getBoundingClientRect().top - 92)")
            expect(anchor).to_be_in_viewport()
        page.evaluate("""async () => {
            await document.fonts.ready;
            await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
        }""")
        if page.url != origin or errors or len(page.context.pages) != 1:
            raise ValueError("Unexpected page state")
        text = page.evaluate("""() => [
            document.body.innerText,
            ...Array.from(document.querySelectorAll('input:not([type=file]), textarea'), e => e.value)
        ].join('\\n')""")
        check_text(text, secret)
        for cookie in page.context.cookies():
            if cookie["value"]:
                check_text(text, cookie["value"])
        data = page.screenshot(type="png", full_page=False, animations="disabled", caret="hide")
        check_png(data)
        (output / (name + ".png")).write_bytes(data)

    snap("home")
    panel = page.locator(".linkComparison")
    panel.locator(":scope > summary").click()
    click("합성 예제 3회선 · 2개월 불러오기", panel)
    expect(panel.locator(".linkFile")).to_have_count(6)
    click("월별 재분석", panel)
    comparison = panel.locator(".contractBody > .scroll tbody tr")
    expect(comparison).to_have_count(6, timeout=90000)
    expect(comparison.first).to_contain_text("2026-02")
    snap("monthly", panel.locator(".resultHeader"))
    click("보고서 만들기", panel)
    report = page.get_by_role("dialog", name="보고서 미리보기")
    preview = report.locator(".reportSheet")
    expect(preview).to_contain_text("합성 예제 포함")
    expect(preview).to_contain_text("544 Mbps")
    expect(preview.locator("article").last.locator("section")).to_have_count(6)
    snap("operations")
    report.get_by_label("표시 월").select_option(label="2026-01")
    expect(preview.locator("article").last.locator("section")).to_have_count(3)
    expect(preview).not_to_contain_text("2026-02")
    with page.expect_download() as event:
        click("HTML 저장", report)
    download = event.value
    if download.suggested_filename != "operations-engineering-2026-01.html":
        raise ValueError("Unexpected report name")
    html = download.path().read_text(encoding="utf-8")
    if "네트워크 종합 운영 보고서" not in html or "2026-02" in html or secret in html:
        raise ValueError("Unexpected report content")
    download.delete()
    click("결과로 돌아가기", report)
    expect(panel.locator("dialog")).to_have_count(0)
    expect(panel.get_by_label("표시 월")).to_have_value("2026-01")
    click("비교 초기화", panel)
    panel.locator(":scope > summary").click()
    click("새 프로젝트", page.locator(".heroTitle"))
    page.locator("dialog input").first.fill("[합성 예제] 14일 트래픽")
    click("프로젝트 만들기", page.locator("dialog"))
    expect(page.locator(".content.import")).to_be_visible()
    page.locator("input[type=file]").set_input_files(
        {"name": "traffic-14d.csv", "mimeType": "text/csv", "buffer": fixture()}
    )
    expect(page.locator(".networkFields")).to_be_visible()
    expect(page.locator(".importPanel tbody tr")).to_have_count(6)
    snap("import")
    click("가져오기 확정")
    expect(page.locator(".gridPane")).to_be_visible()
    expect(page.locator(".viewTitle")).to_contain_text("336")
    snap("grid")
    nav("데이터 전처리")
    expect(page.locator(".inspector h3")).to_have_text("전처리")
    snap("prepare")
    nav("분석")
    click("Python", page.locator(".controls"))
    expect(page.locator(".controls select").first).to_have_value("capacity")
    click("분석 실행", page.locator(".controls"))
    expect(page.locator(".chart canvas").first).to_be_visible(timeout=30000)
    expect(page.locator(".result > .explain")).to_contain_text("871")
    snap("analysis")
    traffic = page.locator(".trafficReview")
    expect(traffic).to_contain_text("15:00, 16:00")
    snap("traffic", traffic.locator("h3").first)
    click("보고서 만들기", page.locator(".resultHeader"))
    review = page.get_by_role("dialog", name="보고서 미리보기")
    expect(review.locator(".investment")).to_have_count(1)
    quotes = review.locator(".reportSettings").first
    quotes.locator("summary").click()
    click("가상 견적 3개로 연습", quotes)
    quotes.locator("summary").click()
    expect(review.locator(".reportSheet")).to_contain_text("+552,000")
    expect(review.locator(".bestQuote")).to_contain_text("B")
    snap("investment")
    click("엔지니어 상세", review)
    review.locator("summary").click()
    for field, value in zip(review.locator("input").all(), ["15", "12", "500", "750"], strict=True):
        field.fill(value)
    expect(review.locator("section")).to_have_count(7)
    expect(review).to_contain_text("1,253 Mbps")
    expect(review.locator(".reportSheet")).not_to_contain_text("552,000")
    snap("review")
    click("결과로 돌아가기", review)
    plans = page.locator(".result .contracts:not(.lineReview)")
    plans.locator("summary").click()
    expect(plans).to_contain_text("+5,500원")
    snap("contracts", plans.locator("summary"))
    nav("작업 이력")
    expect(page.locator(".historyPanels .entry").first).to_be_visible()
    snap("history")
    nav("프로젝트")
    expect(page.locator(".projectLink")).to_have_count(1)
    snap("projects")
    if errors:
        raise ValueError("Capture failed")


def run(build, output):
    # Only the disposable server uses the temporary web build.
    with TemporaryDirectory() as folder, patch.object(main, "ROOT", build), server(folder) as entry:
        if urlsplit(entry).hostname != "127.0.0.1":
            raise ValueError("Expected a local test server")
        with sync_playwright() as pw:
            browser = pw.chromium.launch()
            try:
                context = browser.new_context(
                    viewport=dict(width=SIZE[0], height=SIZE[1]), device_scale_factor=1,
                    locale="ko-KR", timezone_id="Asia/Seoul", color_scheme="light",
                    service_workers="block", accept_downloads=True,
                )
                capture(context.new_page(), entry, output)
            finally:
                browser.close()


if __name__ == "__main__":
    try:
        run(Path(sys.argv[1]), Path(sys.argv[2]))
    except Exception as exc:
        # Playwright exceptions and call logs can contain the launch token.
        print("Capture stopped", type(exc).__name__, file=sys.stderr)
        sys.exit(77 if isinstance(exc, PermissionError) else 1)
