import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const localRequire = createRequire(import.meta.url);
const testDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(testDir, "..");
const artifactDir = path.join(testDir, "artifacts");

function findPlaywright() {
  for (const request of [process.env.PLAYWRIGHT_MODULE, "playwright"].filter(Boolean)) {
    try { return localRequire(request); } catch (_) { /* 继续查找本机缓存。 */ }
  }
  const cacheRoot = process.env.npm_config_cache
    || (process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, "npm-cache") : null)
    || (process.env.HOME ? path.join(process.env.HOME, ".npm") : null);
  const npxRoot = cacheRoot && path.join(cacheRoot, "_npx");
  if (npxRoot && fs.existsSync(npxRoot)) {
    for (const entry of fs.readdirSync(npxRoot, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const packageDir = path.join(npxRoot, entry.name, "node_modules", "playwright");
      try { return localRequire(packageDir); } catch (_) { /* 继续查找。 */ }
    }
  }
  throw new Error("未找到 Playwright；请先运行 npx playwright --version 预热缓存。");
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function launchBrowser(chromium) {
  try { return await chromium.launch({ headless: true }); }
  catch (error) {
    if (!String(error?.message).includes("Executable doesn't exist")) throw error;
    return chromium.launch({ channel: "chrome", headless: true });
  }
}

const { chromium } = findPlaywright();
const browser = await launchBrowser(chromium);
const results = [];

try {
  fs.mkdirSync(artifactDir, { recursive: true });
  for (const viewport of [
    { width: 1440, height: 900, name: "desktop" },
    { width: 844, height: 390, name: "mobile" },
  ]) {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    await page.addInitScript(() => {
      let seed = 0x5eeda11;
      Math.random = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 0x100000000;
      };
    });
    await page.goto(pathToFileURL(path.join(projectRoot, "index.html")).href, { waitUntil: "load" });
    await page.locator('#role-options [data-role="lord"]').click();
    await page.locator('#general-options [data-general="caocao"]').click();
    await page.locator("#start-btn").click();
    await page.locator("#player-hand .playing-card").first().waitFor({ state: "visible" });

    const cards = page.locator("#player-hand .playing-card");
    assert(await cards.count() === 20, `${viewport.name}：开局手牌不是20张`);
    const selectedIndices = [2, 6, 10, 14];
    for (const index of selectedIndices) await cards.nth(index).click();

    const selectionState = await cards.evaluateAll((nodes) => nodes.map((node, index) => ({
      index,
      selected: node.classList.contains("selected"),
      order: node.dataset.selectionOrder,
      ariaPressed: node.getAttribute("aria-pressed"),
      badge: node.querySelector(".selection-order")?.textContent?.trim() || "",
    })).filter((item) => item.selected));
    assert(selectionState.length === 4, `${viewport.name}：连续点击后应选中4张，实际${selectionState.length}张`);
    assert(selectionState.map((item) => item.order).join(",") === "1,2,3,4",
      `${viewport.name}：选择顺序标记错误`);
    assert(selectionState.every((item) => item.ariaPressed === "true" && item.badge === item.order),
      `${viewport.name}：选择状态与可见序号不同步`);

    const hitTest = await cards.evaluateAll((nodes) => nodes.map((node, index) => {
      const rect = node.getBoundingClientRect();
      const hit = document.elementFromPoint(rect.left + rect.width / 2, rect.top + Math.min(18, rect.height / 2));
      return { index, ownsHit: hit === node || node.contains(hit) };
    }));
    assert(hitTest.every((item) => item.ownsHit),
      `${viewport.name}：存在被相邻牌遮挡的点击槽位：${hitTest.filter((item) => !item.ownsHit).map((item) => item.index + 1).join("、")}`);

    // 从已选牌中间撤销，确认相邻已选牌不会抢占点击。
    await cards.nth(selectedIndices[1]).click();
    assert(await cards.nth(selectedIndices[1]).getAttribute("aria-pressed") === "false",
      `${viewport.name}：已选牌无法再次点击撤销`);
    await cards.nth(selectedIndices[1]).click();
    assert(await cards.nth(selectedIndices[1]).getAttribute("aria-pressed") === "true",
      `${viewport.name}：撤销后无法重新选择`);

    const screenshot = path.join(artifactDir, `hand-selection-${viewport.name}.png`);
    await page.screenshot({ path: screenshot, fullPage: false, animations: "disabled" });
    results.push({ viewport, selectionState, screenshot });
    await page.close();
  }
  console.log(JSON.stringify({ status: "PASS", results }, null, 2));
} catch (error) {
  console.error(`FAIL ${error.stack || error.message}`);
  process.exitCode = 1;
} finally {
  await browser.close();
}
