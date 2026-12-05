import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { createServer } from "vite";
const server = await createServer({ server: { host: "127.0.0.1", port: 0 } });
await server.listen();
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  args: process.env.CHROMIUM_ARGS ? JSON.parse(process.env.CHROMIUM_ARGS) : [],
});
try {
  for (const width of [390, 1366]) {
    const page = await browser.newPage({ viewport: { width, height: 850 } });
    await page.goto(server.resolvedUrls.local[0]);
    await page.getByRole("heading", { name: "Sign in" }).waitFor();
    await page.getByRole("button", { name: "Create account" }).click();
    await page.getByRole("heading", { name: "Create account" }).waitFor();
    const theme = page.getByRole("button", { name: /^(Dark|Light) theme$/ });
    const before = await theme.innerText();
    await theme.click();
    assert.notEqual(await theme.innerText(), before);
    await page.getByRole("button", { name: "Reset password" }).click();
    await page.getByRole("heading", { name: "Reset password" }).waitFor();
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      ),
      false,
    );
    console.log(
      width +
        "px: account navigation, theme and password recovery form passed.",
    );
  }
} finally {
  await browser.close();
  await server.close();
}
