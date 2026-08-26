import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const localRequire = createRequire(import.meta.url);
const testDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(testDir, "..");
const artifactDir = path.join(testDir, "artifacts");
const viewportMatch = /^(\d+)x(\d+)$/.exec(process.env.DESKTOP_VIEWPORT || "1440x900");
if (!viewportMatch) throw new Error("DESKTOP_VIEWPORT 应为 1440x900 这类格式");
const viewportWidth = Number(viewportMatch[1]);
const viewportHeight = Number(viewportMatch[2]);
const viewportLabel = `${viewportWidth}x${viewportHeight}`;

function findPlaywright() {
  const attempts = process.env.PLAYWRIGHT_MODULE
    ? [process.env.PLAYWRIGHT_MODULE, "playwright"]
    : ["playwright"];

  for (const request of attempts) {
    try {
      return localRequire(request);
    } catch (_) {
      // 继续尝试本机 npx 缓存，避免给项目新增依赖。
    }
  }

  const cacheRoot = process.env.npm_config_cache
    || (process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, "npm-cache") : null)
    || (process.env.HOME ? path.join(process.env.HOME, ".npm") : null);
  const npxRoot = cacheRoot && path.join(cacheRoot, "_npx");
  if (npxRoot && fs.existsSync(npxRoot)) {
    for (const entry of fs.readdirSync(npxRoot, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const packageDir = path.join(npxRoot, entry.name, "node_modules", "playwright");
      if (!fs.existsSync(path.join(packageDir, "package.json"))) continue;
      try {
        return localRequire(packageDir);
      } catch (_) {
        // 缓存可能不完整，继续查找。
      }
    }
  }

  throw new Error("未找到 Playwright；请先运行 npx playwright --version 预热缓存。");
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function launchBrowser(chromium) {
  try {
    return await chromium.launch({ headless: true });
  } catch (error) {
    if (!String(error?.message).includes("Executable doesn't exist")) throw error;
    return chromium.launch({ channel: "chrome", headless: true });
  }
}

async function pageMetrics(page) {
  return page.evaluate(() => ({
    viewport: { width: innerWidth, height: innerHeight },
    document: {
      width: document.documentElement.scrollWidth,
      height: document.documentElement.scrollHeight,
      clientWidth: document.documentElement.clientWidth,
      clientHeight: document.documentElement.clientHeight,
    },
  }));
}

async function box(page, selector) {
  const locator = page.locator(selector);
  assert(await locator.isVisible(), `${selector} 不可见`);
  const bounds = await locator.boundingBox();
  assert(bounds, `${selector} 没有有效尺寸`);
  return bounds;
}

function intersectionArea(a, b) {
  const width = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x));
  const height = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
  return width * height;
}

function assertInside(bounds, width, height, selector) {
  const tolerance = 1;
  assert(bounds.x >= -tolerance, `${selector} 左侧被裁切：x=${bounds.x.toFixed(1)}`);
  assert(bounds.y >= -tolerance, `${selector} 顶部被裁切：y=${bounds.y.toFixed(1)}`);
  assert(bounds.x + bounds.width <= width + tolerance, `${selector} 右侧被裁切`);
  assert(bounds.y + bounds.height <= height + tolerance, `${selector} 底部被裁切`);
}

const { chromium } = findPlaywright();
const browser = await launchBrowser(chromium);
const page = await browser.newPage({
  viewport: { width: viewportWidth, height: viewportHeight },
  deviceScaleFactor: 1,
});
const consoleErrors = [];
const pageErrors = [];
page.on("console", (message) => {
  if (message.type() === "error") consoleErrors.push(message.text());
});
page.on("pageerror", (error) => pageErrors.push(error.message));

await page.addInitScript(() => {
  let seed = 0x5eeda11;
  Math.random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
});

try {
  fs.mkdirSync(artifactDir, { recursive: true });
  await page.goto(pathToFileURL(path.join(projectRoot, "index.html")).href, { waitUntil: "load" });
  await page.evaluate(() => document.fonts?.ready);

  // 开始页选择完整状态，更能验证三张原创武将图集的裁切与可读性。
  await page.locator('#role-options [data-role="lord"]').click();
  await page.locator('#general-options [data-general="caocao"]').click();
  await page.waitForTimeout(300);

  const startMetrics = await pageMetrics(page);
  assert(startMetrics.document.width <= startMetrics.viewport.width + 1, "开始页出现横向滚动");
  assert(startMetrics.document.height <= startMetrics.viewport.height + 1, `开始页首屏需滚动：${startMetrics.document.height}px`);

  for (const selector of [
    "#start-screen",
    ".setup-panel",
    "#role-options",
    "#general-options",
    "#start-btn",
  ]) {
    assertInside(await box(page, selector), viewportWidth, viewportHeight, selector);
  }

  const atlasIssues = await page.locator("#general-options .general-mark").evaluateAll((marks) => marks
    .filter((mark) => getComputedStyle(mark).backgroundImage === "none")
    .map((mark) => mark.dataset.general || mark.textContent.trim()));
  assert(atlasIssues.length === 0, `开始页武将图集未加载：${atlasIssues.join("、")}`);

  await page.screenshot({
    path: path.join(artifactDir, `bc-start-${viewportLabel}.png`),
    fullPage: false,
    animations: "disabled",
  });

  await page.locator("#start-btn").click();
  await page.waitForTimeout(500);
  await page.evaluate(() => document.fonts?.ready);

  const gameMetrics = await pageMetrics(page);
  assert(gameMetrics.document.width <= gameMetrics.viewport.width + 1, "牌桌出现横向滚动");
  assert(gameMetrics.document.height <= gameMetrics.viewport.height + 1, `牌桌首屏需滚动：${gameMetrics.document.height}px`);

  const selectors = [
    ".topbar",
    ".table-layout",
    "#seat-1",
    "#seat-2",
    ".center-stage",
    "#multiplier-label",
    ".player-zone",
    "#player-identity",
    "#player-hand",
    "#skill-btn",
    ".main-controls",
  ];
  if (viewportWidth > 1120) selectors.push(".multiplier-panel");
  const boxes = {};
  for (const selector of selectors) {
    boxes[selector] = await box(page, selector);
    assertInside(boxes[selector], viewportWidth, viewportHeight, selector);
  }

  assert(intersectionArea(boxes["#player-hand"], boxes[".main-controls"]) === 0,
    "手牌区与主操作按钮发生重叠");
  assert(intersectionArea(boxes["#player-identity"], boxes["#player-hand"]) === 0,
    "玩家身份与手牌区发生重叠");

  const cardCount = await page.locator("#player-hand .playing-card").count();
  assert(cardCount === 20, `曹操作为霸主开局应有20张牌，实际 ${cardCount}`);
  for (let index = 0; index < cardCount; index += 1) {
    const cardBounds = await page.locator("#player-hand .playing-card").nth(index).boundingBox();
    assert(cardBounds, `第 ${index + 1} 张手牌不可见`);
    assertInside(cardBounds, viewportWidth, viewportHeight, `第 ${index + 1} 张手牌`);
  }

  const gamePortraitIssues = await page.locator(".seat .portrait-base, #player-identity .portrait-base")
    .evaluateAll((marks) => marks
      .filter((mark) => getComputedStyle(mark).backgroundImage === "none")
      .map((mark) => mark.dataset.general || mark.textContent.trim()));
  assert(gamePortraitIssues.length === 0, `牌桌武将图集未加载：${gamePortraitIssues.join("、")}`);

  const tinyText = await page.evaluate(() => [...document.querySelectorAll("body *")]
    .filter((element) => {
      if (!(element instanceof HTMLElement)) return false;
      const style = getComputedStyle(element);
      const rect = element.getBoundingClientRect();
      const ownText = [...element.childNodes]
        .filter((node) => node.nodeType === Node.TEXT_NODE)
        .map((node) => node.textContent.trim())
        .join("");
      return ownText && style.display !== "none" && style.visibility !== "hidden"
        && rect.width > 0 && rect.height > 0 && parseFloat(style.fontSize) < 12;
    })
    .map((element) => ({
      tag: element.tagName.toLowerCase(),
      className: element.className,
      text: element.textContent.trim().slice(0, 32),
      size: getComputedStyle(element).fontSize,
    }))
    .slice(0, 20));

  assert(pageErrors.length === 0, `页面运行错误：${pageErrors.join(" | ")}`);
  assert(consoleErrors.length === 0, `控制台错误：${consoleErrors.join(" | ")}`);

  await page.screenshot({
    path: path.join(artifactDir, `bc-desktop-${viewportLabel}.png`),
    fullPage: false,
    animations: "disabled",
  });

  console.log(JSON.stringify({
    status: "PASS",
    startMetrics,
    gameMetrics,
    cardCount,
    tinyText,
    screenshots: [
      path.join(artifactDir, `bc-start-${viewportLabel}.png`),
      path.join(artifactDir, `bc-desktop-${viewportLabel}.png`),
    ],
  }, null, 2));
} catch (error) {
  await page.screenshot({
    path: path.join(artifactDir, `bc-desktop-${viewportLabel}-qa-failure.png`),
    fullPage: true,
    animations: "disabled",
  }).catch(() => {});
  console.error(`FAIL ${error.stack || error.message}`);
  process.exitCode = 1;
} finally {
  await browser.close();
}
