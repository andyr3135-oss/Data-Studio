"""Requests the server never answers, and a server that is gone.

python -m tests.e2e.no_response
Uses a temporary DB. The page's own time limits are kept but run 40x faster.
"""

import os
from contextlib import suppress
from tempfile import TemporaryDirectory

from playwright.sync_api import expect, sync_playwright

from tests.e2e.browser import button, server, snap

FAST = "const w = AbortSignal.timeout.bind(AbortSignal); AbortSignal.timeout = (ms) => w(ms / 40);"
SLOW = {"ko": "응답이 없어 기다리기를 멈췄습니다", "en": "No answer"}
GONE = {"ko": "서버에 연결하지 못했습니다", "en": "Could not reach"}


def main():
    os.environ["DATA_STUDIO_GGUF"] = ""  # no model file check in this run
    with TemporaryDirectory() as folder, sync_playwright() as pw:
        b = pw.chromium.launch()
        p = b.new_page(viewport={"width": 1280, "height": 720})
        p.set_default_timeout(6000)
        errors = []
        p.on("pageerror", lambda e: errors.append(str(e)))
        p.add_init_script(FAST)
        held = []
        with server(folder) as url:
            p.goto(url)
            button(p, "새 프로젝트").click()
            p.locator("dialog input").first.fill("응답 시험")
            p.locator("dialog button.primary").click()
            expect(p.locator(".content.import")).to_be_visible()
            p.locator("input[type=file]").set_input_files(
                dict(name="a.csv", mimeType="text/csv", buffer="측정,장소\n1,서울\n2,부산\n".encode())
            )
            button(p, "가져오기 확정").click()
            field = p.locator('[aria-label="측정 1"]')
            expect(field).to_have_value("1")

            # The save reaches the server's door and nothing comes back.
            p.route("**/api/projects/*/edit", lambda r: held.append(r))
            field.fill("7")
            field.press("Enter")
            expect(p.locator(".toast")).to_contain_text(SLOW["ko"], timeout=8000)
            expect(p.locator(".busy")).to_have_count(0)
            expect(p.locator(".gridLayout")).to_have_attribute("aria-busy", "false")
            snap(p, "no-response")
            assert len(held) == 1, "the save must not be sent again on its own"
            p.unroute("**/api/projects/*/edit")
            # The screen can be used again.
            field.fill("8")
            field.press("Enter")
            expect(field).to_have_value("8")
            expect(p.locator(".gridLayout")).to_have_attribute("aria-busy", "false")

            for width, height in [(960, 720), (1280, 720), (1920, 1080), (2560, 1440)]:
                p.set_viewport_size({"width": width, "height": height})
                for lang in ["en", "ko"]:
                    if p.locator("html").get_attribute("lang") != lang:
                        p.locator('button[title="한국어 / English"]').click()
                    for theme in ["dark", "light"]:
                        if p.locator("html").get_attribute("data-theme") != theme:
                            p.locator(f'[data-theme-choice="{theme}"]').click()
                        p.route("**/api/projects/*/edit", lambda r: r.abort())
                        field.fill("9")
                        field.press("Enter")
                        expect(p.locator(".toast")).to_contain_text(GONE[lang])
                        snap(p, f"offline-{width}-{lang}-{theme}")
                        p.locator(".toast button").click()
                        p.unroute("**/api/projects/*/edit")
        # The server itself has stopped.
        field.fill("5")
        field.press("Enter")
        expect(p.locator(".toast")).to_contain_text(GONE["ko"])
        assert not errors, errors
        for r in held:
            with suppress(Exception):
                r.abort()
        b.close()
    print("No-response check passed")


if __name__ == "__main__":
    main()
