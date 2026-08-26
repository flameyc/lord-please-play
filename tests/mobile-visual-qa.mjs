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

function intersectionArea(a, b) {
  const width = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x));
  const height = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
  return width * height;
}

function insideViewport(bounds, width, height, tolerance = 1) {
  return bounds
    && bounds.x >= -tolerance
    && bounds.y >= -tolerance
    && bounds.x + bounds.width <= width + tolerance
    && bounds.y + bounds.height <= height + tolerance;
}

async function launchBrowser(chromium) {
  try {
    return await chromium.launch({ headless: true });
  } catch (error) {
    if (!String(error?.message).includes("Executable doesn't exist")) throw error;
    return chromium.launch({ channel: "chrome", headless: true });
  }
}

async function openPage(browser, viewport) {
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: 1,
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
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
  await page.goto(pathToFileURL(path.join(projectRoot, "index.html")).href, { waitUntil: "load" });
  await page.evaluate(() => document.fonts?.ready);
  return { context, page, consoleErrors, pageErrors };
}

async function measure(page, selectors) {
  const output = {};
  for (const selector of selectors) {
    const locator = page.locator(selector);
    output[selector] = {
      visible: await locator.isVisible(),
      box: await locator.boundingBox(),
    };
  }
  return output;
}

async function clickVisibleCardPoint(page, locator) {
  const point = await locator.evaluate((card) => {
    const rect = card.getBoundingClientRect();
    const left = Math.max(0, rect.left + 2);
    const right = Math.min(innerWidth, rect.right - 2);
    const top = Math.max(0, rect.top + 2);
    const bottom = Math.min(innerHeight, rect.bottom - 2);
    for (let y = top; y <= bottom; y += 4) {
      for (let x = left; x <= right; x += 4) {
        const hit = document.elementFromPoint(x, y);
        if (hit === card || (hit && card.contains(hit))) return { x, y };
      }
    }
    return null;
  });
  assert(point, "层叠手牌没有任何可触达像素");
  await page.mouse.click(point.x, point.y);
}

async function inspectViewport(browser, viewport, writeFinalScreenshots = false) {
  const { width, height } = viewport;
  const suffix = `${width}x${height}`;
  const { context, page, consoleErrors, pageErrors } = await openPage(browser, viewport);
  const warnings = [];

  try {
    await page.locator('#role-options [data-role="lord"]').click();
    await page.locator('#general-options [data-general="caocao"]').click();
    await page.waitForTimeout(250);

    const start = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      scrollHeight: document.documentElement.scrollHeight,
      clientWidth: document.documentElement.clientWidth,
      clientHeight: document.documentElement.clientHeight,
    }));
    assert(start.scrollWidth <= width + 1, `${suffix} 开始页出现横向溢出：${start.scrollWidth}px`);
    assert(start.scrollHeight <= height + 1, `${suffix} 开始页出现纵向溢出：${start.scrollHeight}px`);

    const startSelectors = ["#start-screen", ".setup-panel", "#role-options", "#general-options", "#start-btn"];
    const startBoxes = await measure(page, startSelectors);
    for (const selector of startSelectors) {
      assert(startBoxes[selector].visible, `${suffix} 开始页 ${selector} 不可见`);
      assert(insideViewport(startBoxes[selector].box, width, height), `${suffix} 开始页 ${selector} 被裁切`);
    }
    const startTarget = startBoxes["#start-btn"].box;
    if (startTarget.width < 44 || startTarget.height < 44) {
      warnings.push(`#start-btn 触控尺寸 ${startTarget.width.toFixed(0)}×${startTarget.height.toFixed(0)}，低于 44×44`);
    }
    assert(startTarget.width >= 34 && startTarget.height >= 34, `${suffix} #start-btn 触控目标小于 34×34`);

    if (writeFinalScreenshots) {
      await page.screenshot({
        path: path.join(artifactDir, "bc-start-mobile-844x390.png"),
        fullPage: false,
        animations: "disabled",
      });
    }

    await page.locator("#start-btn").click();
    await page.waitForTimeout(450);
    await page.evaluate(() => document.fonts?.ready);

    const game = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      scrollHeight: document.documentElement.scrollHeight,
      clientWidth: document.documentElement.clientWidth,
      clientHeight: document.documentElement.clientHeight,
    }));
    assert(game.scrollWidth <= width + 1, `${suffix} 牌桌出现横向溢出：${game.scrollWidth}px`);
    assert(game.scrollHeight <= height + 1, `${suffix} 牌桌出现纵向溢出：${game.scrollHeight}px`);

    assert(await page.locator(".battle-log-wrap").isHidden(), `${suffix} 左侧军情 rail 未隐藏`);
    assert(await page.locator(".rules-rail").isHidden(), `${suffix} 右侧规则 rail 未隐藏`);

    const coreSelectors = [
      ".topbar", ".table-layout", "#seat-1", "#seat-2", ".center-stage",
      "#multiplier-label", ".player-zone", "#player-identity", "#player-hand",
      "#skill-btn", ".main-controls", "#pass-btn", "#hint-btn", "#play-btn",
    ];
    const boxes = await measure(page, coreSelectors);
    for (const selector of coreSelectors) {
      assert(boxes[selector].visible, `${suffix} ${selector} 不可见`);
      const tolerance = selector === "#player-hand" ? 10 : 3;
      assert(insideViewport(boxes[selector].box, width, height, tolerance), `${suffix} ${selector} 被裁切：${JSON.stringify(boxes[selector].box)}`);
    }

    const noOverlapPairs = [
      ["#seat-1", "#seat-2"],
      ["#player-identity", "#player-hand"],
      ["#player-hand", ".main-controls"],
      ["#skill-btn", ".main-controls"],
      ["#seat-1", ".player-zone"],
      ["#seat-2", ".player-zone"],
    ];
    for (const [a, b] of noOverlapPairs) {
      const area = intersectionArea(boxes[a].box, boxes[b].box);
      assert(area <= 0.5, `${suffix} ${a} 与 ${b} 重叠 ${area.toFixed(1)}px²`);
    }

    for (const selector of ["#skill-btn", "#pass-btn", "#hint-btn", "#play-btn", "#restart-btn", "#help-btn"]) {
      const locator = page.locator(selector);
      const target = await locator.boundingBox();
      if (target && (target.width < 44 || target.height < 44)) {
        warnings.push(`${selector} 触控尺寸 ${target.width.toFixed(0)}×${target.height.toFixed(0)}，低于 44×44`);
      }
      assert(target && target.width >= 34 && target.height >= 34, `${suffix} ${selector} 触控目标小于 34×34`);
    }

    const cardCount = await page.locator("#player-hand .playing-card").count();
    assert(cardCount === 20, `${suffix} 曹操作为霸主开局应有20张牌，实际 ${cardCount}`);
    let maxCardBottomOverflow = 0;
    for (let index = 0; index < cardCount; index += 1) {
      const cardBounds = await page.locator("#player-hand .playing-card").nth(index).boundingBox();
      assert(cardBounds && cardBounds.x >= -1 && cardBounds.x + cardBounds.width <= width + 1,
        `${suffix} 第 ${index + 1} 张手牌横向被裁切：${JSON.stringify(cardBounds)}`);
      maxCardBottomOverflow = Math.max(maxCardBottomOverflow, cardBounds.y + cardBounds.height - height);
      assert(cardBounds.y + cardBounds.height <= height + 20,
        `${suffix} 第 ${index + 1} 张手牌底部裁切超过 20px：${JSON.stringify(cardBounds)}`);
      const controlOverlap = intersectionArea(cardBounds, boxes[".main-controls"].box);
      if (controlOverlap > 0.5) {
        warnings.push(`第 ${index + 1} 张手牌与 .main-controls 重叠 ${controlOverlap.toFixed(0)}px²`);
      }
    }
    if (maxCardBottomOverflow > 3) {
      warnings.push(`手牌扇面最多向视口底部延伸 ${maxCardBottomOverflow.toFixed(1)}px`);
    }

    const multiplierOverlap = intersectionArea(boxes["#multiplier-label"].box, boxes["#seat-2"].box);
    if (multiplierOverlap > 0.5) {
      warnings.push(`#multiplier-label 与 #seat-2 重叠 ${multiplierOverlap.toFixed(0)}px²`);
    }

    if (writeFinalScreenshots) {
      await page.screenshot({
        path: path.join(artifactDir, "bc-mobile-844x390.png"),
        fullPage: false,
        animations: "disabled",
      });
    } else {
      await page.screenshot({
        path: path.join(artifactDir, `bc-mobile-${suffix}-diagnostic.png`),
        fullPage: false,
        animations: "disabled",
      });
    }

    // 关键点击流：技能 → 提示 → 最小单张 → 出牌 → 等待 → 不出。
    await page.waitForFunction(() => !document.querySelector("#hint-btn")?.disabled, null, { timeout: 5000 });
    assert(await page.locator("#skill-btn").evaluate((el) => el.classList.contains("ready")), `${suffix} 技能未显示就绪态`);
    await page.locator("#skill-btn").click();
    assert(await page.locator("#skill-btn").evaluate((el) => el.classList.contains("active")), `${suffix} 技能点击后未激活`);
    await page.locator("#hint-btn").click();
    assert(await page.locator("#player-hand .playing-card.selected").count() > 0, `${suffix} 提示未选择牌`);
    while (await page.locator("#player-hand .playing-card.selected").count()) {
      // 手牌按斗地主惯例层叠，寻找该牌真实露出的像素再模拟触摸。
      await clickVisibleCardPoint(page, page.locator("#player-hand .playing-card.selected").first());
    }
    await page.locator("#player-hand .playing-card").last().click();
    await page.locator("#play-btn").click();
    await page.waitForFunction(() => document.querySelector("#skill-btn")?.disabled, null, { timeout: 3000 });
    await page.waitForFunction(() => {
      const hint = document.querySelector("#hint-btn");
      const pass = document.querySelector("#pass-btn");
      return hint && pass && !hint.disabled && !pass.disabled;
    }, null, { timeout: 10000 });
    await page.locator("#pass-btn").click();
    await page.waitForTimeout(150);

    assert(pageErrors.length === 0, `${suffix} 页面运行错误：${pageErrors.join(" | ")}`);
    assert(consoleErrors.length === 0, `${suffix} 控制台错误：${consoleErrors.join(" | ")}`);

    return {
      viewport,
      status: "PASS",
      start,
      game,
      warnings,
      cardCount,
      boxes,
    };
  } catch (error) {
    await page.screenshot({
      path: path.join(artifactDir, `bc-mobile-${suffix}-failure.png`),
      fullPage: true,
      animations: "disabled",
    }).catch(() => {});
    throw error;
  } finally {
    await context.close();
  }
}

const { chromium } = findPlaywright();
const browser = await launchBrowser(chromium);
fs.mkdirSync(artifactDir, { recursive: true });

try {
  const results = [];
  results.push(await inspectViewport(browser, { width: 844, height: 390 }, true));
  results.push(await inspectViewport(browser, { width: 667, height: 375 }, false));
  console.log(JSON.stringify({ status: "PASS", results }, null, 2));
} catch (error) {
  console.error(`FAIL ${error.stack || error.message}`);
  process.exitCode = 1;
} finally {
  await browser.close();
}
