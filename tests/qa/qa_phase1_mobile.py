import asyncio, sys
from playwright.async_api import async_playwright
BASE, OUT = sys.argv[1], sys.argv[2]
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
    for name, vp in [('portrait', {'width': 390, 'height': 844}), ('landscape', {'width': 844, 'height': 390})]:
      ctx = await b.new_context(viewport=vp, is_mobile=True, has_touch=True, device_scale_factor=2)
      pg = await ctx.new_page(); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
      await pg.goto(BASE + '?debug=1&time=1645&km=750')
      await pg.wait_for_function("document.getElementById('loading')?.classList.contains('is-done') && window.DHT", timeout=180000)
      await pg.wait_for_timeout(3000)
      R = "(sel) => { const e = document.querySelector(sel); if (!e) return null; const r = e.getBoundingClientRect(); return r.width ? [Math.round(r.top), Math.round(r.bottom), Math.round(r.left), Math.round(r.right)] : null; }"
      print(name, 'MAP sched', await pg.evaluate(R, '#schedule-debug'), 'presets', await pg.evaluate(R, '#presets'), 'help', await pg.evaluate(R, '#help'))
      await pg.screenshot(path=f'{OUT}/09_mobile_{name}_map.png')
      await pg.evaluate("(async () => { const b = window.DHT.boarding; b.openDialog('train'); await b.board(); })()")
      await pg.wait_for_function("window.DHT.boarding.state === 'room'", timeout=120000); await pg.wait_for_timeout(1500)
      print(name, 'TRAIN sched', await pg.evaluate(R, '#schedule-debug'), 'plate', await pg.evaluate(R, '.room-hud__plate'), 'stick', await pg.evaluate(R, '.room-stick'))
      await pg.screenshot(path=f'{OUT}/10_mobile_{name}_train.png')
      print('errors', errs); await ctx.close()
    await b.close()
asyncio.run(main())
