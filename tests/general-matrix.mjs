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
  if (process.env.PLAYWRIGHT_MODULE) attempts.push(process.env.PLAYWRIGHT_MODULE);
  attempts.push("playwright");

  for (const request of attempts) {
    try {
      return localRequire(request);
    } catch (_) {
      // 继续尝试本机 npx 缓存，项目本身无需安装依赖。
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
        // 缓存可能不完整，继续查找下一个。
      }
    }
  }

  throw new Error("未找到 Playwright；请先运行 `npx playwright --version` 预热缓存。");
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function textOf(locator) {
  return ((await locator.textContent()) || "").replace(/\s+/g, " ").trim();
}

async function assertContains(locator, expected, message) {
  const actual = await textOf(locator);
  assert(actual.includes(expected), `${message}；期望包含「${expected}」，实际「${actual}」`);
}

const GENERAL_SPECS = {
  lord: [
    {
      id: "caocao", name: "曹操", skill: "挟令", cost: 2, timing: "出牌前",
      description: "成功出牌后，下一名敌方武将被迫不出。每轮限用一次。",
    },
    {
      id: "lvbu", name: "吕布", skill: "无双", cost: 2, timing: "出牌前",
      description: "选中的合法牌型本次牌力提高3级。每轮限用一次。",
    },
    {
      id: "sunquan", name: "孙权", skill: "制衡", cost: 3, timing: "出牌前",
      description: "成功出牌后获得一次受限先手；额外回合不能炸弹或直接获胜。",
    },
  ],
  ally: [
    {
      id: "guanyu", name: "关羽", skill: "武圣", cost: 2, timing: "出牌前",
      description: "选中的合法牌型至少含一张红色牌时，本次牌力提高2级。",
    },
    {
      id: "zhuge", name: "诸葛亮", skill: "空城", cost: 3, timing: "无法压制或残局",
      description: "无法压制或手牌不超过5张时，清空战场并夺回先手。",
    },
    {
      id: "liubei", name: "刘备", skill: "仁德", cost: 2, timing: "手牌多于5张",
      description: "手牌多于5张时交给队友一张牌，随后结束本次回合。",
    },
    {
      id: "zhaoyun", name: "赵云", skill: "龙胆", cost: 2, timing: "出牌前",
      description: "选中的合法牌型本次牌力提高1级；进入残局时补充谋略。",
    },
    {
      id: "zhangfei", name: "张飞", skill: "咆哮", cost: 2, timing: "出牌前",
      description: "下一手三张或飞机成功打出时，额外使倍率×2；不与炸弹叠加。",
    },
    {
      id: "zhouyu", name: "周瑜", skill: "火计", cost: 3, timing: "出牌前",
      description: "下一手非炸弹牌成功打出时额外使倍率×2，不与炸弹叠加。",
    },
  ],
};

const ROLE_UI = {
  lord: {
    setupObjective: "本轮目标：独自率先出完全部手牌",
    phaseObjective: "目标：独自率先出完",
    handCount: "手牌 20",
    roleName: "霸主",
  },
  ally: {
    setupObjective: "本轮目标：协助联军任一人率先出完",
    phaseObjective: "目标：联军任一人率先出完",
    handCount: "手牌 17",
    roleName: "联军",
  },
};

const allConsoleErrors = [];
const allPageErrors = [];

function attachErrorCapture(page, scenario) {
  page.on("console", (message) => {
    if (message.type() === "error") allConsoleErrors.push(`[${scenario}] ${message.text()}`);
  });
  page.on("pageerror", (error) => allPageErrors.push(`[${scenario}] ${error.message}`));
}

async function openFreshPage(browser, scenario) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  attachErrorCapture(page, scenario);
  await page.addInitScript(() => {
    // 每个场景使用同一随机种子，固定发牌、AI 选将和延时分支。
    let seed = 0x6d617472;
    Math.random = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0x100000000;
    };
  });
  await page.goto(pathToFileURL(path.join(projectRoot, "index.html")).href, { waitUntil: "load" });
  return page;
}

async function freezeAtPlayerTurn(page, { strategy = 2, enemySingle = false } = {}) {
  await page.evaluate(({ nextStrategy, shouldSetEnemySingle }) => {
    // 浏览器内的游戏状态仅为测试确定性而调整；不向正式代码注入测试入口。
    state.timerToken += 1;
    state.turn = 0;
    state.locked = false;
    state.paused = false;
    state.gameOver = false;
    state.forcePassTarget = null;
    state.extraTurnPlayer = null;
    state.pendingSkill = false;
    state.selectedCards.clear();
    state.passes = 0;
    state.players[0].strategy = nextStrategy;
    state.players[0].skillUsed = false;
    state.lastPlay = null;
    if (shouldSetEnemySingle) {
      const enemy = state.players.find((candidate) => candidate.role !== state.players[0].role);
      state.lastPlay = {
        playerId: enemy.id,
        cards: [],
        combo: { type: "single", name: "单骑", mainRank: 1, power: 1, size: 1 },
        boost: 0,
      };
    }
    renderAll();
  }, { nextStrategy: strategy, shouldSetEnemySingle: enemySingle });
}

async function chooseAndStart(page, role, generalId) {
  await page.locator(`#role-options [data-role="${role}"]`).click();
  await page.locator(`#general-options [data-general="${generalId}"]`).click();
  assert(!(await page.locator("#start-btn").isDisabled()), `${generalId} 选中后开局按钮仍禁用`);
  await page.locator("#start-btn").click();
  await page.locator("#game-screen").waitFor({ state: "visible" });
}

async function verifyRoleSwitchReset(browser) {
  const page = await openFreshPage(browser, "阵营切换");
  try {
    await page.locator('#role-options [data-role="ally"]').click();
    await assertContains(page.locator("#setup-objective"), ROLE_UI.ally.setupObjective, "联军轮次目标错误");
    assert(await page.locator("#general-options [data-general]").count() === 6, "联军池必须固定为 6 名");
    const allyIds = await page.locator("#general-options [data-general]").evaluateAll((nodes) => nodes.map((node) => node.dataset.general));
    assert(JSON.stringify(allyIds) === JSON.stringify(GENERAL_SPECS.ally.map((item) => item.id)), `联军池成员/顺序错误：${allyIds.join(",")}`);
    await page.locator('#general-options [data-general="guanyu"]').click();
    assert(await page.locator("#general-options .selected").count() === 1, "联军武将没有进入选中态");
    assert(!(await page.locator("#start-btn").isDisabled()), "联军选将后开局按钮应启用");

    await page.locator('#role-options [data-role="lord"]').click();
    await assertContains(page.locator("#setup-objective"), ROLE_UI.lord.setupObjective, "霸主轮次目标错误");
    assert(await page.locator("#general-options [data-general]").count() === 3, "霸主池必须固定为 3 名");
    const lordIds = await page.locator("#general-options [data-general]").evaluateAll((nodes) => nodes.map((node) => node.dataset.general));
    assert(JSON.stringify(lordIds) === JSON.stringify(GENERAL_SPECS.lord.map((item) => item.id)), `霸主池成员/顺序错误：${lordIds.join(",")}`);
    assert(await page.locator("#general-options .selected").count() === 0, "从联军切到霸主后仍残留旧选将");
    assert(await page.locator("#start-btn").isDisabled(), "切换阵营后未重新选将却可直接开局");

    await page.locator('#general-options [data-general="caocao"]').click();
    assert(!(await page.locator("#start-btn").isDisabled()), "霸主选将后开局按钮应启用");
    await page.locator('#role-options [data-role="ally"]').click();
    assert(await page.locator("#general-options .selected").count() === 0, "从霸主切回联军后仍残留旧选将");
    assert(await page.locator("#start-btn").isDisabled(), "二次切换阵营后未重新选将却可直接开局");
  } finally {
    await page.close();
  }
}

async function verifyGeneralStart(browser, role, spec) {
  const page = await openFreshPage(browser, `${role}/${spec.id}`);
  try {
    await page.locator(`#role-options [data-role="${role}"]`).click();
    const card = page.locator(`#general-options [data-general="${spec.id}"]`);
    assert(await card.count() === 1, `${spec.name} 不在${ROLE_UI[role].roleName}武将池中`);
    await assertContains(card, spec.name, `${spec.name}选将卡缺少姓名`);
    await assertContains(card, spec.skill, `${spec.name}选将卡缺少技能名`);
    await card.click();
    assert(await card.evaluate((node) => node.classList.contains("selected")), `${spec.name}选将卡没有选中态`);
    await page.locator("#start-btn").click();
    await page.locator("#game-screen").waitFor({ state: "visible" });

    await freezeAtPlayerTurn(page, { strategy: 2 });
    await assertContains(page.locator("#round-label"), "第一轮", `${spec.name}开局轮次错误`);
    await assertContains(page.locator("#phase-label"), ROLE_UI[role].phaseObjective, `${spec.name}对局目标错误`);
    await assertContains(page.locator("#player-identity"), spec.name, `${spec.name}身份区姓名错误`);
    await assertContains(page.locator("#player-identity"), ROLE_UI[role].roleName, `${spec.name}身份区阵营错误`);
    await assertContains(page.locator("#player-identity"), spec.skill, `${spec.name}身份区技能错误`);
    await assertContains(page.locator("#hand-count"), ROLE_UI[role].handCount, `${spec.name}起手牌数错误`);
    await assertContains(page.locator("#skill-name"), spec.skill, `${spec.name}技能按钮名称错误`);
    await assertContains(page.locator("#skill-cost"), spec.timing, `${spec.name}技能时机说明错误`);
    await assertContains(page.locator("#skill-cost"), "谋略 2/3", `${spec.name}初始谋略 UI 错误`);
    await assertContains(page.locator("#skill-cost"), `消耗${spec.cost}`, `${spec.name}技能消耗 UI 错误`);
    await assertContains(page.locator("#skill-cost"), spec.description, `${spec.name}技能描述错误`);

    const skillMeta = await page.locator("#skill-btn").evaluate((node) => ({
      general: node.dataset.general,
      role: node.dataset.role,
      strategy: node.dataset.strategy,
      cost: node.dataset.cost,
      state: node.dataset.state,
      ready: node.classList.contains("ready"),
      disabled: node.disabled,
    }));
    assert(skillMeta.general === spec.id, `${spec.name}技能按钮 data-general 错误：${skillMeta.general}`);
    assert(skillMeta.role === role, `${spec.name}技能按钮阵营标记错误：${skillMeta.role}`);
    assert(skillMeta.strategy === "2", `${spec.name}技能按钮谋略值错误：${skillMeta.strategy}`);
    assert(skillMeta.cost === String(spec.cost), `${spec.name}技能按钮消耗错误：${skillMeta.cost}`);
    assert(skillMeta.state === (spec.cost <= 2 ? "ready" : "charging"), `${spec.name}初始技能状态错误：${skillMeta.state}`);
    assert(skillMeta.ready === (spec.cost <= 2), `${spec.name}初始就绪光效状态错误`);
    assert(skillMeta.disabled === false, `${spec.name}在本人回合不应被永久禁用`);

    if (spec.cost === 3) {
      await freezeAtPlayerTurn(page, { strategy: 3 });
      const charged = await page.locator("#skill-btn").evaluate((node) => ({
        state: node.dataset.state,
        ready: node.classList.contains("ready"),
        strategy: node.dataset.strategy,
      }));
      assert(charged.state === "ready" && charged.ready && charged.strategy === "3", `${spec.name}满谋略后未切换为技能就绪态`);
      await assertContains(page.locator("#skill-cost"), "谋略 3/3", `${spec.name}满谋略 UI 未刷新`);
    }
  } finally {
    await page.close();
  }
}

async function verifyCaoCaoSkill(browser) {
  const page = await openFreshPage(browser, "技能/曹操挟令");
  try {
    await chooseAndStart(page, "lord", "caocao");
    await freezeAtPlayerTurn(page, { strategy: 2 });
    assert(await page.locator("#skill-btn").evaluate((node) => node.dataset.state === "ready"), "曹操挟令未就绪");
    await page.locator("#skill-btn").click();
    assert(await page.locator("#skill-btn").evaluate((node) => node.dataset.state === "active"), "曹操挟令没有进入待发动态");
    await page.locator("#player-hand [data-card-id]").last().click();
    await page.locator("#play-btn").click();
    await page.evaluate(() => { state.timerToken += 1; });
    await assertContains(page.locator("#battle-log"), "发动「挟令」", "曹操挟令未写入战报");
    assert(await page.locator("#skill-btn").isDisabled(), "曹操挟令发动后未禁用");
    assert(await page.locator("#skill-btn").evaluate((node) => node.dataset.state === "used"), "曹操挟令发动后状态不是 used");
  } finally {
    await page.close();
  }
}

async function verifyGuanYuSkill(browser) {
  const page = await openFreshPage(browser, "技能/关羽武圣");
  try {
    await chooseAndStart(page, "ally", "guanyu");
    await freezeAtPlayerTurn(page, { strategy: 2, enemySingle: true });
    await page.locator("#skill-btn").click();
    assert(await page.locator("#skill-btn").evaluate((node) => node.dataset.state === "active"), "关羽武圣没有进入待发动态");
    const redCard = page.locator("#player-hand [data-card-id].red").last();
    assert(await redCard.count() === 1, "固定牌序下关羽没有可用于武圣的红色牌");
    await redCard.click();
    await assertContains(page.locator("#selection-info"), "武圣+2", "红牌选中后没有显示武圣牌力加成");
    await page.locator("#play-btn").click();
    await page.evaluate(() => { state.timerToken += 1; });
    await assertContains(page.locator("#battle-log"), "发动「武圣」", "关羽武圣未写入战报");
    await assertContains(page.locator("#last-play"), "牌力+2", "武圣出牌后战场未显示牌力加成");
    assert(await page.locator("#skill-btn").evaluate((node) => node.dataset.state === "used"), "关羽武圣发动后状态不是 used");
  } finally {
    await page.close();
  }
}

async function verifyZhouYuSkill(browser) {
  const page = await openFreshPage(browser, "技能/周瑜火计");
  try {
    await chooseAndStart(page, "ally", "zhouyu");
    await freezeAtPlayerTurn(page, { strategy: 3 });
    assert(await page.locator("#skill-btn").evaluate((node) => node.dataset.state === "ready"), "周瑜满谋略后火计未就绪");
    await page.locator("#skill-btn").click();
    assert(await page.locator("#skill-btn").evaluate((node) => node.dataset.state === "active"), "周瑜火计没有进入待发动态");
    await page.locator("#player-hand [data-card-id]").last().click();
    await page.locator("#play-btn").click();
    await page.evaluate(() => { state.timerToken += 1; });
    await assertContains(page.locator("#battle-log"), "发动「火计」", "周瑜火计未写入战报");
    await assertContains(page.locator("#battle-log"), "火计触发翻倍", "周瑜火计未触发倍率战报");
    await assertContains(page.locator("#multiplier-label"), "倍率 ×2", "周瑜火计后倍率未变为 ×2");
    assert(await page.locator("#skill-btn").evaluate((node) => node.dataset.state === "used"), "周瑜火计发动后状态不是 used");
  } finally {
    await page.close();
  }
}

const { chromium } = findPlaywright();

async function launchBrowser() {
  const headless = process.env.HEADED !== "1";
  try {
    return await chromium.launch({ headless });
  } catch (error) {
    if (!String(error?.message).includes("Executable doesn't exist")) throw error;
    return chromium.launch({ channel: "chrome", headless });
  }
}

const browser = await launchBrowser();
let activePage = null;

try {
  await verifyRoleSwitchReset(browser);
  for (const [role, specs] of Object.entries(GENERAL_SPECS)) {
    for (const spec of specs) await verifyGeneralStart(browser, role, spec);
  }
  await verifyCaoCaoSkill(browser);
  await verifyGuanYuSkill(browser);
  await verifyZhouYuSkill(browser);

  assert(allPageErrors.length === 0, `页面运行错误：${allPageErrors.join(" | ")}`);
  assert(allConsoleErrors.length === 0, `浏览器控制台错误：${allConsoleErrors.join(" | ")}`);
  console.log("PASS 武将玩法矩阵：霸主3名 + 联军6名全部可选并开局；阵营重选、轮次目标、技能/谋略 UI 正确；挟令/武圣/火计链路通过；console/pageerror=0");
} catch (error) {
  fs.mkdirSync(artifactDir, { recursive: true });
  activePage = browser.contexts().flatMap((context) => context.pages()).at(-1) || null;
  if (activePage) {
    await activePage.screenshot({ path: path.join(artifactDir, "general-matrix-failure.png"), fullPage: true }).catch(() => {});
  }
  console.error(`FAIL ${error.stack || error.message}`);
  process.exitCode = 1;
} finally {
  await browser.close();
}
