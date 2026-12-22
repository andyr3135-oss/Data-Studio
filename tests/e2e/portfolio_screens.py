"""Capture real Data Studio controls using only the reviewed synthetic fixture."""

import re
import struct
import sys
import zlib
from hashlib import sha256
from pathlib import Path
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
    re.IGNORECASE,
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


# The same checks apply to server-rendered examples and real browser downloads.
FINANCIAL = ("가상 견적", "순편익", "월요금", "총비용", "Fictional quotes", "Net benefit",
             "Upfront", "2,208,000", "552,000", "1,086,000", "2,246,000", "1,674,000",
             "82,000", "66,000", "89,000", "240,000", "55,000", "110,000", "90,000")
REPORTS = {
    "capacity-executive-summary.html": (
        ("1,253 Mbps", "+552,000", "2,208,000", "37,000"),
        ("최장 구간", "운영 개선 대안", "Longest run", "Operational alternatives"),
    ),
    "capacity-engineering-report.html": (("1,253 Mbps", "371", "7. "), FINANCIAL),
    "operations-executive-2026-02.html": (
        ("2026-02", "544 Mbps", "+1,086,000", "43.5%"),
        ("2026-01", "월별 운영 상세", "Monthly operations"),
    ),
    "operations-engineering-2026-01_2026-02.html": (
        ("2026-01", "2026-02", "544 Mbps", "+47.4576%"), FINANCIAL,
    ),
    "operations-engineering-2026-01.html": (("2026-01",), (*FINANCIAL, "2026-02")),
}


def check_report(html, secret, filename, lang="ko"):
    required, excluded = REPORTS[filename]
    if "executive" in filename:
        label = "가상 견적" if lang == "ko" else "Fictional quotes"
    elif filename.startswith("capacity"):
        label = "최장 구간" if lang == "ko" else "Longest run"
    else:
        label = "피크 시각" if lang == "ko" else "Peak at"
    if (secret in html or "default-src 'none'" not in html
            or re.search(r"<(?:script|input|button|form|iframe|img|object)\b", html, re.IGNORECASE)):
        raise ValueError("Unexpected content in offline report")
    _, tag, body = html.partition("<body ")
    if not tag or not body.endswith("</body></html>"):
        raise ValueError("Incomplete report")
    if f'<html lang="{lang}">' not in html or label not in body:
        raise ValueError("Incorrect report language or type")
    check_text(body, secret)
    if any(value not in body for value in required) or any(value in body for value in excluded):
        raise ValueError("Incorrect report scope")


def print_summary(context, html, output):
    # Print the downloaded document on its own, without the application shell.
    sheet = context.new_page()
    try:
        sheet.route("**/*", lambda route: route.abort())
        sheet.emulate_media(media="print")
        # A4 minus the two 12 mm margins at 96 CSS pixels per inch.
        sheet.set_viewport_size({"width": 703, "height": 1032})
        sheet.set_content(html)
        sheet.evaluate("document.fonts.ready")
        if sheet.evaluate("document.documentElement.scrollWidth > innerWidth + 1"):
            raise ValueError("Summary exceeds printable width")
        sheet.pdf(path=output, prefer_css_page_size=True, print_background=True)
    finally:
        sheet.close()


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

    def export(dialog, filename):
        expect(dialog.get_by_role("button", name="인쇄 · PDF", exact=True)).to_be_enabled()
        title = dialog.locator(".reportSheet > h2").inner_html()
        preview = dialog.locator(".reportSheet > div").inner_html()
        with page.expect_download() as event:
            click("HTML 저장", dialog)
        download = event.value
        try:
            if download.suggested_filename != filename:
                raise ValueError("Unexpected report name")
            html = download.path().read_text(encoding="utf-8")
            check_report(html, secret, filename)
            if not html.endswith(f"<h1>{title}</h1>{preview}</body></html>"):
                raise ValueError("Export differs from preview")
            return html
        finally:
            download.delete()

    def apply_quotes(dialog):
        quotes = dialog.locator(".reportSettings").first
        quotes.locator("summary").click()
        click("가상 견적 3개로 연습", quotes)
        quotes.locator("summary").click()

    def snap(name, anchor=None):
        expect(page.locator(".busy, .toast, .connect, dialog[open]:not(.reportDialog)")).to_have_count(
            0, timeout=10000
        )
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
    click("경영진 요약", report)
    apply_quotes(report)
    expect(preview.locator(".bestQuote")).to_contain_text("C")
    export(report, "operations-executive-2026-02.html")
    click("엔지니어 상세", report)
    export(report, "operations-engineering-2026-01_2026-02.html")
    report.get_by_label("표시 월").select_option(label="2026-01")
    expect(preview.locator("article").last.locator("section")).to_have_count(3)
    expect(preview).not_to_contain_text("2026-02")
    export(report, "operations-engineering-2026-01.html")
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
    reading = page.locator(".readout")
    expect(reading.locator(".readoutLead")).to_contain_text("871 Mbps")
    hours = reading.locator(".hourChart")
    expect(hours.locator(".hourBars button")).to_have_count(24)
    expect(hours.locator("output")).to_contain_text("16:00 – 17:00 · 784.6286 Mbps")
    click("송신", hours)
    expect(hours.locator("output")).to_contain_text("02:00 – 03:00 · 308.8214 Mbps")
    hours.locator(".hourBars button").nth(2).press("ArrowRight")
    expect(hours.locator("output")).to_contain_text("03:00 – 04:00")
    click("수신", hours)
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
    expect(page.locator(".resultReadout")).to_contain_text("87.1%")
    snap("analysis")
    traffic = page.locator(".trafficReview")
    expect(traffic).to_contain_text("15:00, 16:00")
    snap("traffic", traffic.locator("h3").first)
    click("보고서 만들기", page.locator(".resultHeader"))
    review = page.get_by_role("dialog", name="보고서 미리보기")
    expect(review.locator(".investment")).to_have_count(1)
    apply_quotes(review)
    assumptions = review.locator(".reportSettings").last
    assumptions.locator("summary").click()
    for field, value in zip(assumptions.locator("input").all(), ["15", "12", "500", "750"], strict=True):
        field.fill(value)
    assumptions.locator("summary").click()
    expect(review.locator(".reportSheet")).to_contain_text("+552,000")
    expect(review.locator(".bestQuote")).to_contain_text("B")
    snap("investment")
    summary = export(review, "capacity-executive-summary.html")
    print_summary(page.context, summary, output / "summary.pdf")
    click("엔지니어 상세", review)
    review.locator("summary").click()
    expect(review.locator("section")).to_have_count(7)
    expect(review).to_contain_text("1,253 Mbps")
    expect(review.locator(".reportSheet")).not_to_contain_text("552,000")
    snap("review")
    export(review, "capacity-engineering-report.html")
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
                    viewport={"width": SIZE[0], "height": SIZE[1]}, device_scale_factor=1,
                    locale="ko-KR", timezone_id="Asia/Seoul", color_scheme="light",
                    service_workers="block", accept_downloads=True,
                )
                capture(context.new_page(), entry, output)
            finally:
                browser.close()


if __name__ == "__main__":
    try:
        run(Path(sys.argv[1]), Path(sys.argv[2]))
    except Exception as exc:  # noqa: BLE001
        # Playwright exceptions and call logs can contain the launch token.
        print("Capture stopped", type(exc).__name__, file=sys.stderr)
        sys.exit(77 if isinstance(exc, PermissionError) else 1)
