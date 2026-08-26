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
  const attempts = [];

  if (process.env.PLAYWRIGHT_MODULE) {
    attempts.push(process.env.PLAYWRIGHT_MODULE);
  }
  attempts.push("playwright");

  for (const request of attempts) {
    try {
      return localRequire(request);
    } catch (_) {
      // 继续尝试本机 npx 缓存；项目无需因此安装新依赖。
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
        // 可能是损坏或版本不完整的缓存，继续找下一个。
      }
    }
  }

  throw new Error(
    "未找到 Playwright。可先运行 `npx playwright --version` 预热缓存，"
    + "或通过 PLAYWRIGHT_MODULE 指向 playwright 包目录。",
  );
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function assertText(locator, expected, message) {
  const text = (await locator.textContent()) || "";
  assert(text.includes(expected), `${message}；实际文本：${text.trim()}`);
}

async function assertVisible(locator, message) {
  assert(await locator.isVisible(), message);
}

async function assertHidden(locator, message) {
  assert(await locator.isHidden(), message);
}

const { chromium } = findPlaywright();
async function launchBrowser() {
  const headless = process.env.HEADED !== "1";
  try {
    return await chromium.launch({ headless });
  } catch (error) {
    if (!String(error?.message).includes("Executable doesn't exist")) throw error;
    // npx 包版本与本机 Playwright 浏览器缓存偶尔不同；优先复用已安装 Chrome。
    return chromium.launch({ channel: "chrome", headless });
  }
}

const browser = await launchBrowser();
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const consoleErrors = [];
const pageErrors = [];

page.on("console", (message) => {
  if (message.type() === "error") consoleErrors.push(message.text());
});
page.on("pageerror", (error) => pageErrors.push(error.message));

// 固定发牌与电脑思考延时，确保测试不受随机局面影响。
await page.addInitScript(() => {
  let seed = 0x5eeda11;
  Math.random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
});

try {
  await page.goto(pathToFileURL(path.join(projectRoot, "index.html")).href, { waitUntil: "load" });

  // 1. 初始选择页：先选模式，再验证两个阵营对应不同武将池。
  await assertVisible(page.locator("#start-screen"), "初始选择页未显示");
  await assertHidden(page.locator("#game-screen"), "对局页不应在开局前显示");
  assert(await page.locator("#start-btn").isDisabled(), "未选阵营和武将时开局按钮应禁用");

  await page.locator('[data-mode="fast"]').click();
  assert(await page.locator('[data-mode="fast"]').evaluate((el) => el.classList.contains("selected")), "快速模式未被选中");
  await assertText(page.locator("#setup-note"), "快速底分100", "模式说明未切换到快速模式");

  await page.locator('#role-options [data-role="ally"]').click();
  assert(await page.locator("#general-options [data-general]").count() === 6, "联军武将池应有 6 名武将");
  await assertText(page.locator("#pool-title"), "联军武将池", "联军武将池标题不正确");

  await page.locator('#role-options [data-role="lord"]').click();
  assert(await page.locator("#general-options [data-general]").count() === 3, "霸主武将池应有 3 名武将");
  await assertText(page.locator("#pool-title"), "霸主武将池", "霸主武将池标题不正确");
  assert(await page.locator("#start-btn").isDisabled(), "切换阵营后应要求重新选择武将");

  // 2. 选择曹操开局：玩家作为霸主先手，可稳定覆盖技能、提示和出牌。
  await page.locator('#general-options [data-general="caocao"]').click();
  assert(!(await page.locator("#start-btn").isDisabled()), "选择武将后开局按钮应启用");
  await page.locator("#start-btn").click();

  await assertHidden(page.locator("#start-screen"), "开局后选择页应隐藏");
  await assertVisible(page.locator("#game-screen"), "开局后对局页未显示");
  await assertText(page.locator("#player-identity"), "曹操", "玩家武将身份不正确");
  await assertText(page.locator("#player-identity"), "霸主", "玩家阵营身份不正确");
  await assertText(page.locator("#hand-count"), "手牌 20", "霸主应获得三张底牌并持有 20 张牌");
  await assertText(page.locator("#mode-label"), "快速", "开局后比赛模式未锁定为快速");

  await page.waitForFunction(() => {
    const button = document.querySelector("#hint-btn");
    return button && !button.disabled;
  }, null, { timeout: 5000 });
  await assertText(page.locator("#skill-cost"), "谋略 2/3", "初始谋略值或技能说明不正确");
  assert(await page.locator("#skill-btn").evaluate((el) => el.classList.contains("ready")), "满足条件时技能按钮应显示就绪状态");

  await page.locator("#skill-btn").click();
  assert(await page.locator("#skill-btn").evaluate((el) => el.classList.contains("active")), "点击技能后应进入待发动状态");

  await page.locator("#hint-btn").click();
  assert(await page.locator("#player-hand [data-card-id].selected").count() > 0, "提示未自动选择可出牌型");
  await assertText(page.locator("#selection-info"), "张", "提示后未显示所选牌型信息");

  // 清掉提示选择，改出最小单张：更稳定地让第二名电脑接牌，随后可测试“不出”。
  while (await page.locator("#player-hand [data-card-id].selected").count()) {
    await page.locator("#player-hand [data-card-id].selected").first().click();
  }
  await page.locator("#player-hand [data-card-id]").last().click();
  await assertText(page.locator("#selection-info"), "单骑", "最小单张未被识别为合法牌型");
  await page.locator("#play-btn").click();

  await page.waitForFunction(() => document.querySelector("#battle-log")?.textContent?.includes("发动「挟令」"), null, { timeout: 3000 });
  await assertText(page.locator("#battle-log"), "打出 单骑", "出牌记录未写入战报");
  assert(await page.locator("#skill-btn").isDisabled(), "每轮限用一次的技能发动后应禁用");

  // 3. 等待电脑接牌后回到玩家回合，验证“不出”。
  await page.waitForFunction(() => {
    const hint = document.querySelector("#hint-btn");
    const pass = document.querySelector("#pass-btn");
    return hint && pass && !hint.disabled && !pass.disabled;
  }, null, { timeout: 10000 });
  await page.locator("#pass-btn").click();
  await page.waitForFunction(() => document.querySelector("#battle-log")?.textContent?.includes("选择不出"), null, { timeout: 2000 });

  // 4. 随时重新开积分赛：回到首轮、标准模式、1000 分且无残留选择。
  await page.locator("#restart-btn").click();
  await assertVisible(page.locator("#start-screen"), "重新开局后未回到选择页");
  await assertHidden(page.locator("#game-screen"), "重新开局后对局页应隐藏");
  await assertText(page.locator("#setup-round"), "第一轮", "重新开积分赛后轮次未复位");
  await assertText(page.locator("#setup-note"), "标准底分50", "重新开积分赛后模式未复位为标准");
  assert(await page.locator("#setup-scores .setup-score").count() === 3, "重新开局后积分栏数量不正确");
  assert(await page.locator("#setup-scores").locator("text=1000").count() === 3, "重新开局后三方积分未复位为 1000");
  assert(await page.locator("#start-btn").isDisabled(), "重新开局后应重新选择阵营和武将");
  assert(await page.locator("#role-options .selected").count() === 0, "重新开局后不应保留阵营选择");

  assert(pageErrors.length === 0, `页面运行错误：${pageErrors.join(" | ")}`);
  assert(consoleErrors.length === 0, `浏览器控制台错误：${consoleErrors.join(" | ")}`);

  fs.mkdirSync(artifactDir, { recursive: true });
  await page.screenshot({ path: path.join(artifactDir, "smoke-game-pass.png"), fullPage: true });
  console.log("PASS 主公请出牌 smoke：阵营→武将→开局→技能→提示→出牌→不出→重新开局");
} catch (error) {
  fs.mkdirSync(artifactDir, { recursive: true });
  await page.screenshot({ path: path.join(artifactDir, "smoke-game-failure.png"), fullPage: true }).catch(() => {});
  console.error(`FAIL ${error.stack || error.message}`);
  process.exitCode = 1;
} finally {
  await browser.close();
}
