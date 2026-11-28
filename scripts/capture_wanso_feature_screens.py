"""Capture feature evidence from Wanso's actual Chinese UI, without altering it.

Run against the portfolio server on port 8765. Screenshots preserve the complete
402×874 phone at DPR 2; only their file encoding changes to WebP. All meal,
location, folder and fee content comes from ordinary product interactions.
"""
import argparse
import io
import json
import os
import sys
from pathlib import Path

from PIL import Image
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'assets/wanso/current'
WORK = ROOT / 'work/wanso-feature-screens'
WORK.mkdir(parents=True, exist_ok=True)
BASE = os.getenv('PORTFOLIO_URL', 'http://127.0.0.1:8765/').rstrip('/')
QUERY = '想吃清淡鸡肉河粉，不放香菜，含配送不超过 80,000 越南盾，推荐5家店。'
CLOCK = """(() => {const Original=Date, instant=Original.parse('2026-11-28T05:15:00Z');
class CaptureDate extends Original {constructor(...args){super(...(args.length?args:[instant]));}
static now(){return instant;}}window.Date=CaptureDate;})();"""
parser = argparse.ArgumentParser()
parser.add_argument('--only', choices=['candidate-prices'], help='Capture only the complete candidate prices screen.')
args = parser.parse_args()


with sync_playwright() as p:
    browser = p.chromium.launch(headless=True, args=['--force-device-scale-factor=2'])
    context = browser.new_context(viewport={'width': 402, 'height': 874}, device_scale_factor=2,
                                  locale='zh-CN', timezone_id='Asia/Ho_Chi_Minh',
                                  has_touch=True, is_mobile=True, reduced_motion='reduce')
    context.add_init_script(CLOCK)
    page = context.new_page()
    errors, captures = [], []
    page.on('pageerror', lambda error: errors.append(str(error)))

    def ready():
        page.wait_for_function('''() => [...document.querySelectorAll('.screen img')].every(image => {
          const r=image.getBoundingClientRect();
          if(!r.width||!r.height||r.right<=0||r.left>=innerWidth||r.bottom<=0||r.top>=innerHeight)return true;
          return image.complete&&image.naturalWidth>1&&!image.dataset.mediaPending;
        })''', timeout=45000)
        page.wait_for_timeout(200)

    def capture(name, purpose):
        ready()
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
        phone = Image.open(io.BytesIO(page.locator('.screen').screenshot())).convert('RGB')
        assert phone.size == (804, 1748), phone.size
        phone.save(OUT / ('feature-' + name + '.webp'), 'WEBP', quality=88, method=6)
        captures.append({'file': 'feature-' + name + '.webp', 'purpose': purpose})
        print(captures[-1], flush=True)

    def scroll_to(scroller, target, offset=12):
        y = target.evaluate('(el)=>el.getBoundingClientRect().top') - scroller.evaluate('(el)=>el.getBoundingClientRect().top') + scroller.evaluate('(el)=>el.scrollTop') - offset
        scroller.evaluate('(el,y)=>el.scrollTo({top:y,behavior:"instant"})', y)
        page.wait_for_timeout(200)

    def map_ready():
        page.wait_for_function('''() => {const tiles=[...document.querySelectorAll('.location-map .leaflet-tile')];
          return tiles.length>0&&tiles.every(tile=>tile.complete&&tile.naturalWidth>0);}''', timeout=45000)

    page.goto(BASE + '/prototypes/wanso/?embed=1&device=1&lang=zh#home', wait_until='networkidle')
    expect(page.locator('.phone-nav')).to_contain_text('首页')
    sheet = page.locator('.wanso-sheet')

    # A real place search and its real map tiles, with the result awaiting selection.
    page.locator('.ios-home-location').click()
    map_ready()
    page.locator('#location-search-input').fill('还剑湖')
    page.locator('.location-search-submit').click()
    expect(page.locator('.location-result').first).to_contain_text('还剑湖')
    page.locator('#wanso-sheet-title').click()
    if not args.only:
        capture('location-search', '地点搜索结果、地图与位置确认入口')
    page.locator('.location-result').first.click()
    map_ready()
    page.locator('.location-confirm').click()
    expect(sheet).not_to_be_visible()

    page.locator('.native-home-query').fill(QUERY)
    page.locator('.ios-home-search-submit').click()
    replies = page.locator('.ios-chat-reply')
    expect(replies).to_have_count(1, timeout=15000)
    old_ids = replies.first.locator('.rich-recommendation').evaluate_all('(nodes)=>nodes.map(n=>n.dataset.storeId)')
    expect(replies.first.locator('.rich-recommendation')).to_have_count(5)
    chat = page.locator('.ios-chat')
    candidate = replies.first.locator('.rich-recommendation').first
    assert old_ids[0] == 'demo-9601', 'Keep the restaurant in the existing first-round candidates screenshot.'
    scroll_to(chat, candidate.locator('.ios-restaurant-name'), 140)
    reading = chat.bounding_box()
    composer_top = page.locator('.ios-composer').bounding_box()['y']
    for item in [candidate.locator('.ios-restaurant-name'), candidate.locator('.ios-sample'),
                 candidate.locator('.ios-restaurant-stats'), *candidate.locator('.rich-offer').all()]:
        box = item.bounding_box()
        assert box['y'] >= reading['y'] and box['y'] + box['height'] <= min(reading['y'] + reading['height'], composer_top), (item, box, reading, composer_top)
    expect(candidate.locator('.rich-offer')).to_have_count(2)
    capture('candidate-prices', '同一首轮候选的餐厅名、菜品、距离与两平台完整金额')
    if args.only:
        assert not errors, errors
        (WORK / 'candidate-report.json').write_text(json.dumps({'size': [804, 1748], 'captures': captures,
            'storeId': old_ids[0], 'offers': candidate.locator('.rich-offer').all_text_contents(), 'errors': errors}, ensure_ascii=False, indent=2))
        context.close()
        browser.close()
        print('PASS: original first-round store, both platform totals fully inside the reading area and above the composer.', flush=True)
        sys.exit(0)
    page.locator('.chat-refresh-question').click()
    expect(replies).to_have_count(2, timeout=15000)
    refreshed = replies.last
    expect(refreshed).to_have_attribute('data-kind', 'discover')
    fresh_ids = refreshed.locator('.rich-recommendation').evaluate_all('(nodes)=>nodes.map(n=>n.dataset.storeId)')
    assert len(fresh_ids) == 5 and not set(fresh_ids).intersection(old_ids)
    for text in ['80,000', '不放香菜']:
        assert text in refreshed.inner_text()
    chat = page.locator('.ios-chat')
    scroll_to(chat, page.locator('.ios-user-message').nth(1), 8)
    capture('refresh-context', '换组指令与保留的预算、份数及口味要求')

    page.locator('.chat-next-question').click()
    expect(replies).to_have_count(3, timeout=15000)
    comparison = replies.last.locator('.reply-comparison')
    expect(comparison).to_have_attribute('data-store-id', fresh_ids[0])
    comparison.locator('.reply-ledger-toggle').click()
    ledger = comparison.locator('.reply-ledger')
    rows = ledger.locator('tbody tr').all()
    amounts = [[int(''.join(c for c in text if c.isdigit())) for text in row.locator('td').all_text_contents()] for row in rows]
    for column in [0, 1]:
        values = [row[column] for row in amounts]
        assert values[0] - values[1] - values[2] + values[3] - values[4] == values[5]
    scroll_to(chat, ledger, 10)
    capture('fee-breakdown', '同店同餐品的两平台费用逐项对照与用券门槛')

    # Build a named folder through the actual form, then show the save confirmation.
    comparison.locator('.reply-secondary').click()
    view = page.locator('.native-store-view')
    expect(view).to_have_attribute('data-store-id', fresh_ids[0])
    view.locator('.native-store-heart').click()
    sheet.locator('.collection-create').click()
    sheet.locator('[name=collectionName]').fill('清淡工作餐')
    sheet.locator('[name=collectionDescription]').fill('工作日午餐：清淡汤粉、鸡肉和蔬菜搭配。')
    sheet.locator('.collection-icon').nth(5).click()
    sheet.locator('button[type=submit]').click()
    expect(sheet.locator('.collection-choice[data-folder="清淡工作餐"]')).to_have_attribute('aria-pressed', 'true')
    page.locator('#wanso-sheet-title').click()
    capture('collection-picker', '选择自建收藏夹并确认保存餐厅')
    sheet.locator('.sheet-button.primary').click()
    expect(sheet).not_to_be_visible()
    expect(view.locator('.native-store-heart')).to_have_attribute('aria-pressed', 'true')
    assert not errors, errors
    (WORK / 'capture-report.json').write_text(json.dumps({'size': [804, 1748], 'captures': captures,
        'oldIds': old_ids, 'newIds': fresh_ids, 'errors': errors}, ensure_ascii=False, indent=2))
    context.close()
    browser.close()
    print('PASS: real location selection, fresh candidates, arithmetic, custom collection save; no page errors.', flush=True)
