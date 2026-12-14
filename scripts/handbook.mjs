import assert from 'node:assert/strict';

/** @param {import('@forgeax/engine/devkit').PlayContext} play */
export default async function handbook(play) {
  const page = play.page;
  const read = 'blood-ante.compatibility';
  const button = name => page.getByRole('button', { name, exact: true });
  const book = page.locator('dialog.ba-guide[open]');
  const settled = () => book.locator('.ba-turn').waitFor({ state:'detached', timeout:4000 });
  const prev = book.locator('button.ba-prev');
  const next = book.locator('button.ba-next');
  const readChapter = async (selector, count) => {
    assert.ok(await prev.isHidden());
    const titles = [];
    do {
      await settled();
      const visible = book.locator('.ba-spread > .ba-sheet:not([hidden]) .ba-writing ' + selector);
      const names = await visible.allTextContents();
      assert.ok(await book.locator('.ba-spread > .ba-sheet:not([hidden]) .ba-writing > *').count() > 0);
      titles.push(...names);
      assert.ok(titles.length <= count, 'duplicate or looping pages');
      if (await next.isHidden()) break;
      assert.match(await next.innerText(), /\d{2}/);
      await button('下一页').click();
    } while (true);
    assert.equal(new Set(titles).size, count);
    assert.equal(await next.isHidden(), true);
    while (await prev.isVisible()) {
      await button('上一页').click();
      await settled();
    }
  };
  for (const reload of [false, true]) {
    if (reload) await play.reload();
    await play.waitFor(s => s.contractVisible, { read, timeoutMs: 30000 });
    await button('血契手册').click();
    await book.waitFor({ state: 'visible' });
    assert.equal(await book.getAttribute('data-page'), '规则');
    assert.ok(await book.locator('section').count() > 1);
    await play.screenshot(reload ? 'rules-after-reload' : 'rules');
    await readChapter('.ba-rule h3', 12);
    for (const [tab, count] of [['道具图鉴', 8], ['王牌图鉴', 14]]) {
      await button(tab).click();
      assert.equal(await book.locator('article').count(), count);
      await readChapter('article h3', count);
      if (!reload) await play.screenshot(count === 8 ? 'items' : 'trumps');
    }
    await button('规则').click();
    await button('王牌图鉴').click();
    await button('道具图鉴').click();
    assert.equal(await book.getAttribute('data-page'), '道具图鉴');
    await button('关闭 ESC').click();
    await book.waitFor({ state: 'hidden' });
    await button('血契手册').focus();
    await page.keyboard.press('Enter');
    await book.waitFor({ state: 'visible' });
    assert.equal(await book.getAttribute('data-page'), '规则');
    assert.equal(await page.locator('dialog.ba-guide').count(), 1);
    await page.keyboard.press('Escape');
    await book.waitFor({ state: 'hidden' });
    assert.equal(await page.getByText(/手册加载失败/).count(), 0);
  }
  await play.screenshot('back-to-menu');
  return { rules: true, items: 8, trumps: 14, reopened: true, reloaded: true };
}
