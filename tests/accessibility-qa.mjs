import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { createRequire } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const localRequire = createRequire(import.meta.url);
const testDir = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(testDir, "..");
const artifactDir = path.join(testDir, "artifacts");
fs.mkdirSync(artifactDir, { recursive: true });

function findPlaywright() {
  const attempts = [];
  if (process.env.PLAYWRIGHT_MODULE) attempts.push(process.env.PLAYWRIGHT_MODULE);
  attempts.push("playwright");

  for (const request of attempts) {
    try {
      return localRequire(request);
    } catch (_) {
      // 继续尝试本机 npx 缓存；项目本身无需安装依赖。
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
        // 缓存可能不完整，继续尝试下一项。
      }
    }
  }
  throw new Error("未找到 Playwright；请先运行 npx.cmd playwright --version 预热缓存。");
}

const { chromium } = findPlaywright();
const results = [];
const runtimeErrors = [];

function record(id, status, severity, detail, evidence = {}) {
  results.push({ id, status, severity, detail, evidence });
  const icon = status === "PASS" ? "PASS" : status === "WARN" ? "WARN" : "FAIL";
  console.log(`[${icon}][${severity}] ${id} — ${detail}`);
}

function activeDescriptor(page) {
  return page.evaluate(() => {
    const el = document.activeElement;
    if (!el) return "none";
    const data = el.dataset || {};
    return el.id
      || data.mode && `mode:${data.mode}`
      || data.role && `role:${data.role}`
      || data.general && `general:${data.general}`
      || data.cardId && `card:${data.cardId}`
      || `${el.tagName.toLowerCase()}.${el.className}`;
  });
}

async function openPage(browser, reducedMotion = "no-preference") {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    reducedMotion,
  });
  const page = await context.newPage();
  page.on("pageerror", error => runtimeErrors.push(`pageerror: ${error.message}`));
  page.on("console", message => {
    if (message.type() === "error") runtimeErrors.push(`console: ${message.text()}`);
  });
  await page.goto(pathToFileURL(path.join(projectRoot, "index.html")).href);
  await page.waitForLoadState("load");
  return { context, page };
}

async function startLordGame(page) {
  await page.locator('[data-role="lord"]').click();
  const firstGeneral = page.locator('#general-options [data-general]').first();
  await firstGeneral.waitFor({ state: "visible" });
  await firstGeneral.click();
  await page.locator("#start-btn").click();
  await page.locator("#game-screen").waitFor({ state: "visible" });
  await page.waitForFunction(() => {
    const button = document.querySelector("#play-btn");
    return button && !button.disabled;
  }, null, { timeout: 3500 });
}

async function getFocusStyle(locator) {
  return locator.evaluate(el => {
    const style = getComputedStyle(el);
    return {
      outlineStyle: style.outlineStyle,
      outlineWidth: style.outlineWidth,
      outlineColor: style.outlineColor,
      outlineOffset: style.outlineOffset,
    };
  });
}

async function semanticSelectionState(page, selector) {
  return page.locator(selector).evaluateAll(elements => elements.map(el => ({
    text: (el.textContent || "").trim().replace(/\s+/g, " "),
    selectedClass: el.classList.contains("selected"),
    ariaPressed: el.getAttribute("aria-pressed"),
    ariaChecked: el.getAttribute("aria-checked"),
    role: el.getAttribute("role"),
  })));
}

async function contrastSamples(page, samples) {
  return page.evaluate(sampleList => {
    function parseColor(value) {
      const match = String(value).match(/rgba?\(([^)]+)\)/);
      if (!match) return null;
      const parts = match[1].split(/[ ,/]+/).filter(Boolean).map(Number);
      return { r: parts[0], g: parts[1], b: parts[2], a: parts.length > 3 ? parts[3] : 1 };
    }
    function blend(fg, bg) {
      const a = fg.a + bg.a * (1 - fg.a);
      if (a === 0) return { r: 0, g: 0, b: 0, a: 0 };
      return {
        r: (fg.r * fg.a + bg.r * bg.a * (1 - fg.a)) / a,
        g: (fg.g * fg.a + bg.g * bg.a * (1 - fg.a)) / a,
        b: (fg.b * fg.a + bg.b * bg.a * (1 - fg.a)) / a,
        a,
      };
    }
    function luminance(color) {
      const channels = [color.r, color.g, color.b].map(value => {
        const normalized = value / 255;
        return normalized <= 0.04045
          ? normalized / 12.92
          : Math.pow((normalized + 0.055) / 1.055, 2.4);
      });
      return channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
    }
    function ratio(a, b) {
      const l1 = luminance(a);
      const l2 = luminance(b);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    }
    function backdrop(element) {
      const layers = [];
      let node = element;
      let hasImage = false;
      while (node && node.nodeType === Node.ELEMENT_NODE) {
        const style = getComputedStyle(node);
        const color = parseColor(style.backgroundColor);
        if (color && color.a > 0) layers.push(color);
        if (style.backgroundImage && style.backgroundImage !== "none") hasImage = true;
        node = node.parentElement;
      }
      let output = { r: 255, g: 255, b: 255, a: 1 };
      for (let index = layers.length - 1; index >= 0; index -= 1) {
        output = blend(layers[index], output);
      }
      return { color: output, hasImage };
    }
    return sampleList.map(sample => {
      const element = document.querySelector(sample.selector);
      if (!element) return { ...sample, missing: true };
      const style = getComputedStyle(element);
      const foreground = parseColor(style.color);
      const background = backdrop(element);
      return {
        ...sample,
        text: (element.textContent || "").trim().replace(/\s+/g, " ").slice(0, 80),
        fontSize: style.fontSize,
        fontWeight: style.fontWeight,
        foreground: style.color,
        background: `rgb(${Math.round(background.color.r)}, ${Math.round(background.color.g)}, ${Math.round(background.color.b)})`,
        ratio: foreground ? Number(ratio(foreground, background.color).toFixed(2)) : null,
        approximate: background.hasImage,
      };
    });
  }, samples);
}

let browser;
try {
  try {
    browser = await chromium.launch({ headless: true });
  } catch (error) {
    if (!String(error?.message).includes("Executable doesn't exist")) throw error;
    browser = await chromium.launch({ channel: "chrome", headless: true });
  }

  const primary = await openPage(browser);
  const page = primary.page;

  // 1) 起始页 Tab 顺序与焦点可见性。
  const tabSequence = [];
  for (let index = 0; index < 4; index += 1) {
    await page.keyboard.press("Tab");
    tabSequence.push(await activeDescriptor(page));
  }
  const expectedTabs = ["mode:standard", "mode:fast", "role:lord", "role:ally"];
  record(
    "TAB-START",
    JSON.stringify(tabSequence) === JSON.stringify(expectedTabs) ? "PASS" : "FAIL",
    "P1",
    "起始页前四个键盘焦点应按比赛模式→阵营的视觉顺序移动",
    { expected: expectedTabs, actual: tabSequence },
  );

  await page.keyboard.press("Shift+Tab");
  const focused = page.locator(":focus");
  const focusStyle = await getFocusStyle(focused);
  const focusVisible = focusStyle.outlineStyle !== "none" && Number.parseFloat(focusStyle.outlineWidth) >= 2;
  record(
    "FOCUS-VISIBLE",
    focusVisible ? "PASS" : "FAIL",
    "P1",
    "键盘焦点应有清晰、非颜色微差式的可见轮廓",
    focusStyle,
  );

  // 2) 禁用态与选择语义。
  const startInitiallyDisabled = await page.locator("#start-btn").isDisabled();
  await page.locator('[data-role="lord"]').focus();
  await page.keyboard.press("Enter");
  const startAfterRoleDisabled = await page.locator("#start-btn").isDisabled();
  const generalCount = await page.locator('#general-options [data-general]').count();
  await page.locator('#general-options [data-general]').first().focus();
  await page.keyboard.press("Enter");
  const startAfterGeneralEnabled = await page.locator("#start-btn").isEnabled();
  record(
    "DISABLED-SETUP",
    startInitiallyDisabled && startAfterRoleDisabled && startAfterGeneralEnabled ? "PASS" : "FAIL",
    "P1",
    "开始按钮应在完成阵营和武将选择前保持原生 disabled，完成后启用",
    { startInitiallyDisabled, startAfterRoleDisabled, generalCount, startAfterGeneralEnabled },
  );

  const roleSemantics = await semanticSelectionState(page, "#role-options [data-role]");
  const generalSemantics = await semanticSelectionState(page, "#general-options [data-general]");
  const modeSemantics = await semanticSelectionState(page, ".mode-option");
  const hasProgrammaticSelection = [...roleSemantics, ...generalSemantics, ...modeSemantics]
    .filter(item => item.selectedClass)
    .every(item => item.ariaPressed === "true" || item.ariaChecked === "true");
  record(
    "SELECTION-SEMANTICS",
    hasProgrammaticSelection ? "PASS" : "FAIL",
    "P1",
    "模式、阵营、武将的已选状态需同步给辅助技术（aria-pressed 或 radio/aria-checked）",
    { roleSemantics, generalSemantics, modeSemantics },
  );

  const startContrast = await contrastSamples(page, [
    { label: "主标语", selector: ".slogan", threshold: 4.5 },
    { label: "模式说明", selector: ".mode-option:not(.selected) small", threshold: 4.5 },
    { label: "阵营说明", selector: ".choice-card:not(.selected) small", threshold: 4.5 },
    { label: "赛制说明", selector: ".setup-note", threshold: 4.5 },
  ]);

  await page.locator("#start-btn").click();
  await page.locator("#game-screen").waitFor({ state: "visible" });
  await page.waitForFunction(() => !document.querySelector("#play-btn").disabled, null, { timeout: 3500 });

  const disabledState = {
    playEnabled: await page.locator("#play-btn").isEnabled(),
    hintEnabled: await page.locator("#hint-btn").isEnabled(),
    passDisabled: await page.locator("#pass-btn").isDisabled(),
    skillEnabled: await page.locator("#skill-btn").isEnabled(),
    handButtonsEnabled: await page.locator(".playing-card:enabled").count(),
  };
  record(
    "DISABLED-GAME",
    disabledState.playEnabled && disabledState.hintEnabled && disabledState.passDisabled
      && disabledState.skillEnabled && disabledState.handButtonsEnabled > 0 ? "PASS" : "FAIL",
    "P1",
    "玩家首回合的操作按钮应按规则暴露原生启用/禁用状态",
    disabledState,
  );

  // 3) 动态通知、控件标签与身份双编码。
  const ariaState = await page.evaluate(() => ({
    battleLog: document.querySelector("#battle-log")?.getAttribute("aria-live"),
    turnBanner: document.querySelector("#turn-banner")?.getAttribute("aria-live"),
    toastRole: document.querySelector("#toast")?.getAttribute("role"),
    toastLive: document.querySelector("#toast")?.getAttribute("aria-live"),
    handLabel: document.querySelector("#player-hand")?.getAttribute("aria-label"),
    helpLabel: document.querySelector("#help-btn")?.getAttribute("aria-label"),
    soundLabel: document.querySelector("#sound-btn")?.getAttribute("aria-label"),
  }));
  const livePass = ariaState.battleLog === "polite" && ariaState.turnBanner === "polite"
    && ariaState.toastRole === "status" && ariaState.toastLive === "polite";
  record("ARIA-LIVE", livePass ? "PASS" : "FAIL", "P1", "回合、战报和短提示应通过温和 live region 通知", ariaState);

  const labelsPass = Boolean(ariaState.handLabel && ariaState.helpLabel && ariaState.soundLabel);
  record("CONTROL-LABELS", labelsPass ? "PASS" : "FAIL", "P1", "图标按钮和手牌区应有可读标签", ariaState);

  const identities = await page.evaluate(() => {
    const nodes = [document.querySelector("#player-identity"), ...document.querySelectorAll(".seat")];
    return nodes.filter(Boolean).map(node => ({
      role: node.dataset.role,
      text: (node.textContent || "").trim().replace(/\s+/g, " "),
      hasRoleWord: node.dataset.role === "lord"
        ? (node.textContent || "").includes("霸主")
        : (node.textContent || "").includes("联军"),
    }));
  });
  record(
    "IDENTITY-DUAL-CODING",
    identities.length === 3 && identities.every(item => item.hasRoleWord) ? "PASS" : "FAIL",
    "P1",
    "朱砂/青绿身份色之外，三个席位均应显示“霸主/联军”文字",
    { identities },
  );

  const cardSemantics = await page.locator(".playing-card").first().evaluate(el => ({
    text: (el.textContent || "").trim().replace(/\s+/g, " "),
    ariaLabel: el.getAttribute("aria-label"),
    ariaPressed: el.getAttribute("aria-pressed"),
  }));
  record(
    "CARD-SELECTION-SEMANTICS",
    cardSemantics.ariaPressed !== null ? "PASS" : "FAIL",
    "P1",
    "手牌选中状态应以 aria-pressed（或等价语义）暴露，而非只靠抬升与描边",
    cardSemantics,
  );

  // 4) 对话框：名称、焦点进入/约束、Escape。
  await page.locator("#help-btn").focus();
  await page.keyboard.press("Enter");
  await page.locator("#modal").waitFor({ state: "visible" });
  const modalState = await page.evaluate(() => {
    const modal = document.querySelector("#modal");
    const active = document.activeElement;
    return {
      role: modal?.getAttribute("role"),
      ariaModal: modal?.getAttribute("aria-modal"),
      ariaLabel: modal?.getAttribute("aria-label"),
      ariaLabelledby: modal?.getAttribute("aria-labelledby"),
      closeLabel: document.querySelector("#modal-close")?.getAttribute("aria-label"),
      activeInsideModal: Boolean(active && modal?.contains(active)),
      activeElement: active?.id || active?.tagName,
    };
  });
  const modalNamed = Boolean(modalState.ariaLabel || modalState.ariaLabelledby);
  record(
    "DIALOG-NAME",
    modalState.role === "dialog" && modalState.ariaModal === "true" && modalNamed ? "PASS" : "FAIL",
    "P1",
    "帮助弹窗需具备 dialog/aria-modal 且有程序化名称",
    modalState,
  );
  record(
    "DIALOG-INITIAL-FOCUS",
    modalState.activeInsideModal ? "PASS" : "FAIL",
    "P1",
    "打开弹窗后焦点应移入弹窗，而不是停留在被遮住的页面按钮",
    modalState,
  );
  record(
    "DIALOG-CLOSE-LABEL",
    modalState.closeLabel ? "PASS" : "FAIL",
    "P2",
    "“×”关闭按钮应提供“关闭”类 aria-label",
    modalState,
  );

  await page.keyboard.press("Tab");
  const tabAfterModal = await page.evaluate(() => {
    const modal = document.querySelector("#modal");
    const active = document.activeElement;
    return { active: active?.id || active?.tagName, insideModal: Boolean(active && modal?.contains(active)) };
  });
  record(
    "DIALOG-FOCUS-TRAP",
    tabAfterModal.insideModal ? "PASS" : "FAIL",
    "P1",
    "模态弹窗打开时 Tab 不应进入背景页面",
    tabAfterModal,
  );

  await page.keyboard.press("Escape");
  const escapeClosed = await page.locator("#modal").isHidden();
  record("ESCAPE-CLOSE", escapeClosed ? "PASS" : "FAIL", "P1", "Escape 应关闭当前帮助弹窗", { escapeClosed });

  const gameContrast = await contrastSamples(page, [
    { label: "顶部品牌", selector: ".brand b", threshold: 4.5 },
    { label: "回合状态", selector: ".round-state > span", threshold: 4.5 },
    { label: "战报正文", selector: ".log-entry", threshold: 4.5 },
    { label: "规则说明", selector: ".rule-card small", threshold: 4.5 },
    { label: "手牌提示", selector: ".hand-meta", threshold: 4.5 },
    { label: "技能说明", selector: ".skill-btn small", threshold: 4.5 },
  ]);
  const contrastAll = [...startContrast, ...gameContrast];
  const contrastFailures = contrastAll.filter(sample => sample.missing || sample.ratio < sample.threshold);
  record(
    "CONTRAST-DESKTOP",
    contrastFailures.length === 0 ? "PASS" : "FAIL",
    "P1",
    "桌面关键正文抽样对比度应达到 4.5:1（渐变背景为保守近似）",
    { samples: contrastAll, failures: contrastFailures },
  );
  await primary.context.close();

  // 5) Enter 出牌正常路径。
  const enterRun = await openPage(browser);
  await startLordGame(enterRun.page);
  const handBefore = await enterRun.page.locator(".playing-card").count();
  await enterRun.page.locator(".playing-card").first().click();
  await enterRun.page.evaluate(() => document.activeElement?.blur());
  await enterRun.page.keyboard.press("Enter");
  await enterRun.page.waitForTimeout(120);
  const handAfter = await enterRun.page.locator(".playing-card").count();
  record(
    "ENTER-PLAY",
    handAfter === handBefore - 1 ? "PASS" : "FAIL",
    "P1",
    "选中一张合法手牌后，Enter 应直接出牌",
    { handBefore, handAfter },
  );
  await enterRun.context.close();

  // 6) Enter 不得穿透模态框触发出牌。
  const modalLeakRun = await openPage(browser);
  await startLordGame(modalLeakRun.page);
  await modalLeakRun.page.locator(".playing-card").first().click();
  const leakBefore = await modalLeakRun.page.locator(".playing-card").count();
  await modalLeakRun.page.locator("#help-btn").click();
  await modalLeakRun.page.keyboard.press("Enter");
  await modalLeakRun.page.waitForTimeout(120);
  const leakAfter = await modalLeakRun.page.locator(".playing-card").count();
  record(
    "ENTER-MODAL-GUARD",
    leakAfter === leakBefore ? "PASS" : "FAIL",
    "P1",
    "帮助弹窗打开时 Enter 不得穿透遮罩并打出已选手牌",
    { handBefore: leakBefore, handAfter: leakAfter },
  );
  await modalLeakRun.context.close();

  // 7) prefers-reduced-motion 覆盖主要循环动画和过渡。
  const reduced = await openPage(browser, "reduce");
  await startLordGame(reduced.page);
  const reducedStyles = await reduced.page.evaluate(() => {
    const sample = selector => {
      const style = getComputedStyle(document.querySelector(selector));
      return {
        animationDuration: style.animationDuration,
        animationIterationCount: style.animationIterationCount,
        transitionDuration: style.transitionDuration,
      };
    };
    return {
      skill: sample("#skill-btn"),
      log: sample(".log-entry"),
      card: sample(".playing-card"),
      mediaMatches: matchMedia("(prefers-reduced-motion: reduce)").matches,
    };
  });
  const durations = [
    reducedStyles.skill.animationDuration,
    reducedStyles.log.animationDuration,
    reducedStyles.card.transitionDuration,
  ].flatMap(value => String(value).split(",")).map(value => Number.parseFloat(value) || 0);
  const reducedPass = reducedStyles.mediaMatches
    && durations.every(value => value <= 0.001)
    && reducedStyles.skill.animationIterationCount !== "infinite";
  record(
    "REDUCED-MOTION",
    reducedPass ? "PASS" : "FAIL",
    "P1",
    "系统请求减少动态效果时，应把主要循环动画与过渡压缩至近零并取消无限循环",
    reducedStyles,
  );
  await reduced.context.close();

  record(
    "RUNTIME-ERRORS",
    runtimeErrors.length === 0 ? "PASS" : "FAIL",
    "P0",
    "验收过程中不应出现浏览器控制台或运行时错误",
    { runtimeErrors },
  );
} finally {
  if (browser) await browser.close();
}

const summary = {
  generatedAt: new Date().toISOString(),
  viewport: "1440x900",
  totals: {
    pass: results.filter(item => item.status === "PASS").length,
    warn: results.filter(item => item.status === "WARN").length,
    fail: results.filter(item => item.status === "FAIL").length,
  },
  results,
};
fs.writeFileSync(
  path.join(artifactDir, "accessibility-qa.json"),
  `${JSON.stringify(summary, null, 2)}\n`,
  "utf8",
);

const blocking = results.filter(item => item.status === "FAIL" && ["P0", "P1"].includes(item.severity));
console.log(`\n可访问性验收：${summary.totals.pass} PASS / ${summary.totals.fail} FAIL / ${summary.totals.warn} WARN`);
console.log(`报告：${path.join(artifactDir, "accessibility-qa.json")}`);
if (blocking.length) process.exitCode = 1;
