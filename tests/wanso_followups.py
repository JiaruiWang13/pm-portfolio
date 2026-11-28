"""Visible next-question affordances send real contextual Wanso follow-ups.

Tests only local UI interactions. Each case owns a fresh browser context and
uses the home input/composer; the default three-turn sample is not involved.
"""
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
BASE = os.getenv('PORTFOLIO_URL', 'http://127.0.0.1:8765/').rstrip('/') + '/'
OUT = ROOT / 'work/wanso-followups'
OUT.mkdir(parents=True, exist_ok=True)
FILTERS = [value for value in os.getenv('WANSO_CASE_FILTER', '').split(',') if value]
passed, failed = [], []


def replies(page):
    return page.locator('.rich-chat .ios-chat-reply')


def store_ids(reply, selector='.rich-recommendation'):
    return reply.locator(selector).evaluate_all('(items)=>items.map(item=>item.dataset.storeId)')


def begin(page, lang, nearby=False):
    prompt = ('推荐5家鸡肉河粉，优先离我最近的，不放香菜，预算80000đ。' if nearby else
              '推荐5家鸡肉河粉，不放香菜，含配送预算80000đ。') if lang == 'zh' else (
              'Gợi ý 5 quán phở gà, ưu tiên gần nhất, không rau mùi, ngân sách 80.000đ.' if nearby else
              'Gợi ý 5 quán phở gà, không rau mùi, ngân sách 80.000đ gồm giao hàng.')
    page.locator('.native-home-query').fill(prompt)
    page.locator('.ios-home-search-submit').click()
    expect(replies(page)).to_have_count(1, timeout=15000)
    expect(page.locator('.ios-user-message')).to_have_count(1)
    expect(page.locator('.ios-user-message')).to_have_text(prompt)
    expect(replies(page).first).to_have_attribute('data-kind', 'discover')
    expect(replies(page).first.locator('.rich-recommendation')).to_have_count(5)
    return replies(page).first


def wait_turn(page, before):
    expect(replies(page)).to_have_count(before + 1, timeout=15000)
    expect(page.locator('.ios-user-message')).to_have_count(before + 1)
    expect(page.locator('.rich-processing')).to_have_count(0)
    return replies(page).last


def send(page, prompt):
    before = replies(page).count()
    page.locator('.ios-composer textarea').fill(prompt)
    page.locator('.ios-composer .ios-send').click()
    result = wait_turn(page, before)
    expect(page.locator('.ios-user-message').last).to_have_text(prompt)
    return result


def verify_and_close_order(page, identifier, quantity):
    order = page.locator('.wanso-sheet[data-sheet="order"]')
    expect(order).to_be_visible(timeout=5000)
    expect(order).to_have_attribute('data-store-id', identifier)
    expect(order).to_have_attribute('data-quantity', str(quantity))
    messages = page.locator('.ios-user-message').all_text_contents()
    order.locator('.sheet-close').click()
    expect(page.locator('.wanso-sheet')).not_to_be_visible()
    assert page.locator('.ios-user-message').all_text_contents() == messages, 'Closing Order must preserve the conversation'
    expect(page.locator('.ios-composer textarea')).to_be_visible()


def followup_contract(page):
    for reply in replies(page).all():
        buttons = reply.locator('.reply-followups button[data-followup]')
        assert 1 <= buttons.count() <= 3, 'Each answer needs a short, bounded set of contextual next questions'
        assert all(label.strip() for label in buttons.all_text_contents()), 'Follow-up labels must explain an action'
        values = buttons.evaluate_all('(items)=>items.map(item=>item.dataset.followup)')
        assert all(values) and len(values) == len(set(values)), values
    primary = page.locator('.chat-next-question')
    expect(primary).to_be_visible()
    expect(primary).to_be_enabled()
    expect(primary).to_have_count(1)
    assert primary.inner_text().strip()
    assert primary.evaluate('(e)=>e.scrollWidth<=e.clientWidth+1'), 'Next-question action overflows its phone width'
    latest = replies(page).last.locator('.reply-followups button[data-followup]').first
    assert primary.get_attribute('data-followup') == latest.get_attribute('data-followup')
    assert primary.get_attribute('data-followup-store-id') == latest.get_attribute('data-followup-store-id')
    assert primary.get_attribute('data-candidate-ids') == latest.get_attribute('data-candidate-ids')
    page.wait_for_function('''() => {
        const box=s=>document.querySelector(s)?.getBoundingClientRect();
        const chat=box('.ios-chat'), composer=box('.ios-composer'), nav=box('.phone-nav'), input=box('.chat-input-row');
        return chat && composer && nav && input && chat.bottom<=composer.top+1 && composer.bottom<nav.top+1
            && input.top>=composer.top && input.bottom<=composer.bottom && input.height>=24;
    }''', timeout=3000)
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1'), 'The phone layout should not scroll horizontally'


def expect_busy_lock(page):
    expect(page.locator('.rich-processing')).to_have_count(1)
    disabled = page.locator('.reply-followups button[data-followup],button.chat-next-question[data-followup]').evaluate_all('(items)=>items.map(item=>item.disabled)')
    assert disabled and all(disabled), 'Old suggestions and the latest next-question button must all lock during a run'


def click_primary(page):
    before = replies(page).count()
    page.locator('.chat-next-question').click()
    expect_busy_lock(page)
    return wait_turn(page, before)


def main_journey(page, lang):
    first = begin(page, lang)
    original_id = store_ids(first)[0]
    visible_name = first.locator('.ios-restaurant-name').first.inner_text()
    followup_contract(page)
    compare = click_primary(page)
    expect(compare).to_have_attribute('data-kind', 'compare')
    expect(compare.locator('.reply-comparison')).to_have_attribute('data-store-id', original_id)
    expect(compare.locator('.reply-comparison')).to_have_attribute('data-quantity', '1')
    expect(compare.locator('.reply-platform')).to_have_count(2)
    expect(page.locator('.ios-user-message').last).to_contain_text(visible_name)
    followup_contract(page)
    width = page.viewport_size['width']
    page.locator('.screen').screenshot(path=str(OUT / f'{lang}-{width}-comparison.png'))
    decision = click_primary(page)
    expect(decision).to_have_attribute('data-kind', 'decision')
    expect(decision.locator('.reply-decision')).to_have_attribute('data-store-id', original_id)
    taste = decision.inner_text().lower()
    assert ('不放香菜' in taste) if lang == 'zh' else ('không rau mùi' in taste)
    verify_and_close_order(page, original_id, 1)
    followup_contract(page)
    two = click_primary(page)
    expect(two).to_have_attribute('data-kind', 'compare')
    expect(two.locator('.reply-comparison')).to_have_attribute('data-store-id', original_id)
    expect(two.locator('.reply-comparison')).to_have_attribute('data-quantity', '2')
    actual = two.locator('.reply-platform').evaluate_all('(items)=>Object.fromEntries(items.map(item=>[item.dataset.platform,Number(item.dataset.total)]))')
    expected = page.evaluate('(id)=>Object.fromEntries(["grab","shopee"].map(key=>[key,wansoOffers.summary(wansoControls.storeFor(id),key,2).total]))', original_id)
    assert actual == expected
    followup_contract(page)
    # A guided path must leave the ordinary composer usable, with its exact
    # content becoming the next real user turn rather than a generated prompt.
    custom = '这家少辣，辣椒另外放。' if lang == 'zh' else 'Quán này ít cay, để riêng ớt nhé.'
    last = send(page, custom)
    expect(last).to_have_attribute('data-kind', 'decision')
    expect(last.locator('.reply-decision')).to_have_attribute('data-store-id', original_id)
    expect(last.locator('.reply-decision')).to_have_attribute('data-quantity', '2')
    expect(page.locator('.wanso-sheet')).not_to_be_visible()
    page.locator('.screen').screenshot(path=str(OUT / f'{lang}-{width}-guided-journey.png'))


def old_suggestion_keeps_restaurant(page, lang):
    first = begin(page, lang, nearby=True)
    original = store_ids(first)
    visible_name = first.locator('.ios-restaurant-name').first.inner_text()
    # Keep a stable locator to this answer; .last would instead point to the
    # newer ranking after the next turn arrives.
    old_primary = replies(page).nth(0).locator('.reply-followups button[data-followup]').first
    expect(old_primary).to_have_attribute('data-followup-store-id', original[0])
    ranked = send(page, '这些店哪家最便宜？' if lang == 'zh' else 'Trong các quán này, quán nào rẻ nhất?')
    ranked_ids = store_ids(ranked, '.reply-ranking-row')
    assert set(ranked_ids) == set(original)
    assert ranked_ids[0] != original[0], 'Fixture must reorder the first restaurant to exercise stale suggestions'
    before = replies(page).count()
    old_primary.click()
    result = wait_turn(page, before)
    expect(result).to_have_attribute('data-kind', 'compare')
    expect(result.locator('.reply-comparison')).to_have_attribute('data-store-id', original[0])
    expect(result.locator('.reply-store-name')).to_have_text(visible_name)
    expect(page.locator('.ios-user-message').last).to_contain_text(visible_name)
    # Changing the entire candidate group also removes the old restaurant from
    # name lookup's local list. The old chip must retain the exact branch ID,
    # not fall back to a shorter base restaurant name with different prices.
    before = replies(page).count()
    replies(page).nth(0).locator('.reply-followups button[data-followup="other-restaurants"]').click()
    replacement = wait_turn(page, before)
    expect(replacement).to_have_attribute('data-kind', 'discover')
    replacement_ids = store_ids(replacement)
    assert replacement_ids and original[0] not in replacement_ids, 'Fixture must replace the previously bound restaurant'
    before = replies(page).count()
    old_primary.click()
    restored = wait_turn(page, before)
    expect(restored).to_have_attribute('data-kind', 'compare')
    card = restored.locator('.reply-comparison')
    expect(card).to_have_attribute('data-store-id', original[0])
    expect(card.locator('.reply-store-name')).to_have_text(visible_name)
    expect(page.locator('.ios-user-message').last).to_contain_text(visible_name)
    quantity = int(card.get_attribute('data-quantity'))
    actual = card.locator('.reply-platform').evaluate_all('(items)=>Object.fromEntries(items.map(item=>[item.dataset.platform,Number(item.dataset.total)]))')
    expected = page.evaluate('([id,quantity])=>Object.fromEntries(["grab","shopee"].map(key=>[key,wansoOffers.summary(wansoControls.storeFor(id),key,quantity).total]))', [original[0], quantity])
    assert actual == expected, 'An old branch-specific suggestion must use that branch’s platform prices'


def rapid_double_click(page, lang):
    first = begin(page, lang)
    original_id = store_ids(first)[0]
    before = replies(page).count()
    page.locator('.chat-next-question').dblclick(delay=25)
    result = wait_turn(page, before)
    expect(result).to_have_attribute('data-kind', 'compare')
    expect(result.locator('.reply-comparison')).to_have_attribute('data-store-id', original_id)
    # Processing has finished; a duplicate event must not have enqueued another
    # user message or another pending run behind it.
    expect(page.locator('.rich-processing')).to_have_count(0)
    expect(page.locator('.ios-user-message')).to_have_count(2)
    expect(replies(page)).to_have_count(2)


def suggestions_preserve_draft(page, lang):
    first = begin(page, lang)
    identifier = store_ids(first)[0]
    field = page.locator('.ios-composer textarea')
    draft = '这家少辣，\n不放香菜。' if lang == 'zh' else 'Quán này ít cay,\nkhông rau mùi nhé.'
    field.fill(draft)
    before = replies(page).count()
    page.locator('.chat-next-question').click()
    expect_busy_lock(page)
    expect(field).to_have_value(draft)
    comparison = wait_turn(page, before)
    expect(comparison.locator('.reply-comparison')).to_have_attribute('data-store-id', identifier)
    expect(field).to_have_value(draft)
    expect(page.locator('.ios-composer .ios-send')).to_be_enabled()
    # Only the explicit manual Send consumes the draft, unchanged.
    before = replies(page).count()
    page.locator('.ios-composer .ios-send').click()
    decision = wait_turn(page, before)
    expect(page.locator('.ios-user-message').last).to_have_text(draft)
    expect(decision.locator('.reply-decision')).to_have_attribute('data-store-id', identifier)
    expect(page.locator('.wanso-sheet')).not_to_be_visible()
    expect(field).to_have_value('')
    # A chip on an old answer uses the same protection as the footer shortcut.
    second_draft = '改成两份，总预算150000đ。' if lang == 'zh' else 'Đổi thành 2 phần, ngân sách 150.000đ.'
    field.fill(second_draft)
    before = replies(page).count()
    replies(page).first.locator('.reply-followups button[data-followup]').first.click()
    expect_busy_lock(page)
    expect(field).to_have_value(second_draft)
    old_suggestion = wait_turn(page, before)
    expect(old_suggestion.locator('.reply-comparison')).to_have_attribute('data-store-id', identifier)
    expect(field).to_have_value(second_draft)
    expect(page.locator('.ios-composer .ios-send')).to_be_enabled()
    manual = send(page, second_draft)
    expect(manual.locator('.reply-comparison')).to_have_attribute('data-store-id', identifier)
    expect(manual.locator('.reply-comparison')).to_have_attribute('data-quantity', '2')
    expect(field).to_have_value('')


with sync_playwright() as p:
    browser = p.chromium.launch(headless=True)

    def case(name, lang, action, width=390):
        if FILTERS and not any(value in name for value in FILTERS):
            return
        context = browser.new_context(viewport={'width': width, 'height': 844}, reduced_motion='reduce')
        page = context.new_page()
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        try:
            page.goto(BASE + f'prototypes/wanso/?embed=1&device=1&lang={lang}#home', wait_until='networkidle')
            action(page, lang)
            assert not errors, errors
            passed.append(name)
        except Exception as error:
            entry = {'case': name, 'error': str(error)[:1800]}
            try:
                entry['kinds'] = replies(page).evaluate_all('(items)=>items.map(item=>item.dataset.kind)')
                entry['user_messages'] = page.locator('.ios-user-message').all_text_contents()
                page.locator('.screen').screenshot(path=str(OUT / (name + '.png')))
            except Exception:
                pass
            failed.append(entry)
        finally:
            context.close()

    for lang in ['zh', 'vi']:
        for width in [320, 390]:
            case(f'{lang}-{width}-primary-journey', lang, main_journey, width)
        case(f'{lang}-old-suggestion', lang, old_suggestion_keeps_restaurant)
        case(f'{lang}-double-click', lang, rapid_double_click)
        case(f'{lang}-draft-preserved', lang, suggestions_preserve_draft)
    browser.close()

report = {'passed': len(passed), 'failed': len(failed), 'checks': passed, 'failures': failed}
(OUT / 'checks.json').write_text(json.dumps(report, ensure_ascii=False, indent=2))
print(json.dumps(report, ensure_ascii=False, indent=2))
raise SystemExit(1 if failed else 0)
