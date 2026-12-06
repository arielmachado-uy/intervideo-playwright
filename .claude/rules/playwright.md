# Playwright + TypeScript rules (basic)

If a rule conflicts with the repo's existing conventions, follow the repo.

## Project context

- App under test:
- Base URL / environments:
- How to run the tests:
- Existing conventions (folders, page objects, fixtures, naming):
- Out of scope:

## Rules

### Locators
1. Use `getByTestId` or `getByRole` (with an accessible `name`) first. Fall back to `getByLabel` / `getByText`, and use CSS only as a last resort. No XPath.
2. If a locator matches more than one element, make it more specific. Don't hide the problem with `.first()` or `.nth()`.

### Waiting and assertions
3. Never use `waitForTimeout`. Wait for a condition, not for time.
4. Use web-first assertions: `await expect(locator).toBeVisible()`, not `expect(await locator.isVisible()).toBe(true)`.
5. For computed values that are not a locator (arrays, sorted lists, counts), use `expect.poll`.
6. Register `waitForResponse` before the action that triggers it, and await it after. Match on the path (and method if needed), not a loose substring.
7. After every action that changes state, assert the visible result before the next step.
8. Never use `{ force: true }` to get past an element that can't be clicked.

### Test design
9. Tests are independent. Each one passes alone, in any order and in parallel, and creates the data it needs.
10. Use descriptive names that state the behavior: `'search with no matches shows empty state'`, not `'test search 2'`.
11. Test one behavior per test, and keep logic (`if`, loops, `try/catch`) out of tests.

### Structure
12. Page objects hold `readonly` locators and actions named after user intent. Assertions go in the test.
13. Inject page objects through fixtures (`test.extend`), not `new XPage(page)` inside tests.
14. Use `baseURL` in the config and relative paths in tests. Read credentials from `.env`, which is never committed.
15. Mock with `page.route` only for third-party services or states that are hard to produce (errors, empty lists). Register the route before the action.

### Before calling it done
- Run the test and see it pass, then break the assertion once to confirm it can fail.
- Don't leave `test.only`, `page.pause()` or debug `console.log` behind.
