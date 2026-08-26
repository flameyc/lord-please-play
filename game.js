"use strict";

const RANK_TEXT = {
  3: "3", 4: "4", 5: "5", 6: "6", 7: "7", 8: "8", 9: "9", 10: "10",
  11: "J", 12: "Q", 13: "K", 14: "A", 15: "2", 16: "小王", 17: "大王"
};

const SUITS = [
  { id: "spade", symbol: "♠", red: false },
  { id: "heart", symbol: "♥", red: true },
  { id: "club", symbol: "♣", red: false },
  { id: "diamond", symbol: "♦", red: true }
];

const GENERAL_DATA = {
  guanyu: {
    name: "关羽", mark: "关", camp: "蜀", skill: "武圣", cost: 2, active: true, mode: "boost", boost: 2, timing: "出牌前",
    description: "选中的合法牌型至少含一张红色牌时，本次牌力提高2级。",
    short: "红牌加持，牌力提高2级"
  },
  zhuge: {
    name: "诸葛亮", mark: "诸", camp: "蜀", skill: "空城", cost: 3, active: true, mode: "seize", timing: "无法压制或残局",
    description: "无法压制或手牌不超过5张时，清空战场并夺回先手。",
    short: "清空牌桌，立即夺回先手"
  },
  caocao: {
    name: "曹操", mark: "曹", camp: "魏", skill: "挟令", cost: 2, active: true, mode: "force", timing: "出牌前",
    description: "成功出牌后，下一名敌方武将被迫不出。每轮限用一次。",
    short: "出牌后，令下一名敌军停手"
  },
  lvbu: {
    name: "吕布", mark: "吕", camp: "群", skill: "无双", cost: 2, active: true, mode: "boost", boost: 3, timing: "出牌前",
    description: "选中的合法牌型本次牌力提高3级。每轮限用一次。",
    short: "所选牌型牌力提高3级"
  },
  sunquan: {
    name: "孙权", mark: "孙", camp: "吴", skill: "制衡", cost: 3, active: true, mode: "extra", timing: "出牌前",
    description: "成功出牌后获得一次受限先手；额外回合不能炸弹或直接获胜。",
    short: "出牌后额外获得一次先手"
  },
  zhangfei: {
    name: "张飞", mark: "张", camp: "蜀", skill: "咆哮", cost: 2, active: true, mode: "powerDouble", timing: "出牌前",
    description: "下一手三张或飞机成功打出时，额外使倍率×2；不与炸弹叠加。",
    short: "强力牌型额外翻倍"
  },
  zhaoyun: {
    name: "赵云", mark: "赵", camp: "蜀", skill: "龙胆", cost: 2, active: true, mode: "boost", boost: 1, timing: "出牌前",
    description: "选中的合法牌型本次牌力提高1级；进入残局时补充谋略。",
    short: "牌力提高1级，擅长残局"
  },
  liubei: {
    name: "刘备", mark: "刘", camp: "蜀", skill: "仁德", cost: 2, active: true, mode: "gift", timing: "手牌多于5张",
    description: "手牌多于5张时交给队友一张牌，随后结束本次回合。",
    short: "将一张牌交给联军队友"
  },
  zhouyu: {
    name: "周瑜", mark: "周", camp: "吴", skill: "火计", cost: 3, active: true, mode: "double", timing: "出牌前",
    description: "下一手非炸弹牌成功打出时额外使倍率×2，不与炸弹叠加。",
    short: "下一手牌额外翻倍"
  }
};

const GENERAL_POOLS = {
  lord: ["caocao", "lvbu", "sunquan"],
  ally: ["guanyu", "zhuge", "liubei", "zhaoyun", "zhangfei", "zhouyu"]
};

const STARTING_SCORE = 1000;
const GAME_MODES = {
  standard: { name: "标准", basePoints: 50, maxMultiplier: 8 },
  fast: { name: "快速", basePoints: 100, maxMultiplier: 16 }
};

const COMBO_NAMES = {
  single: "单骑", pair: "双骑", triple: "三军", triple_single: "三带一",
  triple_pair: "三带二", straight: "长驱直入", double_straight: "连营",
  plane: "铁骑连阵", plane_single: "铁骑带翼", plane_pair: "铁骑双翼",
  four_two_single: "四方破阵", four_two_pair: "四方连营", bomb: "火攻",
  rocket: "天命绝杀"
};

const state = {
  selectedRole: null,
  selectedGeneral: null,
  matchMode: "standard",
  modeLocked: false,
  players: [],
  scores: [STARTING_SCORE, STARTING_SCORE, STARTING_SCORE],
  kitty: [],
  discard: [],
  turn: 0,
  lastPlay: null,
  passes: 0,
  selectedCards: new Set(),
  pendingSkill: false,
  forcePassTarget: null,
  extraTurnPlayer: null,
  multiplier: 1,
  multiplierEvents: [],
  locked: true,
  paused: false,
  gameOver: false,
  sound: true,
  round: 0,
  timerToken: 0,
  stats: { plays: 0, passes: 0, bombs: 0, skills: 0, bonusPoints: 0 }
};

const dom = {
  startScreen: document.querySelector("#start-screen"),
  gameScreen: document.querySelector("#game-screen"),
  startBtn: document.querySelector("#start-btn"),
  setupRound: document.querySelector("#setup-round"),
  setupObjective: document.querySelector("#setup-objective"),
  setupScores: document.querySelector("#setup-scores"),
  setupNote: document.querySelector("#setup-note"),
  modeOptions: document.querySelectorAll("[data-mode]"),
  modeLockNote: document.querySelector("#mode-lock-note"),
  roleOptions: document.querySelector("#role-options"),
  generalOptions: document.querySelector("#general-options"),
  generalStep: document.querySelector("#general-step"),
  poolTitle: document.querySelector("#pool-title"),
  playerHand: document.querySelector("#player-hand"),
  handCount: document.querySelector("#hand-count"),
  selectionInfo: document.querySelector("#selection-info"),
  playerIdentity: document.querySelector("#player-identity"),
  seat1: document.querySelector("#seat-1"),
  seat2: document.querySelector("#seat-2"),
  lastPlay: document.querySelector("#last-play"),
  turnBanner: document.querySelector("#turn-banner"),
  actionCallout: document.querySelector("#action-callout"),
  kittyCards: document.querySelector("#kitty-cards"),
  battleLog: document.querySelector("#battle-log"),
  heroStage: document.querySelector(".battle-log-wrap"),
  playBtn: document.querySelector("#play-btn"),
  passBtn: document.querySelector("#pass-btn"),
  hintBtn: document.querySelector("#hint-btn"),
  skillBtn: document.querySelector("#skill-btn"),
  skillName: document.querySelector("#skill-name"),
  skillCost: document.querySelector("#skill-cost"),
  restartBtn: document.querySelector("#restart-btn"),
  soundBtn: document.querySelector("#sound-btn"),
  helpBtn: document.querySelector("#help-btn"),
  roundLabel: document.querySelector("#round-label"),
  phaseLabel: document.querySelector("#phase-label"),
  modeLabel: document.querySelector("#mode-label"),
  multiplierLabel: document.querySelector("#multiplier-label"),
  settlementPreview: document.querySelector("#settlement-preview"),
  multiplierHistory: document.querySelector("#multiplier-history"),
  multiplierRule: document.querySelector("#multiplier-rule"),
  modal: document.querySelector("#modal"),
  modalContent: document.querySelector("#modal-content"),
  modalClose: document.querySelector("#modal-close"),
  toast: document.querySelector("#toast")
};

const MODAL_FOCUSABLE_SELECTOR = [
  "button:not([disabled])",
  "[href]",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])'
].join(",");

let modalReturnFocus = null;

function syncPressedState(elements, isSelected) {
  elements.forEach(element => {
    element.setAttribute("aria-pressed", String(isSelected(element)));
  });
}

function modalFocusableElements() {
  return [...dom.modal.querySelectorAll(MODAL_FOCUSABLE_SELECTOR)]
    .filter(element => !element.hidden && element.getAttribute("aria-hidden") !== "true");
}

function openModal(label, preferredFocusSelector = "#modal-close") {
  if (dom.modal.classList.contains("hidden")) {
    modalReturnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  }
  dom.modal.setAttribute("aria-label", label);
  dom.modal.classList.remove("hidden");
  const focusTarget = dom.modal.querySelector(preferredFocusSelector) || modalFocusableElements()[0];
  focusTarget?.focus();
}

function trapModalFocus(event) {
  const focusable = modalFocusableElements();
  if (!focusable.length) {
    event.preventDefault();
    return;
  }
  const first = focusable[0];
  const last = focusable.at(-1);
  const active = document.activeElement;
  if (!dom.modal.contains(active)) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
    return;
  }
  if ((event.shiftKey && active === first) || (!event.shiftKey && active === last)) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
  }
}

function createDeck() {
  const deck = [];
  let id = 0;
  for (let rank = 3; rank <= 15; rank += 1) {
    for (const suit of SUITS) {
      deck.push({ id: `c${id++}`, rank, suit: suit.id, symbol: suit.symbol, red: suit.red });
    }
  }
  deck.push({ id: `c${id++}`, rank: 16, suit: "joker", symbol: "◐", red: false });
  deck.push({ id: `c${id++}`, rank: 17, suit: "joker", symbol: "●", red: true });
  return deck;
}

function shuffle(cards) {
  const copy = [...cards];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function sortHand(cards) {
  return cards.sort((a, b) => b.rank - a.rank || Number(b.red) - Number(a.red) || a.id.localeCompare(b.id));
}

function groupByRank(cards) {
  const groups = new Map();
  for (const card of cards) {
    if (!groups.has(card.rank)) groups.set(card.rank, []);
    groups.get(card.rank).push(card);
  }
  return groups;
}

function isConsecutive(ranks) {
  return ranks.every((rank, index) => index === 0 || rank === ranks[index - 1] + 1);
}

function classifyCards(cards) {
  const sorted = [...cards].sort((a, b) => a.rank - b.rank);
  const size = sorted.length;
  if (!size) return null;

  const groups = groupByRank(sorted);
  const entries = [...groups.entries()].sort((a, b) => a[0] - b[0]);
  const ranks = entries.map(([rank]) => rank);
  const counts = entries.map(([, list]) => list.length);
  const make = (type, mainRank, chain = 1) => ({
    type, mainRank, power: mainRank, size, chain, name: COMBO_NAMES[type]
  });

  if (size === 2 && ranks.includes(16) && ranks.includes(17)) return make("rocket", 17);
  if (entries.length === 1) {
    if (size === 1) return make("single", ranks[0]);
    if (size === 2) return make("pair", ranks[0]);
    if (size === 3) return make("triple", ranks[0]);
    if (size === 4) return make("bomb", ranks[0]);
  }

  if (size === 4 && counts.includes(3)) {
    return make("triple_single", entries.find(([, list]) => list.length === 3)[0]);
  }
  if (size === 5 && counts.includes(3) && counts.includes(2)) {
    return make("triple_pair", entries.find(([, list]) => list.length === 3)[0]);
  }

  if (size >= 5 && entries.length === size && ranks.at(-1) < 15 && isConsecutive(ranks)) {
    return make("straight", ranks.at(-1), size);
  }
  if (size >= 6 && size % 2 === 0 && counts.every(count => count === 2) && ranks.at(-1) < 15 && isConsecutive(ranks)) {
    return make("double_straight", ranks.at(-1), ranks.length);
  }

  const tryPlane = (wingMode) => {
    const unit = wingMode === "none" ? 3 : wingMode === "single" ? 4 : 5;
    if (size % unit !== 0) return null;
    const chain = size / unit;
    if (chain < 2) return null;
    const possibleTriples = entries.filter(([rank, list]) => rank < 15 && list.length >= 3).map(([rank]) => rank);
    for (let start = 0; start <= possibleTriples.length - chain; start += 1) {
      const run = possibleTriples.slice(start, start + chain);
      if (!isConsecutive(run)) continue;
      const remainder = sorted.filter(card => !run.includes(card.rank) || groups.get(card.rank).indexOf(card) >= 3);
      if (wingMode === "none" && remainder.length === 0) return make("plane", run.at(-1), chain);
      if (wingMode === "single" && remainder.length === chain) return make("plane_single", run.at(-1), chain);
      if (wingMode === "pair" && remainder.length === chain * 2) {
        const remainderGroups = groupByRank(remainder);
        if ([...remainderGroups.values()].every(list => list.length === 2)) return make("plane_pair", run.at(-1), chain);
      }
    }
    return null;
  };

  const plane = tryPlane("none") || tryPlane("single") || tryPlane("pair");
  if (plane) return plane;

  if (size === 6 && counts.includes(4)) {
    return make("four_two_single", entries.find(([, list]) => list.length === 4)[0]);
  }
  if (size === 8 && counts.includes(4)) {
    const fourRank = entries.find(([, list]) => list.length === 4)?.[0];
    const rest = entries.filter(([rank]) => rank !== fourRank);
    if (fourRank && rest.length === 2 && rest.every(([, list]) => list.length === 2)) {
      return make("four_two_pair", fourRank);
    }
  }

  return null;
}

function canBeat(combo, lastCombo, boost = 0) {
  if (!combo) return false;
  if (!lastCombo) return true;
  if (lastCombo.type === "rocket") return false;
  if (combo.type === "rocket") return true;
  if (combo.type === "bomb" && lastCombo.type !== "bomb") return true;
  if (combo.type !== lastCombo.type || combo.size !== lastCombo.size) return false;
  return combo.mainRank + boost > (lastCombo.power ?? lastCombo.mainRank);
}

function makePlayer(id, role, generalId, ai) {
  const general = GENERAL_DATA[generalId];
  return {
    id, role, generalId, ai, hand: [], strategy: 2,
    maxStrategy: 3, skillUsed: false, passiveTriggered: false, skillReadyNotified: false,
    name: general.name, displayName: ai ? `${general.name}军` : "你"
  };
}

function pickRandom(list, excluded = []) {
  const available = list.filter(item => !excluded.includes(item));
  return available[Math.floor(Math.random() * available.length)] || list[0];
}

function currentMode() {
  return GAME_MODES[state.matchMode];
}

function prepareRoundSelection(resetScores = false) {
  state.timerToken += 1;
  if (resetScores) {
    state.scores = [STARTING_SCORE, STARTING_SCORE, STARTING_SCORE];
    state.round = 0;
    state.matchMode = "standard";
    state.modeLocked = false;
  }
  state.gameOver = false;
  state.paused = false;
  state.selectedRole = null;
  state.selectedGeneral = null;
  state.players = [];
  state.selectedCards.clear();
  state.pendingSkill = false;
  state.extraTurnPlayer = null;
  dom.gameScreen.classList.add("hidden");
  dom.startScreen.classList.remove("hidden");
  dom.roleOptions.querySelectorAll("[data-role]").forEach(item => item.classList.remove("selected"));
  syncPressedState(dom.roleOptions.querySelectorAll("[data-role]"), () => false);
  dom.generalStep.classList.add("locked-step");
  dom.poolTitle.textContent = "选择武将 · 请先选择阵营";
  dom.generalOptions.innerHTML = '<p class="pool-placeholder">阵营决定后，将开启对应武将池</p>';
  dom.startBtn.disabled = true;
  dom.startBtn.querySelector("span").textContent = "请先完成阵营与武将选择";
  renderSetupState();
}

function renderSetupState() {
  const mode = currentMode();
  dom.setupRound.textContent = `积分赛 · 第${toChineseNumber(state.round + 1)}轮`;
  dom.setupObjective.textContent = state.selectedRole === "lord"
    ? "本轮目标：独自率先出完全部手牌"
    : state.selectedRole === "ally"
      ? "本轮目标：协助联军任一人率先出完"
      : "先选择本轮阵营，再选择对应武将";
  const labels = ["你", "玩家甲", "玩家乙"];
  dom.setupScores.innerHTML = state.scores.map((score, index) =>
    `<span class="setup-score"><b>${Math.max(0, Math.round(score))}</b><small>${labels[index]}</small></span>`
  ).join("");
  dom.modeOptions.forEach(button => {
    const selected = button.dataset.mode === state.matchMode;
    button.classList.toggle("selected", selected);
    button.setAttribute("aria-pressed", String(selected));
    button.disabled = state.modeLocked;
  });
  dom.modeLockNote.textContent = state.modeLocked ? `本场已锁定为${mode.name}模式` : "开赛后本场锁定";
  dom.setupNote.textContent = `三方初始积分${STARTING_SCORE} · ${mode.name}底分${mode.basePoints} · 最高×${mode.maxMultiplier} · 任一玩家归零结束`;
}

function renderGeneralPool() {
  if (!state.selectedRole) return;
  const pool = GENERAL_POOLS[state.selectedRole];
  dom.generalStep.classList.remove("locked-step");
  dom.poolTitle.textContent = `${roleText(state.selectedRole)}武将池 · ${pool.length}名可选`;
  dom.generalOptions.innerHTML = pool.map(generalId => {
    const general = GENERAL_DATA[generalId];
    const colorClass = state.selectedRole === "lord" ? "dark" : general.camp === "吴" ? "blue" : "";
    return `<button class="general-card" data-general="${generalId}" aria-pressed="${generalId === state.selectedGeneral}">
      <span class="general-mark portrait-base portrait-${generalId} ${colorClass}" data-portrait="${generalId}">${general.mark}</span>
      <span><strong>${general.name}</strong><small>${general.skill} · ${general.short}</small></span>
    </button>`;
  }).join("");
}

function beginGame() {
  if (!state.selectedRole || !state.selectedGeneral) {
    showToast("请先依次选择阵营与武将");
    return;
  }
  state.round += 1;
  state.timerToken += 1;
  state.gameOver = false;
  state.paused = false;
  state.locked = true;
  state.lastPlay = null;
  state.passes = 0;
  state.selectedCards.clear();
  state.pendingSkill = false;
  state.forcePassTarget = null;
  state.extraTurnPlayer = null;
  state.multiplier = 1;
  state.multiplierEvents = [{ playerId: null, source: "初始倍率", from: 1, to: 1, bonus: 0 }];
  state.modeLocked = true;
  state.discard = [];
  state.stats = { plays: 0, passes: 0, bombs: 0, skills: 0, bonusPoints: 0 };

  if (state.selectedRole === "lord") {
    const allyOne = pickRandom(GENERAL_POOLS.ally);
    const allyTwo = pickRandom(GENERAL_POOLS.ally, [allyOne]);
    state.players = [
      makePlayer(0, "lord", state.selectedGeneral, false),
      makePlayer(1, "ally", allyOne, true),
      makePlayer(2, "ally", allyTwo, true)
    ];
  } else {
    const lordGeneral = pickRandom(GENERAL_POOLS.lord);
    const allyGeneral = pickRandom(GENERAL_POOLS.ally, [state.selectedGeneral]);
    state.players = [
      makePlayer(0, "ally", state.selectedGeneral, false),
      makePlayer(1, "lord", lordGeneral, true),
      makePlayer(2, "ally", allyGeneral, true)
    ];
  }

  const deck = shuffle(createDeck());
  for (let i = 0; i < 51; i += 1) state.players[i % 3].hand.push(deck[i]);
  state.kitty = deck.slice(51);
  const lord = state.players.find(player => player.role === "lord");
  lord.hand.push(...state.kitty);
  state.players.forEach(player => sortHand(player.hand));

  dom.startScreen.classList.add("hidden");
  dom.gameScreen.classList.remove("hidden");
  dom.roundLabel.textContent = `第${toChineseNumber(state.round)}轮`;
  dom.phaseLabel.textContent = state.selectedRole === "lord" ? "目标：独自率先出完" : "目标：联军任一人率先出完";
  dom.modeLabel.textContent = currentMode().name;
  dom.multiplierLabel.textContent = "倍率 ×1";
  dom.battleLog.innerHTML = "";
  addLog(`<b>${lord.name}</b> 承天命成为霸主，获得三张底牌。`);
  const allyPartner = state.players.find(player => player.role === "ally" && player.id !== 0);
  addLog(state.selectedRole === "lord" ? "本轮目标：独自率先出完全部手牌。" : `本轮目标：你与${allyPartner.name}任一人率先出完。`, "skill");
  addLog(`${currentMode().name}模式：底分 ${currentMode().basePoints}，倍率上限 ×${currentMode().maxMultiplier}。`);
  renderAll();
  playSound("start");
  startTurn(lord.id, 900);
}

function toChineseNumber(number) {
  const digits = ["零", "一", "二", "三", "四", "五", "六", "七", "八", "九", "十"];
  return number <= 10 ? digits[number] : String(number);
}

function startTurn(playerId, delay = 0) {
  if (state.gameOver) return;
  state.turn = playerId;
  state.locked = playerId !== 0;
  state.selectedCards.clear();
  renderAll();
  const token = state.timerToken;
  const player = state.players[playerId];

  if (playerId === 0) {
    state.locked = false;
    renderControls();
    if (state.forcePassTarget === 0) {
      window.setTimeout(() => {
        if (token !== state.timerToken || state.gameOver) return;
        state.forcePassTarget = null;
        showCallout("挟令 · 被迫不出");
        passTurn(0, true);
      }, 650);
    } else {
      const general = GENERAL_DATA[player.generalId];
      if (general.active && !player.skillUsed && player.strategy >= general.cost && !player.skillReadyNotified) {
        player.skillReadyNotified = true;
        window.setTimeout(() => showToast(`技能已就绪：点击右侧「${general.skill}」即可发动`), 350);
      }
    }
    return;
  }

  const seat = document.querySelector(`#seat-${playerId}`);
  seat?.classList.add("thinking");
  window.setTimeout(() => {
    if (token !== state.timerToken || state.gameOver) return;
    if (state.paused) {
      startTurn(playerId, 450);
      return;
    }
    aiTakeTurn(player);
  }, delay || 700 + Math.random() * 550);
}

function playSelectedCards() {
  if (state.turn !== 0 || state.locked || state.gameOver) return;
  const player = state.players[0];
  const cards = player.hand.filter(card => state.selectedCards.has(card.id));
  const combo = classifyCards(cards);
  if (!combo) {
    showToast("这几张牌暂时无法组成有效牌型");
    playSound("error");
    return;
  }

  const restrictedExtraTurn = state.extraTurnPlayer === player.id;
  if (restrictedExtraTurn && ["bomb", "rocket"].includes(combo.type)) {
    showToast("制衡的额外回合不能使用炸弹或王炸");
    return;
  }
  if (restrictedExtraTurn && cards.length === player.hand.length) {
    showToast("制衡的额外回合不能直接出完手牌");
    return;
  }

  let boost = 0;
  let skillLabel = "";
  const general = GENERAL_DATA[player.generalId];
  const options = {};
  if (state.pendingSkill) {
    skillLabel = general.skill;
    if (general.mode === "boost") {
      if (player.generalId === "guanyu" && !cards.some(card => card.red)) {
        showToast("武圣需要牌型中至少有一张红色牌");
        return;
      }
      if (["bomb", "rocket"].includes(combo.type)) {
        showToast(`${general.skill}不能强化炸弹或王炸`);
        return;
      }
      boost = general.boost;
    }
    if (["double", "powerDouble"].includes(general.mode) && ["bomb", "rocket"].includes(combo.type)) {
      showToast("倍率技能不能与炸弹或王炸的翻倍叠加");
      return;
    }
    if (general.mode === "powerDouble" && !/triple|plane/.test(combo.type)) {
      showToast("咆哮只对三张或飞机类牌型生效");
      return;
    }
    if (general.mode === "extra" && player.hand.length - cards.length < 2) {
      showToast("发动制衡后必须至少保留两张手牌，额外回合不能直接获胜");
      return;
    }
  }

  if (!canBeat(combo, state.lastPlay?.combo, boost)) {
    showToast("这手牌压不过当前牌型");
    playSound("error");
    return;
  }

  if (state.pendingSkill) {
    player.strategy -= general.cost;
    player.skillUsed = true;
    state.stats.skills += 1;
    state.pendingSkill = false;
    options.skillLabel = skillLabel;
    options.forceEnemy = general.mode === "force";
    options.extraTurn = general.mode === "extra";
    options.skillMultiplier = ["double", "powerDouble"].includes(general.mode);
  }

  playCards(player, cards, { ...options, boost });
}

function playCards(player, cards, options = {}) {
  const combo = classifyCards(cards);
  if (!combo) return false;
  const boost = options.boost || 0;
  const wasRestrictedExtraTurn = state.extraTurnPlayer === player.id;
  if (wasRestrictedExtraTurn) state.extraTurnPlayer = null;
  combo.power = combo.mainRank + boost;

  const ids = new Set(cards.map(card => card.id));
  player.hand = player.hand.filter(card => !ids.has(card.id));
  state.discard.push(...cards);
  state.lastPlay = { playerId: player.id, cards: [...cards], combo, boost };
  state.passes = 0;
  state.stats.plays += 1;
  if (["bomb", "rocket"].includes(combo.type)) {
    state.stats.bombs += 1;
    const bonus = combo.type === "rocket" ? 50 : 20;
    increaseMultiplier(2, player, combo.name, bonus);
  }
  if (options.skillMultiplier && !["bomb", "rocket"].includes(combo.type)) increaseMultiplier(2, player, options.skillLabel, 0);

  let gain = 1;
  if (["bomb", "rocket", "straight", "double_straight", "plane", "plane_single", "plane_pair"].includes(combo.type)) gain += 1;
  player.strategy = Math.min(player.maxStrategy, player.strategy + gain);

  if (player.generalId === "zhaoyun" && player.hand.length <= 5 && !player.passiveTriggered) {
    player.passiveTriggered = true;
    player.strategy = Math.min(player.maxStrategy, player.strategy + 2);
    addLog(`<b>${player.name}</b> 发动龙胆，残局谋略提升。`, "skill");
  }

  if (options.skillLabel) {
    addLog(`<b>${player.name}</b> 发动「${options.skillLabel}」。`, "skill");
    showCallout(`${options.skillLabel}！`);
  } else {
    showCallout(combo.name);
  }
  addLog(`<b>${player.name}</b> 打出 ${combo.name} · ${cards.length}张。`);

  if (options.forceEnemy) state.forcePassTarget = findNextEnemy(player.id);
  state.selectedCards.clear();
  playSound(["bomb", "rocket"].includes(combo.type) ? "bomb" : "play");

  if (player.hand.length === 0) {
    finishGame(player);
    return true;
  }

  renderAll();
  if (options.extraTurn) {
    state.lastPlay = null;
    state.passes = 0;
    state.extraTurnPlayer = player.id;
    addLog(`<b>${player.name}</b> 制衡得势，继续领牌。`, "skill");
    startTurn(player.id, 550);
  } else {
    startTurn((player.id + 1) % 3, 700);
  }
  return true;
}

function increaseMultiplier(factor, player, source, bonus = 0) {
  const previous = state.multiplier;
  state.multiplier = Math.min(currentMode().maxMultiplier, state.multiplier * factor);
  state.multiplierEvents.push({ playerId: player.id, source, from: previous, to: state.multiplier, bonus });
  if (bonus > 0) {
    state.scores[player.id] += bonus;
    state.stats.bonusPoints += bonus;
    addLog(`<b>${player.name}</b> 以${source}获得 ${bonus} 积分奖励。`, "skill");
  }
  addLog(`${source}触发翻倍：倍率 ×${previous} → ×${state.multiplier}。`, "skill");
  dom.multiplierLabel.textContent = `倍率 ×${state.multiplier}`;
  if (state.multiplier !== previous) {
    dom.multiplierLabel.classList.remove("pulse");
    void dom.multiplierLabel.offsetWidth;
    dom.multiplierLabel.classList.add("pulse");
  }
  renderEconomyInfo();
}

function passTurn(playerId, forced = false) {
  if (state.gameOver || !state.lastPlay || state.lastPlay.playerId === playerId) return;
  const player = state.players[playerId];
  state.passes += 1;
  state.stats.passes += 1;
  player.strategy = Math.min(player.maxStrategy, player.strategy + 1);
  addLog(`<b>${player.name}</b> ${forced ? "受令停手" : "选择不出"}。`, forced ? "skill" : "");
  if (!forced) showCallout("不出");
  playSound("pass");

  if (state.passes >= 2) {
    const leader = state.lastPlay.playerId;
    state.lastPlay = null;
    state.passes = 0;
    addLog(`<b>${state.players[leader].name}</b> 赢得本轮牌权。`);
    renderAll();
    startTurn(leader, 650);
  } else {
    renderAll();
    startTurn((playerId + 1) % 3, 520);
  }
}

function findNextEnemy(playerId) {
  const role = state.players[playerId].role;
  for (let offset = 1; offset <= 2; offset += 1) {
    const candidate = (playerId + offset) % 3;
    if (state.players[candidate].role !== role) return candidate;
  }
  return null;
}

function allRuns(ranks, minLength) {
  const sorted = [...new Set(ranks)].sort((a, b) => a - b);
  const runs = [];
  let block = [];
  const flush = () => {
    if (block.length >= minLength) {
      for (let length = minLength; length <= block.length; length += 1) {
        for (let start = 0; start <= block.length - length; start += 1) runs.push(block.slice(start, start + length));
      }
    }
    block = [];
  };
  for (const rank of sorted) {
    if (!block.length || rank === block.at(-1) + 1) block.push(rank);
    else { flush(); block.push(rank); }
  }
  flush();
  return runs;
}

function generateCandidates(hand) {
  const groups = groupByRank([...hand].sort((a, b) => a.rank - b.rank));
  const ranks = [...groups.keys()].sort((a, b) => a - b);
  const candidates = new Map();
  const add = cards => {
    const combo = classifyCards(cards);
    if (!combo) return;
    const key = cards.map(card => card.id).sort().join("-");
    candidates.set(key, { cards: [...cards], combo });
  };

  for (const rank of ranks) {
    const cards = groups.get(rank);
    add(cards.slice(0, 1));
    if (cards.length >= 2) add(cards.slice(0, 2));
    if (cards.length >= 3) add(cards.slice(0, 3));
    if (cards.length === 4) add(cards.slice(0, 4));
  }
  if (groups.has(16) && groups.has(17)) add([groups.get(16)[0], groups.get(17)[0]]);

  const tripleRanks = ranks.filter(rank => groups.get(rank).length >= 3);
  for (const tripleRank of tripleRanks) {
    const triple = groups.get(tripleRank).slice(0, 3);
    for (const rank of ranks.filter(rank => rank !== tripleRank)) {
      add([...triple, groups.get(rank)[0]]);
      if (groups.get(rank).length >= 2) add([...triple, ...groups.get(rank).slice(0, 2)]);
    }
  }

  for (const run of allRuns(ranks.filter(rank => rank < 15), 5)) {
    add(run.map(rank => groups.get(rank)[0]));
  }
  for (const run of allRuns(ranks.filter(rank => rank < 15 && groups.get(rank).length >= 2), 3)) {
    add(run.flatMap(rank => groups.get(rank).slice(0, 2)));
  }

  for (const run of allRuns(tripleRanks.filter(rank => rank < 15), 2)) {
    const core = run.flatMap(rank => groups.get(rank).slice(0, 3));
    add(core);
    const coreIds = new Set(core.map(card => card.id));
    const leftovers = [...hand].sort((a, b) => a.rank - b.rank).filter(card => !coreIds.has(card.id) && !run.includes(card.rank));
    if (leftovers.length >= run.length) add([...core, ...leftovers.slice(0, run.length)]);
    const pairRanks = ranks.filter(rank => !run.includes(rank) && groups.get(rank).length >= 2);
    if (pairRanks.length >= run.length) {
      add([...core, ...pairRanks.slice(0, run.length).flatMap(rank => groups.get(rank).slice(0, 2))]);
    }
  }

  for (const rank of ranks.filter(rank => groups.get(rank).length === 4)) {
    const core = groups.get(rank).slice(0, 4);
    const rest = [...hand].sort((a, b) => a.rank - b.rank).filter(card => card.rank !== rank);
    if (rest.length >= 2) add([...core, ...rest.slice(0, 2)]);
    const pairRanks = ranks.filter(other => other !== rank && groups.get(other).length >= 2);
    if (pairRanks.length >= 2) add([...core, ...pairRanks.slice(0, 2).flatMap(other => groups.get(other).slice(0, 2))]);
  }

  return [...candidates.values()];
}

function chooseLead(candidates, handSize) {
  return [...candidates].sort((a, b) => {
    const score = candidate => {
      if (candidate.cards.length === handSize) return -10000;
      const powerPenalty = ["bomb", "rocket"].includes(candidate.combo.type) ? 500 : 0;
      const lonelyHighCard = candidate.combo.type === "single" && candidate.combo.mainRank >= 15 ? 80 : 0;
      return powerPenalty + lonelyHighCard - candidate.cards.length * 24 + candidate.combo.mainRank;
    };
    return score(a) - score(b);
  })[0];
}

function chooseResponse(candidates, lastCombo, handSize) {
  const valid = candidates.filter(candidate => canBeat(candidate.combo, lastCombo));
  return valid.sort((a, b) => {
    const score = candidate => {
      if (candidate.cards.length === handSize) return -10000;
      const bombPenalty = ["bomb", "rocket"].includes(candidate.combo.type) && !["bomb", "rocket"].includes(lastCombo.type) ? 700 : 0;
      return bombPenalty + candidate.combo.mainRank + candidate.cards.length * 2;
    };
    return score(a) - score(b);
  })[0] || null;
}

function aiTakeTurn(player) {
  document.querySelector(`#seat-${player.id}`)?.classList.remove("thinking");
  if (state.forcePassTarget === player.id) {
    state.forcePassTarget = null;
    showCallout("挟令 · 被迫不出");
    passTurn(player.id, true);
    return;
  }

  const candidates = generateCandidates(player.hand);
  let choice = state.lastPlay ? chooseResponse(candidates, state.lastPlay.combo, player.hand.length) : chooseLead(candidates, player.hand.length);

  if (state.lastPlay) {
    const lastPlayer = state.players[state.lastPlay.playerId];
    const sameCamp = lastPlayer.role === player.role;
    if (sameCamp && (lastPlayer.hand.length <= 5 || player.hand.length > 5)) choice = null;
  }

  if (!choice && state.lastPlay && player.generalId === "lvbu" && player.strategy >= 2 && !player.skillUsed && state.players[state.lastPlay.playerId].role !== player.role) {
    choice = candidates
      .filter(candidate => !["bomb", "rocket"].includes(candidate.combo.type) && canBeat(candidate.combo, state.lastPlay.combo, 3))
      .sort((a, b) => a.combo.mainRank - b.combo.mainRank)[0] || null;
    if (choice) {
      player.strategy -= 2;
      player.skillUsed = true;
      state.stats.skills += 1;
      playCards(player, choice.cards, { boost: 3, skillLabel: "无双" });
      return;
    }
  }

  if (!choice) {
    passTurn(player.id);
    return;
  }
  playCards(player, choice.cards);
}

function useSkill() {
  if (state.turn !== 0 || state.locked || state.gameOver) return;
  const player = state.players[0];
  const general = GENERAL_DATA[player.generalId];
  if (!general.active) {
    showToast("该武将使用的是自动触发技能");
    return;
  }
  if (player.skillUsed) {
    showToast(`${general.skill}本轮已经使用过`);
    return;
  }
  if (player.strategy < general.cost) {
    showToast(`谋略不足，还需要 ${general.cost - player.strategy} 点`);
    return;
  }

  if (general.mode === "seize") {
    if (!state.lastPlay || state.lastPlay.playerId === 0) {
      showToast("当前已经由你领牌，无需使用空城");
      return;
    }
    if (state.players[state.lastPlay.playerId].role === player.role) {
      showToast("当前牌权属于联军队友，无需使用空城");
      return;
    }
    const hasLegalResponse = generateCandidates(player.hand).some(candidate => canBeat(candidate.combo, state.lastPlay.combo));
    if (player.hand.length > 5 && hasLegalResponse) {
      showToast("空城只能在无法压制，或手牌不超过5张时发动");
      return;
    }
    player.strategy -= general.cost;
    player.skillUsed = true;
    state.stats.skills += 1;
    state.lastPlay = null;
    state.passes = 0;
    state.selectedCards.clear();
    addLog("<b>诸葛亮</b> 发动「空城」，重掌牌局先机。", "skill");
    showCallout("空城 · 夺回先手");
    playSound("skill");
    renderAll();
    return;
  }

  if (general.mode === "gift") {
    const selected = player.hand.filter(card => state.selectedCards.has(card.id));
    const teammate = state.players.find(other => other.id !== player.id && other.role === "ally");
    if (player.role !== "ally" || !teammate) {
      showToast("仁德只能在联军阵营中使用");
      return;
    }
    if (selected.length !== 1) {
      showToast("请先选择一张准备交给队友的手牌");
      return;
    }
    if (player.hand.length <= 5) {
      showToast("仁德只能在手牌多于5张时发动");
      return;
    }
    const gifted = selected[0];
    player.hand = player.hand.filter(card => card.id !== gifted.id);
    teammate.hand.push(gifted);
    sortHand(teammate.hand);
    player.strategy -= general.cost;
    player.skillUsed = true;
    state.stats.skills += 1;
    state.selectedCards.clear();
    addLog(`<b>刘备</b> 发动「仁德」，将一张手牌交给${teammate.name}并结束回合。`, "skill");
    showCallout("仁德 · 赠牌退让");
    playSound("skill");
    renderAll();
    endTurnAfterSkill(player.id);
    return;
  }

  if (general.mode === "boost" && (!state.lastPlay || state.lastPlay.playerId === 0)) {
    showToast(`${general.skill}用于压制对手，当前由你领牌无需发动`);
    return;
  }
  state.pendingSkill = !state.pendingSkill;
  showToast(state.pendingSkill ? `${general.skill}已准备：选择手牌并点击“出牌”即可生效` : `已取消${general.skill}`);
  playSound("skill");
  renderControls();
  updateSelectionInfo();
}

function useHint() {
  if (state.turn !== 0 || state.locked || state.gameOver) return;
  const player = state.players[0];
  const candidates = generateCandidates(player.hand);
  const general = GENERAL_DATA[player.generalId];
  let usable = candidates;
  if (state.extraTurnPlayer === player.id) {
    usable = usable.filter(candidate => !["bomb", "rocket"].includes(candidate.combo.type) && candidate.cards.length < player.hand.length);
  }
  if (state.pendingSkill && general.mode === "extra") {
    usable = usable.filter(candidate => player.hand.length - candidate.cards.length >= 2);
  }
  if (state.pendingSkill && ["double", "powerDouble"].includes(general.mode)) {
    usable = usable.filter(candidate => !["bomb", "rocket"].includes(candidate.combo.type));
  }
  if (state.pendingSkill && general.mode === "powerDouble") {
    usable = usable.filter(candidate => /triple|plane/.test(candidate.combo.type));
  }
  let choice = state.lastPlay ? chooseResponse(usable, state.lastPlay.combo, player.hand.length) : chooseLead(usable, player.hand.length);

  if (state.pendingSkill && general.mode === "boost") {
    const boosted = usable.filter(candidate =>
      (player.generalId !== "guanyu" || candidate.cards.some(card => card.red)) &&
      !["bomb", "rocket"].includes(candidate.combo.type) &&
      canBeat(candidate.combo, state.lastPlay?.combo, general.boost)
    );
    choice = boosted.sort((a, b) => a.combo.mainRank - b.combo.mainRank)[0] || null;
  }

  if (!choice) {
    state.selectedCards.clear();
    renderHand();
    updateSelectionInfo();
    showToast("没有能压过的牌，可以选择不出");
    return;
  }
  state.selectedCards = new Set(choice.cards.map(card => card.id));
  renderHand();
  updateSelectionInfo();
  playSound("select");
}

function endTurnAfterSkill(playerId) {
  state.locked = true;
  if (state.lastPlay && state.lastPlay.playerId !== playerId) {
    state.passes += 1;
    state.stats.passes += 1;
    if (state.passes >= 2) {
      const leader = state.lastPlay.playerId;
      state.lastPlay = null;
      state.passes = 0;
      renderAll();
      startTurn(leader, 550);
      return;
    }
  }
  renderAll();
  startTurn((playerId + 1) % 3, 500);
}

function toggleCard(cardId) {
  if (state.turn !== 0 || state.locked || state.gameOver) return;
  if (state.selectedCards.has(cardId)) state.selectedCards.delete(cardId);
  else state.selectedCards.add(cardId);
  renderHand();
  updateSelectionInfo();
  playSound("select");
}

function settleRound(winningRole) {
  const deltas = [0, 0, 0];
  const stake = currentMode().basePoints * state.multiplier;
  const lord = state.players.find(player => player.role === "lord");
  const allies = state.players.filter(player => player.role === "ally");

  if (winningRole === "lord") {
    let totalGain = 0;
    for (const ally of allies) {
      const payment = Math.min(stake, state.scores[ally.id]);
      state.scores[ally.id] -= payment;
      deltas[ally.id] -= payment;
      totalGain += payment;
    }
    state.scores[lord.id] += totalGain;
    deltas[lord.id] += totalGain;
  } else {
    const totalPayment = Math.min(stake * 2, state.scores[lord.id]);
    state.scores[lord.id] -= totalPayment;
    deltas[lord.id] -= totalPayment;
    const firstShare = Math.ceil(totalPayment / 2);
    const secondShare = totalPayment - firstShare;
    state.scores[allies[0].id] += firstShare;
    state.scores[allies[1].id] += secondShare;
    deltas[allies[0].id] += firstShare;
    deltas[allies[1].id] += secondShare;
  }

  state.scores = state.scores.map(score => Math.max(0, score));
  const matchOver = state.scores.some(score => score <= 0);
  const championId = state.scores.indexOf(Math.max(...state.scores));
  return { stake, deltas, matchOver, championId };
}

function finishGame(finisher) {
  state.gameOver = true;
  state.locked = true;
  state.timerToken += 1;
  const userWon = finisher.role === state.players[0].role;
  const title = userWon ? (finisher.role === "lord" ? "一统天下" : "讨伐成功") : (finisher.role === "lord" ? "霸业已成" : "联军告捷");
  const settlement = settleRound(finisher.role);
  addLog(`<b>${finisher.name}</b> 出完所有手牌，${finisher.role === "lord" ? "霸主" : "联军"}获胜。`, "skill");
  addLog(`本轮按底分 ${currentMode().basePoints} × 倍率 ${state.multiplier} 结算。`, "skill");
  playSound(userWon ? "win" : "lose");
  renderAll();
  window.setTimeout(() => showResult(userWon, title, finisher, settlement), 650);
}

function renderAll() {
  if (!state.players.length) return;
  dom.multiplierLabel.textContent = `倍率 ×${state.multiplier}`;
  renderEconomyInfo();
  renderSeat(1, dom.seat1);
  renderSeat(2, dom.seat2);
  renderPlayerIdentity();
  renderHand();
  renderBattlefield();
  renderKitty();
  renderControls();
}

function renderEconomyInfo() {
  if (!state.players.length) return;
  const mode = currentMode();
  const user = state.players[0];
  const lord = state.players.find(player => player.role === "lord");
  const allies = state.players.filter(player => player.role === "ally");
  const stake = mode.basePoints * state.multiplier;
  let winAmount = 0;
  let loseAmount = 0;

  if (user.role === "lord") {
    winAmount = allies.reduce((sum, ally) => sum + Math.min(stake, state.scores[ally.id]), 0);
    loseAmount = Math.min(stake * 2, state.scores[user.id]);
  } else {
    const totalPayment = Math.min(stake * 2, state.scores[lord.id]);
    winAmount = allies[0].id === user.id ? Math.ceil(totalPayment / 2) : Math.floor(totalPayment / 2);
    loseAmount = Math.min(stake, state.scores[user.id]);
  }

  dom.settlementPreview.innerHTML = `
    <span>实时战果 · 单份${stake}</span>
    <strong>本轮胜利 +${Math.round(winAmount)}</strong>
    <b>本轮失败 -${Math.round(loseAmount)}</b>
    <small>${mode.name}模式 · 底分${mode.basePoints} × ${state.multiplier}</small>`;
  dom.multiplierHistory.innerHTML = state.multiplierEvents.slice(-4).map(event =>
    `<p><i>×${event.to}</i>${event.source}${event.bonus ? ` · +${event.bonus}分` : ""}</p>`
  ).join("");
  dom.multiplierRule.textContent = `${mode.name}模式最高×${mode.maxMultiplier}`;
  dom.modeLabel.textContent = mode.name;
}

function roleText(role) {
  return role === "lord" ? "霸主" : "联军";
}

function renderSeat(playerId, element) {
  const player = state.players[playerId];
  const general = GENERAL_DATA[player.generalId];
  const backs = Array.from({ length: Math.min(player.hand.length, 10) }, () => '<i class="card-back"></i>').join("");
  element.dataset.role = player.role;
  element.dataset.general = player.generalId;
  element.dataset.camp = general.camp;
  element.classList.toggle("active", state.turn === playerId && !state.gameOver);
  element.innerHTML = `
    <div class="seat-top">
      <div class="avatar portrait-base portrait-${player.generalId} ${player.role === "ally" ? "ally" : ""}">${general.mark}</div>
      <div class="seat-name"><strong>${general.name}</strong><small>${general.skill} · ${general.short}</small></div>
      <span class="role-badge ${player.role === "ally" ? "ally" : ""}">${roleText(player.role)}</span>
    </div>
    <div class="seat-bottom">
      <div class="card-backs">${backs}</div>
      <span>余 ${player.hand.length} 张</span>
      <span class="seat-score">${Math.round(state.scores[player.id])}分</span>
      ${strategyHTML(player.strategy)}
    </div>`;
}

function renderPlayerIdentity() {
  const player = state.players[0];
  const general = GENERAL_DATA[player.generalId];
  dom.playerIdentity.dataset.role = player.role;
  dom.playerIdentity.dataset.general = player.generalId;
  dom.playerIdentity.dataset.camp = general.camp;
  if (dom.heroStage) {
    dom.heroStage.dataset.role = player.role;
    dom.heroStage.dataset.general = player.generalId;
    dom.heroStage.dataset.camp = general.camp;
  }
  dom.playerIdentity.innerHTML = `
    <div class="avatar portrait-base portrait-${player.generalId} ${player.role === "ally" ? "ally" : ""}">${general.mark}</div>
    <strong>${general.name} · 你</strong>
    <small class="identity-role ${player.role === "ally" ? "ally" : ""}">${roleText(player.role)}</small>
    <small>${general.skill}：${general.short} · ${Math.round(state.scores[player.id])}分</small>
    <div class="player-strategy"><span>谋略值</span>${strategyHTML(player.strategy)}</div>`;
}

function strategyHTML(value) {
  return `<span class="strategy-pips">${[0, 1, 2].map(index => `<i class="${index < value ? "filled" : ""}"></i>`).join("")}</span>`;
}

function renderHand() {
  const player = state.players[0];
  dom.handCount.textContent = `手牌 ${player.hand.length}`;
  const midpoint = (player.hand.length - 1) / 2;
  const selectionOrder = new Map(Array.from(state.selectedCards, (cardId, index) => [cardId, index + 1]));
  dom.playerHand.style.setProperty("--hand-gaps", String(Math.max(1, player.hand.length - 1)));
  dom.playerHand.dataset.cardCount = String(player.hand.length);
  dom.playerHand.innerHTML = player.hand.map((card, index) => {
    const selected = state.selectedCards.has(card.id);
    const selectedOrder = selectionOrder.get(card.id) || 0;
    const joker = card.rank >= 16;
    const fanPosition = midpoint === 0 ? 0 : (index - midpoint) / midpoint;
    const fanY = Math.pow(Math.abs(fanPosition), 1.7) * 4;
    const cardLabel = joker ? RANK_TEXT[card.rank] : `${RANK_TEXT[card.rank]}${card.symbol}`;
    return `<button class="playing-card ${card.red ? "red" : ""} ${selected ? "selected" : ""} ${joker ? "joker" : ""}"
      data-card-id="${card.id}" data-selection-order="${selectedOrder}" aria-label="${cardLabel}${selected ? `，第${selectedOrder}张选中` : "，未选中"}" aria-pressed="${selected}"
      style="--fan-y:${fanY.toFixed(2)}px;--card-layer:${index + 1}" ${state.turn !== 0 || state.locked ? "disabled" : ""}>
      <span class="card-face" aria-hidden="true">
        <span class="card-rank">${RANK_TEXT[card.rank]}</span>
        <span class="card-suit">${card.symbol}</span>
        <span class="card-center">${joker ? (card.rank === 17 ? "王" : "令") : card.symbol}</span>
        ${selected ? `<span class="selection-order">${selectedOrder}</span>` : ""}
      </span>
    </button>`;
  }).join("");
  dom.playerHand.querySelectorAll("[data-card-id]").forEach(button => {
    button.addEventListener("click", () => toggleCard(button.dataset.cardId));
  });
}

function updateSelectionInfo() {
  const player = state.players[0];
  const cards = player.hand.filter(card => state.selectedCards.has(card.id));
  const combo = classifyCards(cards);
  dom.selectionInfo.className = "";
  if (!cards.length) {
    const general = GENERAL_DATA[player.generalId];
    dom.selectionInfo.textContent = state.extraTurnPlayer === player.id
      ? "制衡额外回合：不能炸弹，也不能直接出完"
      : general.mode === "gift" && !player.skillUsed
        ? "选择一张牌后点击“仁德”可交给队友"
        : "点击手牌进行选择";
    return;
  }
  if (!combo) {
    dom.selectionInfo.textContent = `已选 ${cards.length} 张 · 不是有效牌型`;
    dom.selectionInfo.classList.add("invalid");
    return;
  }
  const general = GENERAL_DATA[player.generalId];
  const boost = state.pendingSkill && general.mode === "boost" ? general.boost : 0;
  const boostText = boost ? ` · ${general.skill}+${boost}` : state.pendingSkill ? ` · ${general.skill}已准备` : "";
  const legal = canBeat(combo, state.lastPlay?.combo, boost);
  dom.selectionInfo.textContent = `${combo.name} · ${cards.length}张${boostText}${legal ? "" : " · 无法压制"}`;
  dom.selectionInfo.classList.add(legal ? "valid" : "invalid");
}

function renderBattlefield() {
  const current = state.players[state.turn];
  dom.turnBanner.textContent = state.gameOver ? "牌局已定" : state.turn === 0 ? "轮到你出牌" : `${current.name}正在谋划`;
  dom.turnBanner.classList.toggle("yours", state.turn === 0 && !state.gameOver);
  if (!state.lastPlay) {
    dom.lastPlay.innerHTML = '<p>新一轮 · 可出任意合法牌型</p><div class="mini-cards"></div>';
    return;
  }
  const player = state.players[state.lastPlay.playerId];
  const boostText = state.lastPlay.boost ? ` · 牌力+${state.lastPlay.boost}` : "";
  dom.lastPlay.innerHTML = `<p>${player.name} · ${state.lastPlay.combo.name}${boostText}</p><div class="mini-cards">${state.lastPlay.cards.map(miniCardHTML).join("")}</div>`;
}

function miniCardHTML(card) {
  return `<div class="mini-card ${card.red ? "red" : ""}">${RANK_TEXT[card.rank]}<span>${card.symbol}</span></div>`;
}

function renderKitty() {
  dom.kittyCards.innerHTML = state.kitty.map(card => `<span class="kitty-card revealed">${RANK_TEXT[card.rank]}</span>`).join("");
}

function renderControls() {
  const player = state.players[0];
  if (!player) return;
  const general = GENERAL_DATA[player.generalId];
  const isPlayerTurn = state.turn === 0 && !state.locked && !state.gameOver;
  dom.playBtn.disabled = !isPlayerTurn;
  dom.hintBtn.disabled = !isPlayerTurn;
  dom.passBtn.disabled = !isPlayerTurn || !state.lastPlay || state.lastPlay.playerId === 0;
  dom.skillName.textContent = player.skillUsed ? `${general.skill} · 已用` : general.skill;
  dom.skillCost.textContent = general.active
    ? `${general.timing}｜谋略 ${player.strategy}/3 · 消耗${general.cost}｜${general.description}`
    : general.description;
  const skillState = player.skillUsed
    ? "used"
    : !general.active
      ? "passive"
      : state.pendingSkill
        ? "active"
        : !isPlayerTurn
          ? "waiting"
          : player.strategy >= general.cost
            ? "ready"
            : "charging";
  dom.skillBtn.dataset.state = skillState;
  dom.skillBtn.dataset.strategy = String(player.strategy);
  dom.skillBtn.dataset.cost = String(general.cost || 0);
  dom.skillBtn.dataset.general = player.generalId;
  dom.skillBtn.dataset.role = player.role;
  dom.skillBtn.dataset.camp = general.camp;
  dom.skillBtn.disabled = !isPlayerTurn || !general.active || player.skillUsed;
  dom.skillBtn.classList.toggle("active", state.pendingSkill);
  dom.skillBtn.classList.toggle("ready", isPlayerTurn && general.active && !player.skillUsed && player.strategy >= general.cost && !state.pendingSkill);
  updateSelectionInfo();
}

function addLog(html, className = "") {
  const entry = document.createElement("div");
  entry.className = `log-entry ${className}`;
  entry.innerHTML = html;
  dom.battleLog.prepend(entry);
  while (dom.battleLog.children.length > 12) dom.battleLog.lastElementChild.remove();
}

function showCallout(text) {
  dom.actionCallout.textContent = text;
  dom.actionCallout.classList.remove("show");
  void dom.actionCallout.offsetWidth;
  dom.actionCallout.classList.add("show");
}

let toastTimer = null;
function showToast(text) {
  dom.toast.textContent = text;
  dom.toast.classList.add("show");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => dom.toast.classList.remove("show"), 1900);
}

function playSound(type) {
  if (!state.sound) return;
  try {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    const context = new AudioContext();
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const config = {
      select: [420, 0.025], play: [250, 0.08], pass: [155, 0.07], error: [95, 0.12],
      skill: [620, 0.16], bomb: [82, 0.28], start: [330, 0.22], win: [660, 0.32], lose: [120, 0.3]
    }[type] || [250, 0.06];
    oscillator.frequency.value = config[0];
    oscillator.type = type === "bomb" ? "sawtooth" : "sine";
    gain.gain.setValueAtTime(0.035, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + config[1]);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start();
    oscillator.stop(context.currentTime + config[1]);
    oscillator.onended = () => context.close();
  } catch (_) {
    // 浏览器不支持音频时静默继续，不影响牌局。
  }
}

function openHelp() {
  state.paused = true;
  const mode = currentMode();
  dom.modalContent.innerHTML = `
    <span class="modal-kicker">军师手册</span>
    <h2>如何出牌</h2>
    <p>规则沿用经典斗地主：霸主获得三张底牌并先手；两名联军共同对抗霸主。霸主先出完即获胜，任一联军先出完则联军共同获胜。</p>
    <ul>
      <li>点击手牌进行选择，再点击“出牌”。绿色文字表示当前可出，红色表示牌型无效或压不过。</li>
      <li>支持单张、对子、三带一、三带二、顺子、连对、飞机、四带二、炸弹与王炸。</li>
      <li>每轮开局拥有2点谋略，出牌或不出都会补充，最多3点。技能可用时右侧按钮会发光并主动提示。</li>
      <li>当前为${mode.name}模式：底分${mode.basePoints}、倍率最高×${mode.maxMultiplier}。炸弹和王炸均使倍率×2，并分别奖励出牌者20与50积分。</li>
      <li>倍率技能不与炸弹叠加；右侧会实时显示胜负积分预估与倍率来源。</li>
      <li>霸主获胜时从两名联军各赢一份；联军获胜时由霸主支付两份。任一玩家积分归零，积分赛结束。</li>
      <li>联军之间是队友。电脑会在队友即将获胜时主动让牌。</li>
    </ul>
    <p><b>当前武将：</b>${GENERAL_DATA[state.players[0].generalId].name} · ${GENERAL_DATA[state.players[0].generalId].description}</p>`;
  openModal("玩法说明");
}

function closeModal() {
  if (dom.modal.classList.contains("hidden")) return;
  dom.modal.classList.add("hidden");
  if (!state.gameOver) state.paused = false;
  const returnFocus = modalReturnFocus;
  modalReturnFocus = null;
  if (returnFocus?.isConnected && !returnFocus.disabled) returnFocus.focus();
}

function showResult(userWon, title, finisher, settlement) {
  const player = state.players[0];
  const mode = currentMode();
  const labels = state.players.map(item => item.id === 0 ? `你 · ${item.name}` : item.name);
  const rows = labels.map((label, index) => {
    const delta = settlement.deltas[index];
    const deltaClass = delta > 0 ? "plus" : delta < 0 ? "minus" : "";
    const deltaText = delta > 0 ? `+${Math.round(delta)}` : `${Math.round(delta)}`;
    return `<div class="settlement-row"><span>${label}</span><b class="${deltaClass}">${deltaText}</b><b>${Math.round(state.scores[index])}分</b></div>`;
  }).join("");
  const champion = settlement.matchOver ? labels[settlement.championId] : "";
  const multiplierTrail = state.multiplierEvents.map(event =>
    `<span><b>×${event.to}</b>${event.source}${event.bonus ? ` +${event.bonus}分` : ""}</span>`
  ).join("");
  dom.modalContent.innerHTML = `
    <div class="result-content ${userWon ? "win" : "lose"}">
      <div class="result-seal">${userWon ? "胜" : "败"}</div>
      <span class="modal-kicker">${roleText(finisher.role)} · ${finisher.name}率先出完</span>
      <h2>${title}</h2>
      <p>${userWon ? "此局谋定而后动，天下可期。" : "胜败乃兵家常事，重整旗鼓再战一局。"}</p>
      <div class="result-stats">
        <div><b>${mode.basePoints}</b><small>${mode.name}模式底分</small></div>
        <div><b>×${state.multiplier}</b><small>最终倍率</small></div>
        <div><b>${settlement.stake}</b><small>单份结算</small></div>
      </div>
      <div class="result-multiplier-trail"><small>倍率轨迹</small>${multiplierTrail}</div>
      <div class="settlement-list">${rows}</div>
      ${settlement.matchOver ? `<p class="match-over-notice">有玩家积分归零，本场积分赛结束。当前积分最高：${champion}</p>` : `<p>下一轮可以重新选择霸主或联军，并重新选择对应武将。</p>`}
      <button id="again-btn" class="modal-action">${settlement.matchOver ? "开始新积分赛" : "下一轮 · 重选阵营与武将"}</button>
    </div>`;
  openModal(`牌局结果：${title}`, "#again-btn");
  dom.modal.querySelector("#again-btn").addEventListener("click", () => {
    dom.modal.classList.add("hidden");
    modalReturnFocus = null;
    prepareRoundSelection(settlement.matchOver);
  });
}

dom.modeOptions.forEach(button => button.addEventListener("click", () => {
  if (state.modeLocked) {
    showToast("比赛模式在本场积分赛中已经锁定");
    return;
  }
  state.matchMode = button.dataset.mode;
  renderSetupState();
}));

dom.roleOptions.addEventListener("click", event => {
  const button = event.target.closest("[data-role]");
  if (!button) return;
  state.selectedRole = button.dataset.role;
  state.selectedGeneral = null;
  const roleButtons = dom.roleOptions.querySelectorAll("[data-role]");
  roleButtons.forEach(item => item.classList.toggle("selected", item === button));
  syncPressedState(roleButtons, item => item === button);
  renderGeneralPool();
  renderSetupState();
  dom.startBtn.disabled = true;
  dom.startBtn.querySelector("span").textContent = `请从${roleText(state.selectedRole)}武将池中选择武将`;
});

dom.generalOptions.addEventListener("click", event => {
  const button = event.target.closest("[data-general]");
  if (!button) return;
  state.selectedGeneral = button.dataset.general;
  const generalButtons = dom.generalOptions.querySelectorAll("[data-general]");
  generalButtons.forEach(item => item.classList.toggle("selected", item === button));
  syncPressedState(generalButtons, item => item === button);
  dom.startBtn.disabled = false;
  dom.startBtn.querySelector("span").textContent = `以${GENERAL_DATA[state.selectedGeneral].name}身份进入第${toChineseNumber(state.round + 1)}轮`;
});

dom.startBtn.addEventListener("click", beginGame);
dom.playBtn.addEventListener("click", playSelectedCards);
dom.passBtn.addEventListener("click", () => passTurn(0));
dom.hintBtn.addEventListener("click", useHint);
dom.skillBtn.addEventListener("click", useSkill);
dom.restartBtn.addEventListener("click", () => prepareRoundSelection(true));
dom.helpBtn.addEventListener("click", openHelp);
dom.modalClose.addEventListener("click", closeModal);
dom.modal.addEventListener("click", event => { if (event.target === dom.modal) closeModal(); });
dom.soundBtn.addEventListener("click", () => {
  state.sound = !state.sound;
  dom.soundBtn.classList.toggle("muted", !state.sound);
  dom.soundBtn.textContent = state.sound ? "♪" : "×";
  showToast(state.sound ? "音效已开启" : "音效已关闭");
});

document.addEventListener("keydown", event => {
  if (!dom.modal.classList.contains("hidden")) {
    if (event.key === "Escape") {
      event.preventDefault();
      closeModal();
    } else if (event.key === "Tab") {
      trapModalFocus(event);
    }
    return;
  }
  if (event.key === "Enter" && state.turn === 0 && !state.locked) playSelectedCards();
});

prepareRoundSelection(true);
