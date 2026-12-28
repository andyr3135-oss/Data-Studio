"""Sidebar aquarium: first whale, growth, hiding, leftover space, motion settings.

python -m tests.e2e.aquarium
Uses a temporary DB. The extra whales are rows written straight into it.
"""

import os
import sqlite3
from pathlib import Path
from tempfile import TemporaryDirectory

from playwright.sync_api import expect, sync_playwright

from tests.e2e.browser import button, server, snap

NAMES = ["본사 회선 12월", "지점 매출", "고객 문의 건수와 응답 시간 분기 비교", "장비 온도", "교육 만족도", "재고 회전", "출장비"]
COUNTS = [14, 1, 7, 3, 2, 6, 1]


def fill(folder):
    with sqlite3.connect(Path(folder) / "studio.sqlite3") as c:
        for i, (name, n) in enumerate(zip(NAMES, COUNTS)):
            pid = c.execute("INSERT INTO project(name,description) VALUES(?,'')", (name,)).lastrowid
            c.executemany("INSERT INTO growth VALUES(?,?,?)", [(pid, f"k{k}", f"2026-12-{27 - i:02} 09:00:00") for k in range(n)])


def main():
    os.environ["DATA_STUDIO_GGUF"] = ""
    with TemporaryDirectory() as folder, sync_playwright() as pw, server(folder) as url:
        b = pw.chromium.launch()
        ctx = b.new_context(viewport={"width": 1280, "height": 720}, reduced_motion="reduce")
        p = ctx.new_page()
        p.set_default_timeout(20000)
        errors = []
        p.on("pageerror", lambda e: errors.append(str(e)))
        p.on("console", lambda m: m.type == "error" and errors.append(m.text))
        p.goto(url)
        expect(p.locator(".tankSlot")).to_be_empty()

        # A project without an analysis has no whale; one real analysis brings it.
        button(p, "새 프로젝트").click()
        p.locator("dialog input").first.fill("첫 자료")
        p.locator("dialog button.primary").click()
        expect(p.locator(".content.import")).to_be_visible()
        p.locator("input[type=file]").set_input_files(
            dict(name="a.csv", mimeType="text/csv", buffer="측정,장소\n1,서울\n2,부산\n3,서울\n4,부산\n".encode())
        )
        button(p, "가져오기 확정").click()
        expect(p.locator('[aria-label="측정 1"]')).to_have_value("1")
        rail = p.locator(".rail")
        expect(p.locator(".tankSlot")).to_be_empty()
        p.set_viewport_size({"width": 1280, "height": 900})
        rail.get_by_role("button", name="결론과 향후 계획", exact=True).click()
        start = p.get_by_role("button", name="분석 시작")
        whale = p.get_by_role("button", name="첫 자료 · 새끼 · 분석 1회")
        start.first.click()
        expect(whale).to_be_visible(timeout=60000)  # without leaving the screen
        expect(p.locator(".viewTitle h1")).to_have_text("첫 자료")

        fill(folder)
        p.reload()
        whales = p.locator(".whale")
        expect(whales).to_have_count(5)
        expect(p.locator(".tank")).to_have_text("")  # no names on screen
        big = p.get_by_role("button", name="본사 회선 12월 · 대형 · 분석 14회")
        for width, height in [(390, 844), (960, 720), (1280, 720), (1280, 900), (1920, 1080), (2560, 1440)]:
            p.set_viewport_size({"width": width, "height": height})
            for theme in ["dark", "light"]:
                if p.locator("html").get_attribute("data-theme") != theme:
                    p.locator(f'[data-theme-choice="{theme}"]').click()
                for lang in ["en", "ko"]:
                    if p.locator("html").get_attribute("lang") != lang:
                        p.locator('button[title="한국어 / English"]').click()
                    snap(p, f"aquarium-{width}x{height}-{lang}-{theme}")
                    out = p.evaluate("""() => { const box = e => e.getBoundingClientRect();
                      const tank = document.querySelector('.tank'), rail = document.querySelector('.rail');
                      if (!tank.offsetHeight) return ['hidden', 0, false, false];
                      const s = box(tank), r = [...tank.querySelectorAll('button')].map(box);
                      const cut = (a, c) => a.left < c.right - 1 && c.left < a.right - 1 && a.top < c.bottom - 1 && c.top < a.bottom - 1;
                      const menus = [...rail.querySelectorAll('.nav, .local, .recent')].map(box);
                      return ['shown', r.filter(a => a.left < s.left || a.right > s.right || a.bottom > s.bottom || a.width < 23.9 || a.height < 23.9).length,
                        r.some((a, i) => r.some((c, k) => k > i && cut(a, c))), menus.some(m => cut(m, s))]; }""")
                    assert out[1:] == [0, False, False], (width, height, lang, theme, out)
                    assert out[0] == ("hidden" if width < 981 else "shown"), (width, height, out)
        # An open project adds menus. The tank gives way instead of covering them.
        p.set_viewport_size({"width": 1280, "height": 900})
        assert big.evaluate("e => getComputedStyle(e).animationName") == "none"
        p.get_by_role("button", name="첫 자료 · 새끼 · 분석 1회").click()
        expect(p.locator(".viewTitle h1")).to_have_text("첫 자료")
        p.set_viewport_size({"width": 1280, "height": 720})
        expect(p.locator(".tank")).to_be_hidden()
        snap(p, "aquarium-no-room")
        p.set_viewport_size({"width": 1280, "height": 1000})
        expect(p.locator(".tank")).to_be_visible()
        snap(p, "aquarium-project")
        # Hidden stays hidden after a reload, and comes back on request.
        button(p, "고래 숨기기").click()
        expect(p.locator(".tank")).to_have_count(0)
        p.reload()
        expect(p.get_by_role("button", name="고래 보기")).to_be_visible()
        expect(p.locator(".tank")).to_have_count(0)
        snap(p, "aquarium-off")
        p.get_by_role("button", name="고래 보기").click()
        expect(whales).to_have_count(5)
        # Without the setting the whales drift.
        q = b.new_context(viewport={"width": 1280, "height": 720}, storage_state=ctx.storage_state()).new_page()
        q.goto(url.split("#")[0])
        expect(q.locator(".whale").first).to_be_visible()
        still = """() => [...document.querySelectorAll('.whale, .whale .tail')].map(e => { const b = e.getBoundingClientRect(); return [b.x, b.y, b.width].join() })"""
        first = q.evaluate(still)
        q.wait_for_timeout(1500)
        assert all(a != c for a, c in zip(first, q.evaluate(still)))  # every body and tail moves
        # A whole lap: nobody leaves the tank, and each whale faces the way it swims.
        laps = q.evaluate("""() => { const tank = document.querySelector('.tank').getBoundingClientRect(), bad = [];
          const all = [...document.querySelectorAll('.whale')].map(w => [w, w.getAnimations()[0], w.querySelector('.turn').getAnimations()[0]]);
          const at = (k, s) => all.map(([w, a, b]) => { const lap = a.effect.getTiming().duration, d = a.effect.getTiming().delay;
            a.currentTime = b.currentTime = d + lap * (1 + s); const r = w.getBoundingClientRect();
            if (r.left < tank.left || r.right > tank.right || r.top < tank.top || r.bottom > tank.bottom) bad.push(['out', k, s]);
            return [r.left, new DOMMatrix(getComputedStyle(w.querySelector('.turn')).transform).a]; });
          for (let s = 0; s < 1; s += .05) at('scan', s);
          for (const [s, face] of [[.2, -1], [.7, 1]]) { const one = at('a', s), two = at('b', s + .05);
            one.forEach(([x, f], i) => { if (Math.sign(x - two[i][0]) !== face || Math.sign(f) !== face) bad.push(['face', i, s]); }); }
          return bad; }""")
        assert not laps, laps
        # They wait while the server works, then go on.
        held = []
        q.route("**/api/projects", lambda r: held.append(r))
        tail = q.locator(".whale .tail").first
        expect(tail).to_have_css("animation-play-state", "running")
        q.locator(".rail").get_by_role("button", name="새 프로젝트").click()
        q.locator("dialog input").first.fill("멈춤 시험")
        q.locator("dialog button.primary").click()
        expect(tail).to_have_css("animation-play-state", "paused")
        held[0].continue_()
        q.unroute("**/api/projects")
        expect(tail).to_have_css("animation-play-state", "running")
        assert not errors, errors
        b.close()
    print("Aquarium check passed")


if __name__ == "__main__":
    main()
