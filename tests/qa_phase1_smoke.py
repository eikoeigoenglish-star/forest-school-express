import asyncio
from playwright.async_api import async_playwright
import sys
BASE = sys.argv[1] if len(sys.argv) > 1 else 'http://localhost:8000/'
async def main():
  async with async_playwright() as p:
    b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'])
    pg = await b.new_page(viewport={'width':1280,'height':800}); errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto(BASE)
    await pg.wait_for_function("document.getElementById('loading')?.classList.contains('is-done') && window.DHT", timeout=180000)
    await pg.wait_for_timeout(2000)
    r = await pg.evaluate("({ debug: document.body.classList.contains('debug'), panelChildren: document.getElementById('schedule-debug').childElementCount, panelHidden: document.getElementById('schedule-debug').hidden, sd: window.DHT.scheduleDebug.enabled, t: {...window.DHT.schedule.getScheduleTime()}, tod: window.DHT.tod.mode, infoHidden: document.getElementById('info').classList.contains('is-hidden') })")
    print('plain /', r)
    for kind in ['train','ship']:
      await pg.evaluate(f"(async () => {{ const b = window.DHT.boarding; b.openDialog('{kind}'); await b.board(); }})()")
      await pg.wait_for_function("window.DHT.boarding.state === 'room'", timeout=120000); await pg.wait_for_timeout(1500)
      # exercise in-room movement & zone (warp) menu items exist
      await pg.keyboard.down('ArrowUp'); await pg.wait_for_timeout(600); await pg.keyboard.up('ArrowUp')
      menu = await pg.evaluate("document.querySelectorAll('[data-room1=\"zone-menu\"] li, [data-room1=\"zone-menu\"] button').length")
      print(kind, 'room ok, zone menu items:', menu)
      await pg.evaluate("window.DHT.boarding.leave()"); await pg.wait_for_function("window.DHT.boarding.state === 'map'", timeout=30000)
    print('errors', errs); await b.close()
asyncio.run(main())
