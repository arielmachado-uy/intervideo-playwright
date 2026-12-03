/**
 * DRILL 01: Locators
 * ==================
 *
 * Goal: pick locators the way a senior reviewer expects, and read locator errors calmly.
 *
 * How to work:
 *   1. Change `test.fixme(` to `test(` in the exercise you are working on.
 *   2. Replace each TODO with code. Run it, read the output, iterate.
 *   3. When every exercise passes, compare your locators with the rules below.
 *
 * How to run (stop any `npm run app` first when using BUGS: the config starts its own server):
 *   npm run drill                                                     # healthy app: all your exercises pass
 *   BUGS=duplicate-vote-button npm run drill -- -g "rendered once"    # exercise 1 must FAIL with your message
 *   BUGS=cookie-banner npm run drill -- -g "cookie banner"            # exercise 2 must still PASS
 *   npm run drill:ui                                                  # UI mode (tick "setup" + "drills")
 * One bug at a time, and only the exercise it targets: the other exercises aren't meant to
 * survive those bugs (e.g. exercise 1 has no banner handler, so it would time out after 30 s).
 *
 * Rules (same as the framework):
 *   - getByRole → getByLabel → getByText → getByTestId → CSS. No XPath.
 *   - No .first(), .last() or .nth() to silence strict mode.
 *   - No waitForTimeout / waitForSelector / page.$.
 *   - Assertions in the test, not in page objects.
 *
 * Available fixtures (see tests/fixtures/index.ts): page, watchPage, adminPage, polls, eventId.
 */
import { test, expect } from '../tests/fixtures';
import { storageState } from '../tests/support/env';

test.describe('Drill 01: locators (viewer)', () => {
  /**
   * EXERCISE 1: strict mode as a bug detector
   *
   * With BUGS=duplicate-vote-button every option button is rendered twice.
   * Write ONE test that:
   *   - passes on the healthy app (votes "A" and checks the result for "A"), and
   *   - fails with the bug, with an error message that a developer would understand
   *     without opening the code (hint: the second argument of expect()).
   *
   * Think about it (answer in a comment at the end of the test):
   *   - Why is .first() the wrong fix here, even though it would make the test green?
   *   - Is this a bug in the app or in the test? What would you write in the bug report?
   */
  test.fixme('votes once when each option is rendered once', async ({ watchPage, polls, eventId }) => {
    await polls.create({ question: 'Pick one', options: ['A', 'B'], start: true });
    await watchPage.goto(eventId);

    // TODO 1a: build the locator for option "A" (reuse the page object if it fits).

    // TODO 1b: guard: assert there is exactly one such button, with a custom message.

    // TODO 1c: vote and assert the result row for "A" shows 1 vote.
    //          Locate the row by its content, not by position.

    // ANSWERS:
    // - Why not .first()?
    // - App or test? Bug report title:
  });

  /**
   * EXERCISE 2: an overlay that may or may not appear
   *
   * With BUGS=cookie-banner a banner covers the poll until "Accept cookies" is clicked.
   * Without the bug, there is no banner. Your test must pass in BOTH cases, and must not
   * contain an `if (await banner.isVisible())`.
   *
   * Hint: look up page.addLocatorHandler() in the Playwright docs.
   *
   * Think about it:
   *   - Run it with the bug and WITHOUT your handler first. Copy the key line of the error here.
   *     Which part of the call log tells you something is covering the button?
   *   - Why is `if (await banner.isVisible())` racy?
   *   - The guide suggests locator.or() for "a modal that sometimes appears".
   *     Why doesn't .or() fit well here? (hint: is the button hidden or just covered?)
   */
  test.fixme('votes even if a cookie banner covers the poll', async ({ page, watchPage, polls, eventId }) => {
    await polls.create({ question: 'Pick one', options: ['A', 'B'], start: true });

    // TODO 2a: register the handler for the banner (where in the test should it go, and why?).

    await watchPage.goto(eventId);

    // TODO 2b: vote "B" and assert the results list is shown.

    // ANSWERS:
    // - Error line without the handler:
    // - Why is isVisible() racy?
    // - Why not .or() here?
  });

  /**
   * EXERCISE 3: a locator inside an overlay
   *
   * The "Shop this look" overlay shows a shopping ad once the video reaches its second. The ad
   * (second 5) and the seek are given to you; we'll see why seek and not the clock in section 6.
   * First use "Pick locator" in UI mode on the "Buy now" link and paste what it suggests.
   * Then write your own locator, scoped to the overlay, and assert the link is visible.
   *
   * Think about it:
   *   - Is the Pick locator suggestion the same as yours? Which one would you keep and why?
   */
  test.fixme('shows the shop link after second 5', async ({ watchPage, ads, eventId }) => {
    await ads.create({ product: 'Red jacket', price: 89, url: 'https://shop.example.com/red-jacket', showAt: 5 });
    await watchPage.gotoWithAds(eventId);
    await watchPage.video.evaluate((v: HTMLVideoElement) => { v.currentTime = 6; });

    // TODO 3a: paste the Pick locator suggestion as a comment:
    // Pick locator said:

    // TODO 3b: your locator (scoped to the overlay) + assertion.
  });
});

test.describe('Drill 01: locators (admin)', () => {
  test.use({ storageState: storageState.admin });

  /**
   * EXERCISE 4: filter by what a row HAS, not only by its text
   *
   * There are two polls with the SAME question in your event: one active, one draft.
   * Close the active one through the UI.
   *
   * Rules: no .nth(); the solution must still work if the rows come in a different order.
   * Use .filter({ has: ... }) at least once (you may combine it with hasText).
   *
   * Think about it:
   *   - Why does `hasText: 'active'` alone risk matching the wrong row in a real app?
   *   - getByRole has a `disabled` option. Could you use it here? Would you?
   */
  test.fixme('closes the active poll when two polls share the same question', async ({ adminPage, polls, eventId }) => {
    const question = `Encore song? [${eventId}]`;
    await polls.create({ question, options: ['Yes', 'No'], start: true });
    await polls.create({ question, options: ['Yes', 'No'] });
    await adminPage.goto();

    // TODO 4a: locate the row of the ACTIVE poll with that question.

    // TODO 4b: click its "Close" button.

    // TODO 4c: assert that row is now closed, and that the draft one is still a draft.
    //          (careful: after closing, the "active" row is no longer active. How do you find it again?)

    // ANSWERS:
    // - Why not hasText: 'active' alone?
    // - disabled option, yes or no?
  });
});
