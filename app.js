const STORAGE_KEY = "golden-flow-mvp";
const NODE_W = 172;
const NODE_H = 92;

const board = document.querySelector("#board");
const boardEmpty = document.querySelector("#boardEmpty");
const stage = document.querySelector("#stage");
const nodeLayer = document.querySelector("#nodeLayer");
const edgeLayer = document.querySelector("#edgeLayer");

const profitTotalEl = document.querySelector("#profitTotal");
const lossTotalEl = document.querySelector("#lossTotal");
const netTotalEl = document.querySelector("#netTotal");
const selectionTitle = document.querySelector("#selectionTitle");
const selectionKicker = document.querySelector("#selectionKicker");
const emptyPanel = document.querySelector("#emptyPanel");
const nodeForm = document.querySelector("#nodeForm");
const edgeForm = document.querySelector("#edgeForm");
const connectState = document.querySelector("#connectState");

const nodeLabelInput = document.querySelector("#nodeLabel");
const nodeTypeInput = document.querySelector("#nodeType");
const nodeAmountInput = document.querySelector("#nodeAmount");
const edgeAmountInput = document.querySelector("#edgeAmount");
const quickMenu = document.querySelector("#quickMenu");
const quickMenuKicker = document.querySelector("#quickMenuKicker");
const quickMenuClose = document.querySelector("#quickMenuClose");
const quickLabelInput = document.querySelector("#quickLabel");
const quickTypeInput = document.querySelector("#quickType");
const quickAmountInput = document.querySelector("#quickAmount");
const quickNodeFields = [...document.querySelectorAll(".quick-node-field")];

let state = loadState();
let selected = null;
let pendingSourceId = null;
let viewport = { x: 40, y: 80, scale: 1 };
let dragState = null;
let panState = null;
let contextTarget = null;

function defaultState() {
  return {
    nodes: [],
    edges: []
  };
}

function loadState() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) return JSON.parse(saved);
  } catch (error) {
    console.warn("Unable to load saved board", error);
  }
  return defaultState();
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function money(value, type = "neutral") {
  const absolute = Math.abs(Number(value) || 0);
  const prefix = type === "profit" ? "+" : type === "loss" ? "-" : "";
  return `${prefix}$${absolute.toLocaleString("en-US")}`;
}

function labelForType(type) {
  return {
    profit: "賺錢",
    loss: "流失",
    neutral: "中性"
  }[type];
}

function getNode(id) {
  return state.nodes.find((node) => node.id === id);
}

function getEdge(id) {
  return state.edges.find((edge) => edge.id === id);
}

function setViewport() {
  stage.style.transform = `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.scale})`;
}

function screenToWorld(clientX, clientY) {
  const rect = board.getBoundingClientRect();
  return {
    x: (clientX - rect.left - viewport.x) / viewport.scale,
    y: (clientY - rect.top - viewport.y) / viewport.scale
  };
}

function edgePath(source, target) {
  const scx = source.position.x + NODE_W / 2;
  const scy = source.position.y + NODE_H / 2;
  const tcx = target.position.x + NODE_W / 2;
  const tcy = target.position.y + NODE_H / 2;

  const dx = tcx - scx;
  const dy = tcy - scy;

  let sx, sy, tx, ty, c1x, c1y, c2x, c2y;

  if (Math.abs(dx) >= Math.abs(dy)) {
    // 水平方向為主
    if (dx >= 0) {
      // 目標在右
      sx = source.position.x + NODE_W;  sy = scy;
      tx = target.position.x;            ty = tcy;
    } else {
      // 目標在左
      sx = source.position.x;            sy = scy;
      tx = target.position.x + NODE_W;  ty = tcy;
    }
    const span = Math.max(80, Math.abs(tx - sx) * 0.45);
    const sign = dx >= 0 ? 1 : -1;
    c1x = sx + sign * span; c1y = sy;
    c2x = tx - sign * span; c2y = ty;
  } else {
    // 垂直方向為主
    if (dy >= 0) {
      // 目標在下
      sx = scx; sy = source.position.y + NODE_H;
      tx = tcx; ty = target.position.y;
    } else {
      // 目標在上
      sx = scx; sy = source.position.y;
      tx = tcx; ty = target.position.y + NODE_H;
    }
    const span = Math.max(60, Math.abs(ty - sy) * 0.45);
    const sign = dy >= 0 ? 1 : -1;
    c1x = sx; c1y = sy + sign * span;
    c2x = tx; c2y = ty - sign * span;
  }

  return {
    d: `M ${sx} ${sy} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${tx} ${ty}`,
    sx, sy, tx, ty
  };
}

function flowWidth(amount) {
  const value = Math.abs(Number(amount) || 0);
  return Math.max(4, Math.min(18, 4 + Math.sqrt(value) / 42));
}

function renderEdges() {
  const defs = edgeLayer.querySelector("defs");
  edgeLayer.innerHTML = "";
  edgeLayer.appendChild(defs);

  state.edges.forEach((edge) => {
    const source = getNode(edge.sourceNodeId);
    const target = getNode(edge.targetNodeId);
    if (!source || !target) return;

    const pathData = edgePath(source, target);
    const width = flowWidth(edge.amount);
    const isLossFlow = target.type === "loss";
    const pathId = `edge-path-${edge.id}`;
    const group = document.createElementNS("http://www.w3.org/2000/svg", "g");
    group.classList.add("edge");
    if (selected?.type === "edge" && selected.id === edge.id) group.classList.add("selected");
    group.dataset.edgeId = edge.id;

    const hit = svgPath("edge-hit", pathData.d, 34);
    const base = svgPath("edge-base", pathData.d, width + 12);
    const mist = svgPath("edge-mist", pathData.d, width + 18);
    const flow = svgPath("edge-flow", pathData.d, Math.max(3, width * 0.44));
    const spark = svgPath("edge-spark", pathData.d, Math.max(2, width * 0.24));
    const motionPath = svgPath("edge-motion-path", pathData.d, 0);
    const nozzle = svgCircle("edge-nozzle", pathData.sx, pathData.sy, Math.max(8, width * 0.72));
    const bloom = svgCircle("edge-bloom", pathData.sx + 10, pathData.sy, Math.max(14, width * 1.1));

    motionPath.id = pathId;

    flow.style.stroke = isLossFlow ? "#c5813b" : "#d9a324";
    flow.style.strokeDasharray = `${Math.max(4, width * 0.9)} ${Math.max(22, width * 3.2)}`;
    spark.style.strokeDasharray = `1 ${Math.max(12, width * 2.2)}`;
    spark.style.animationDelay = `${Number(edge.amount || 0) % 700}ms`;

    group.append(hit, mist, base, flow, spark, motionPath, bloom, nozzle);
    createJetParticles(group, pathId, width, isLossFlow, edge.id);
    group.addEventListener("pointerdown", (event) => {
      event.stopPropagation();
      closeQuickMenu();
      selectItem("edge", edge.id);
    });
    group.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      event.stopPropagation();
      openQuickMenu("edge", edge.id, event.clientX, event.clientY);
    });
    edgeLayer.appendChild(group);
  });
}

function svgPath(className, d, width) {
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("class", className);
  path.setAttribute("d", d);
  path.setAttribute("stroke-width", width);
  return path;
}

function svgCircle(className, cx, cy, r) {
  const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
  circle.setAttribute("class", className);
  circle.setAttribute("cx", cx);
  circle.setAttribute("cy", cy);
  circle.setAttribute("r", r);
  return circle;
}

function createJetParticles(group, pathId, width, isLossFlow, seed) {
  const count = Math.max(10, Math.min(24, Math.round(width * 1.8)));
  for (let index = 0; index < count; index += 1) {
    const particle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
    const radius = 1.25 + ((index + seed.length) % 4) * 0.48;
    const duration = 0.95 + (index % 5) * 0.12;
    const begin = -((index / count) * duration);

    particle.setAttribute("class", "jet-particle");
    particle.setAttribute("r", radius.toFixed(2));
    particle.setAttribute("fill", isLossFlow ? "#c97937" : index % 3 === 0 ? "#fff2a8" : "#e0a326");
    particle.style.opacity = `${0.42 + (index % 4) * 0.13}`;

    const motion = document.createElementNS("http://www.w3.org/2000/svg", "animateMotion");
    motion.setAttribute("dur", `${duration}s`);
    motion.setAttribute("begin", `${begin}s`);
    motion.setAttribute("repeatCount", "indefinite");
    motion.setAttribute("rotate", "auto");
    motion.setAttribute("keyPoints", "0;1");
    motion.setAttribute("keyTimes", "0;1");
    motion.setAttribute("calcMode", "linear");

    const mpath = document.createElementNS("http://www.w3.org/2000/svg", "mpath");
    mpath.setAttribute("href", `#${pathId}`);
    motion.appendChild(mpath);
    particle.appendChild(motion);
    group.appendChild(particle);
  }
}

function renderNodes() {
  nodeLayer.innerHTML = "";
  state.nodes.forEach((node) => {
    const element = document.createElement("article");
    element.className = `node ${node.type}`;
    if (selected?.type === "node" && selected.id === node.id) element.classList.add("selected");
    if (pendingSourceId === node.id) element.classList.add("pending-source");
    element.style.left = `${node.position.x}px`;
    element.style.top = `${node.position.y}px`;
    element.dataset.nodeId = node.id;

    const signType = node.type === "profit" || node.type === "loss" ? node.type : "neutral";
    element.innerHTML = `
      <span class="node-title"></span>
      <span class="node-type"></span>
      <strong class="amount"></strong>
      <button class="connect-handle" type="button" aria-label="建立連線"></button>
    `;
    element.querySelector(".node-title").textContent = node.label;
    element.querySelector(".node-type").textContent = labelForType(node.type);
    element.querySelector(".amount").textContent = money(node.amount, signType);

    element.addEventListener("pointerdown", (event) => startNodePointer(event, node.id));
    element.addEventListener("dblclick", (event) => {
      event.stopPropagation();
      dragState = null;
      startInlineTitleEdit(node.id);
    });
    element.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      event.stopPropagation();
      openQuickMenu("node", node.id, event.clientX, event.clientY);
    });
    element.querySelector(".connect-handle").addEventListener("pointerdown", (event) => {
      event.stopPropagation();
      closeQuickMenu();
      pendingSourceId = pendingSourceId === node.id ? null : node.id;
      selectItem("node", node.id);
      render();
    });

    nodeLayer.appendChild(element);
  });
}

function startNodePointer(event, nodeId) {
  event.stopPropagation();
  closeQuickMenu();
  const node = getNode(nodeId);
  if (!node) return;

  if (event.button !== 0) return;

  if (event.detail >= 2) {
    return;
  }

  if (pendingSourceId && pendingSourceId !== nodeId) {
    createEdge(pendingSourceId, nodeId);
    pendingSourceId = null;
    selectItem("node", nodeId);
    render();
    return;
  }

  selectItem("node", nodeId);
  const start = screenToWorld(event.clientX, event.clientY);
  dragState = {
    nodeId,
    offsetX: start.x - node.position.x,
    offsetY: start.y - node.position.y
  };
  event.currentTarget.setPointerCapture(event.pointerId);
}

function startInlineTitleEdit(nodeId, titleElement = null) {
  const node = getNode(nodeId);
  if (!node) return;

  const existingInput = document.querySelector(".inline-title-input");
  if (existingInput) existingInput.blur();

  const currentTitle = nodeLayer.querySelector(`[data-node-id="${nodeId}"] .node-title`);
  const targetTitle = currentTitle || titleElement;
  if (!targetTitle?.isConnected) return;

  const input = document.createElement("input");
  input.className = "inline-title-input";
  input.value = node.label;
  targetTitle.replaceWith(input);
  input.focus();
  input.select();

  const finish = (shouldSave) => {
    if (!input.isConnected) return;
    if (shouldSave) {
      node.label = input.value.trim() || "未命名";
      selected = { type: "node", id: nodeId };
      saveState();
    }
    render();
  };

  input.addEventListener("pointerdown", (event) => event.stopPropagation());
  input.addEventListener("dblclick", (event) => event.stopPropagation());
  input.addEventListener("blur", () => finish(true));
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") finish(true);
    if (event.key === "Escape") finish(false);
  });
}

function createEdge(sourceNodeId, targetNodeId) {
  const source = getNode(sourceNodeId);
  const target = getNode(targetNodeId);
  if (!source || !target || sourceNodeId === targetNodeId) return;

  const exists = state.edges.some(
    (edge) => edge.sourceNodeId === sourceNodeId && edge.targetNodeId === targetNodeId
  );
  if (exists) return;

  state.edges.push({
    id: crypto.randomUUID(),
    sourceNodeId,
    targetNodeId,
    amount: source.amount || target.amount || 10000
  });
  saveState();
}

function renderSummary() {
  const profit = state.nodes
    .filter((node) => node.type === "profit")
    .reduce((sum, node) => sum + Math.abs(Number(node.amount) || 0), 0);
  const loss = state.nodes
    .filter((node) => node.type === "loss")
    .reduce((sum, node) => sum + Math.abs(Number(node.amount) || 0), 0);
  const net = profit - loss;

  profitTotalEl.textContent = money(profit);
  lossTotalEl.textContent = money(loss);
  netTotalEl.textContent = `${net < 0 ? "-" : ""}$${Math.abs(net).toLocaleString("en-US")}`;
  netTotalEl.style.color = net >= 0 ? "#97660d" : "#a44628";
}

function renderInspector() {
  emptyPanel.classList.toggle("hidden", Boolean(selected));
  nodeForm.classList.add("hidden");
  edgeForm.classList.add("hidden");

  if (!selected) {
    selectionKicker.textContent = "目前選取";
    selectionTitle.textContent = "沒有選取";
    connectState.textContent = pendingSourceId ? "再點一個目標節點。" : "點節點右側金點，再點目標節點。";
    return;
  }

  if (selected.type === "node") {
    const node = getNode(selected.id);
    if (!node) return;
    selectionKicker.textContent = "節點";
    selectionTitle.textContent = node.label;
    nodeForm.classList.remove("hidden");
    nodeLabelInput.value = node.label;
    nodeTypeInput.value = node.type;
    nodeAmountInput.value = node.amount;
  }

  if (selected.type === "edge") {
    const edge = getEdge(selected.id);
    if (!edge) return;
    selectionKicker.textContent = "連線";
    selectionTitle.textContent = "金色流沙";
    edgeForm.classList.remove("hidden");
    edgeAmountInput.value = edge.amount;
  }

  connectState.textContent = pendingSourceId ? "再點一個目標節點。" : "點節點右側金點，再點目標節點。";
}

function openQuickMenu(type, id, clientX, clientY) {
  contextTarget = { type, id };
  selected = { type, id };
  pendingSourceId = null;
  populateQuickMenu();

  quickMenu.classList.remove("hidden");
  const width = quickMenu.offsetWidth;
  const height = quickMenu.offsetHeight;
  const left = Math.min(clientX + 10, window.innerWidth - width - 12);
  const top = Math.min(clientY + 10, window.innerHeight - height - 12);
  quickMenu.style.left = `${Math.max(12, left)}px`;
  quickMenu.style.top = `${Math.max(12, top)}px`;
  render();
}

function closeQuickMenu() {
  contextTarget = null;
  quickMenu.classList.add("hidden");
}

function populateQuickMenu() {
  if (!contextTarget) return;

  if (contextTarget.type === "node") {
    const node = getNode(contextTarget.id);
    if (!node) return;
    quickMenuKicker.textContent = "節點參數";
    quickNodeFields.forEach((field) => field.classList.remove("hidden"));
    quickLabelInput.value = node.label;
    quickTypeInput.value = node.type;
    quickAmountInput.value = node.amount;
  }

  if (contextTarget.type === "edge") {
    const edge = getEdge(contextTarget.id);
    if (!edge) return;
    quickMenuKicker.textContent = "流沙連線參數";
    quickNodeFields.forEach((field) => field.classList.add("hidden"));
    quickAmountInput.value = edge.amount;
  }
}

function updateContextTarget(patch) {
  if (!contextTarget) return;

  if (contextTarget.type === "node") {
    const node = getNode(contextTarget.id);
    if (!node) return;
    Object.assign(node, patch);
  }

  if (contextTarget.type === "edge") {
    const edge = getEdge(contextTarget.id);
    if (!edge) return;
    Object.assign(edge, patch);
  }

  selected = { ...contextTarget };
  saveState();
  render();
  populateQuickMenu();
}

function render() {
  setViewport();
  boardEmpty.classList.toggle("hidden", state.nodes.length > 0);
  renderEdges();
  renderNodes();
  renderSummary();
  renderInspector();
}

function selectItem(type, id) {
  selected = { type, id };
  renderInspector();
}

function addNode(type) {
  closeQuickMenu();
  const center = screenToWorld(window.innerWidth / 2, window.innerHeight / 2);
  const position = findOpenNodePosition({
    x: Math.round(center.x - NODE_W / 2),
    y: Math.round(center.y - NODE_H / 2)
  });
  const labels = {
    profit: "新賺錢環節",
    loss: "新流失環節",
    neutral: "新中性環節"
  };
  const amounts = {
    profit: 30000,
    loss: 10000,
    neutral: 0
  };
  const node = {
    id: crypto.randomUUID(),
    label: labels[type],
    type,
    amount: amounts[type],
    position
  };
  state.nodes.push(node);
  selected = { type: "node", id: node.id };
  saveState();
  render();
}

function findOpenNodePosition(basePosition) {
  let position = { ...basePosition };
  let attempt = 0;

  while (state.nodes.some((node) => nodesOverlap(position, node.position)) && attempt < 24) {
    attempt += 1;
    position = {
      x: basePosition.x + (attempt % 4) * 46,
      y: basePosition.y + Math.floor(attempt / 4) * 124
    };
  }

  return position;
}

function nodesOverlap(a, b) {
  return Math.abs(a.x - b.x) < NODE_W + 18 && Math.abs(a.y - b.y) < NODE_H + 18;
}

function deleteSelected() {
  if (!selected) return;
  if (selected.type === "node") {
    state.nodes = state.nodes.filter((node) => node.id !== selected.id);
    state.edges = state.edges.filter(
      (edge) => edge.sourceNodeId !== selected.id && edge.targetNodeId !== selected.id
    );
  }
  if (selected.type === "edge") {
    state.edges = state.edges.filter((edge) => edge.id !== selected.id);
  }
  selected = null;
  pendingSourceId = null;
  closeQuickMenu();
  saveState();
  render();
}

function updateSelectedNode(patch) {
  if (!selected || selected.type !== "node") return;
  const node = getNode(selected.id);
  if (!node) return;
  Object.assign(node, patch);
  saveState();
  render();
}

function updateSelectedEdge(patch) {
  if (!selected || selected.type !== "edge") return;
  const edge = getEdge(selected.id);
  if (!edge) return;
  Object.assign(edge, patch);
  saveState();
  render();
}

document.querySelector("#addProfit").addEventListener("click", () => addNode("profit"));
document.querySelector("#addLoss").addEventListener("click", () => addNode("loss"));
document.querySelector("#addNeutral").addEventListener("click", () => addNode("neutral"));
document.querySelector("#deleteSelected").addEventListener("click", deleteSelected);
document.querySelector("#resetBoard").addEventListener("click", () => {
  state = defaultState();
  selected = null;
  pendingSourceId = null;
  closeQuickMenu();
  saveState();
  render();
});

nodeLabelInput.addEventListener("input", () => updateSelectedNode({ label: nodeLabelInput.value || "未命名" }));
nodeTypeInput.addEventListener("change", () => updateSelectedNode({ type: nodeTypeInput.value }));
nodeAmountInput.addEventListener("input", () => {
  updateSelectedNode({ amount: Number(nodeAmountInput.value) || 0 });
});
edgeAmountInput.addEventListener("input", () => {
  updateSelectedEdge({ amount: Number(edgeAmountInput.value) || 0 });
});
quickMenuClose.addEventListener("click", closeQuickMenu);
quickMenu.addEventListener("pointerdown", (event) => event.stopPropagation());
quickMenu.addEventListener("contextmenu", (event) => event.preventDefault());
quickLabelInput.addEventListener("input", () => {
  updateContextTarget({ label: quickLabelInput.value || "未命名" });
});
quickTypeInput.addEventListener("change", () => {
  updateContextTarget({ type: quickTypeInput.value });
});
quickAmountInput.addEventListener("input", () => {
  updateContextTarget({ amount: Number(quickAmountInput.value) || 0 });
});

board.addEventListener("pointerdown", (event) => {
  if (event.target.closest?.(".node") || event.target.closest?.(".edge")) return;
  closeQuickMenu();
  selected = null;
  pendingSourceId = null;
  panState = {
    startX: event.clientX,
    startY: event.clientY,
    viewportX: viewport.x,
    viewportY: viewport.y
  };
  board.classList.add("dragging");
  board.setPointerCapture(event.pointerId);
  render();
});

window.addEventListener("pointermove", (event) => {
  if (dragState) {
    const point = screenToWorld(event.clientX, event.clientY);
    const node = getNode(dragState.nodeId);
    if (!node) return;
    node.position.x = Math.round(point.x - dragState.offsetX);
    node.position.y = Math.round(point.y - dragState.offsetY);
    renderEdges();
    renderNodes();
    saveState();
  }

  if (panState) {
    viewport.x = panState.viewportX + event.clientX - panState.startX;
    viewport.y = panState.viewportY + event.clientY - panState.startY;
    setViewport();
  }
});

window.addEventListener("pointerup", () => {
  dragState = null;
  panState = null;
  board.classList.remove("dragging");
});

board.addEventListener(
  "wheel",
  (event) => {
    event.preventDefault();
    const rect = board.getBoundingClientRect();
    const mouseX = event.clientX - rect.left;
    const mouseY = event.clientY - rect.top;
    const before = screenToWorld(event.clientX, event.clientY);
    const direction = event.deltaY > 0 ? -1 : 1;
    const nextScale = Math.min(1.8, Math.max(0.48, viewport.scale + direction * 0.08));

    viewport.scale = nextScale;
    viewport.x = mouseX - before.x * nextScale;
    viewport.y = mouseY - before.y * nextScale;
    setViewport();
  },
  { passive: false }
);

window.addEventListener("keydown", (event) => {
  if (event.key === "Delete" || event.key === "Backspace") {
    const activeTag = document.activeElement?.tagName;
    if (activeTag !== "INPUT" && activeTag !== "SELECT") deleteSelected();
  }
  if (event.key === "Escape") {
    pendingSourceId = null;
    selected = null;
    closeQuickMenu();
    render();
  }
});

window.addEventListener("resize", closeQuickMenu);

render();
