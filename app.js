const STORAGE_KEY = "task-trail-records-v1";
const ATTRIBUTE_OPTIONS = [
  { value: "mon", label: "週一" },
  { value: "tue", label: "週二" },
  { value: "wed", label: "週三" },
  { value: "thu", label: "週四" },
  { value: "fri", label: "週五" },
  { value: "daily", label: "每日" },
  { value: "adhoc", label: "臨時" },
];
const ATTRIBUTE_LABEL_MAP = Object.fromEntries(
  ATTRIBUTE_OPTIONS.map((option) => [option.value, option.label]),
);
const ATTRIBUTE_ORDER_MAP = Object.fromEntries(
  ATTRIBUTE_OPTIONS.map((option, index) => [option.value, index]),
);

const form = document.querySelector("#taskForm");
const titleInput = document.querySelector("#taskTitle");
const noteInput = document.querySelector("#taskNote");
const submitButton = document.querySelector("#submitButton");
const formTitle = document.querySelector("#formTitle");
const cancelEditButton = document.querySelector("#cancelEditButton");
const taskList = document.querySelector("#taskList");
const timeline = document.querySelector("#timeline");
const searchInput = document.querySelector("#searchInput");
const statusFilters = document.querySelector("#statusFilters");
const typeFilters = document.querySelector("#typeFilters");
const taskCardTemplate = document.querySelector("#taskCardTemplate");
const timelineItemTemplate = document.querySelector("#timelineItemTemplate");

const totalCount = document.querySelector("#totalCount");
const activeCount = document.querySelector("#activeCount");
const completedCount = document.querySelector("#completedCount");
const todayCount = document.querySelector("#todayCount");

const state = {
  tasks: normalizeTasks(loadTasks()),
  editingId: null,
  filters: {
    status: "all",
    type: "all",
    search: "",
  },
};

bootstrap();

function bootstrap() {
  bindEvents();
  render();
}

function bindEvents() {
  form.addEventListener("submit", handleSubmit);
  cancelEditButton.addEventListener("click", resetForm);
  taskList.addEventListener("click", handleTaskListClick);
  taskList.addEventListener("change", handleTaskListChange);
  searchInput.addEventListener("input", (event) => {
    state.filters.search = event.target.value.trim().toLowerCase();
    renderTaskList();
  });

  statusFilters.addEventListener("click", handleFilterClick);
  typeFilters.addEventListener("click", handleFilterClick);
}

function handleSubmit(event) {
  event.preventDefault();

  const title = titleInput.value.trim();
  const note = noteInput.value.trim();
  const attributes = getSelectedAttributes();

  if (!title) {
    titleInput.focus();
    return;
  }

  if (state.editingId) {
    updateTask(state.editingId, { title, note, attributes });
  } else {
    createTask({ title, note, attributes });
  }

  resetForm();
  render();
}

function handleTaskListClick(event) {
  const button = event.target.closest("button");
  if (!button) {
    return;
  }

  const card = event.target.closest("[data-task-id]");
  if (!card) {
    return;
  }

  const { taskId } = card.dataset;
  const task = state.tasks.find((item) => item.id === taskId);
  if (!task) {
    return;
  }

  if (button.classList.contains("edit-button")) {
    fillFormForEdit(task);
  }

  if (button.classList.contains("delete-button")) {
    toggleDeletedState(task);
    render();
  }
}

function handleTaskListChange(event) {
  const checkbox = event.target.closest(".complete-checkbox");
  if (!checkbox) {
    return;
  }

  const card = event.target.closest("[data-task-id]");
  if (!card) {
    return;
  }

  toggleCompletedState(card.dataset.taskId, checkbox.checked);
  render();
}

function handleFilterClick(event) {
  const button = event.target.closest("[data-filter-group]");
  if (!button) {
    return;
  }

  const { filterGroup, value } = button.dataset;
  state.filters[filterGroup] = value;

  const parent = button.parentElement;
  parent.querySelectorAll(".chip").forEach((chip) => {
    chip.classList.toggle("active", chip === button);
  });

  renderTaskList();
}

function createTask({ title, note, attributes }) {
  const createdAt = new Date().toISOString();
  const task = {
    id: createId(),
    title,
    note,
    attributes: normalizeAttributes(attributes),
    status: "active",
    createdAt,
    updatedAt: createdAt,
    completedAt: null,
    deletedAt: null,
    history: [
      {
        type: "created",
        at: createdAt,
        detail: "建立任務",
      },
    ],
  };

  state.tasks.unshift(task);
  persistTasks();
}

function updateTask(taskId, changes) {
  const task = state.tasks.find((item) => item.id === taskId);
  if (!task) {
    return;
  }

  const normalizedAttributes = normalizeAttributes(changes.attributes);
  const hasChanges =
    task.title !== changes.title ||
    task.note !== changes.note ||
    !isSameAttributes(task.attributes, normalizedAttributes);

  if (!hasChanges) {
    return;
  }

  task.title = changes.title;
  task.note = changes.note;
  task.attributes = normalizedAttributes;
  task.updatedAt = new Date().toISOString();
  task.history.unshift({
    type: "updated",
    at: task.updatedAt,
    detail: "更新任務內容",
  });

  persistTasks();
}

function toggleCompletedState(taskId, shouldComplete) {
  const task = state.tasks.find((item) => item.id === taskId);
  if (!task || task.status === "deleted") {
    return;
  }

  const now = new Date().toISOString();
  task.updatedAt = now;

  if (shouldComplete) {
    task.status = "completed";
    task.completedAt = now;
    task.history.unshift({
      type: "completed",
      at: now,
      detail: "標記為已完成",
    });
  } else {
    task.status = "active";
    task.completedAt = null;
    task.history.unshift({
      type: "reopened",
      at: now,
      detail: "重新開啟任務",
    });
  }

  persistTasks();
}

function toggleDeletedState(task) {
  const now = new Date().toISOString();
  task.updatedAt = now;

  if (task.status === "deleted") {
    task.status = task.completedAt ? "completed" : "active";
    task.deletedAt = null;
    task.history.unshift({
      type: "restored",
      at: now,
      detail: "從刪除區還原任務",
    });
  } else {
    task.status = "deleted";
    task.deletedAt = now;
    task.history.unshift({
      type: "deleted",
      at: now,
      detail: "移至刪除區",
    });

    if (state.editingId === task.id) {
      resetForm();
    }
  }

  persistTasks();
}

function fillFormForEdit(task) {
  state.editingId = task.id;
  formTitle.textContent = "編輯任務";
  submitButton.textContent = "儲存修改";
  cancelEditButton.classList.remove("hidden");

  titleInput.value = task.title;
  noteInput.value = task.note;

  form.querySelectorAll('input[name="taskAttributes"]').forEach((input) => {
    input.checked = task.attributes.includes(input.value);
  });

  titleInput.focus();
}

function resetForm() {
  state.editingId = null;
  form.reset();
  formTitle.textContent = "新增任務";
  submitButton.textContent = "新增任務";
  cancelEditButton.classList.add("hidden");

  const defaultAttribute = form.querySelector('input[name="taskAttributes"][value="daily"]');
  if (defaultAttribute) {
    defaultAttribute.checked = true;
  }
}

function render() {
  renderSummary();
  renderTaskList();
  renderTimeline();
}

function renderSummary() {
  const visibleTasks = state.tasks.filter((task) => task.status !== "deleted");
  totalCount.textContent = String(visibleTasks.length);
  activeCount.textContent = String(visibleTasks.filter((task) => task.status === "active").length);
  completedCount.textContent = String(
    visibleTasks.filter((task) => task.status === "completed").length,
  );
  todayCount.textContent = String(
    visibleTasks.filter((task) => isToday(task.createdAt)).length,
  );
}

function renderTaskList() {
  taskList.innerHTML = "";

  const filteredTasks = getFilteredTasks();

  if (!filteredTasks.length) {
    taskList.append(createEmptyState("目前沒有符合條件的任務，先新增一筆開始記錄吧。"));
    return;
  }

  const fragment = document.createDocumentFragment();

  filteredTasks.forEach((task) => {
    const card = taskCardTemplate.content.firstElementChild.cloneNode(true);
    card.dataset.taskId = task.id;
    card.classList.toggle("is-completed", task.status === "completed");
    card.classList.toggle("is-deleted", task.status === "deleted");

    const checkbox = card.querySelector(".complete-checkbox");
    const title = card.querySelector(".task-title");
    const note = card.querySelector(".task-note");
    const attrList = card.querySelector(".task-attr-list");
    const statusBadge = card.querySelector(".task-status-badge");
    const stamps = card.querySelector(".task-stamps");
    const deleteButton = card.querySelector(".delete-button");
    const editButton = card.querySelector(".edit-button");

    checkbox.checked = task.status === "completed";
    checkbox.disabled = task.status === "deleted";

    title.textContent = task.title;
    note.textContent = task.note || "尚未填寫備註內容";
    note.classList.toggle("is-empty", !task.note);

    if (task.attributes.length) {
      task.attributes.forEach((attribute) => {
        const badge = document.createElement("span");
        badge.className = "task-attr-badge";
        badge.textContent = getAttributeLabel(attribute);
        attrList.appendChild(badge);
      });
    } else {
      const badge = document.createElement("span");
      badge.className = "task-attr-badge";
      badge.textContent = "未分類";
      attrList.appendChild(badge);
    }

    statusBadge.textContent = getStatusLabel(task.status);
    statusBadge.dataset.status = task.status;

    if (task.status === "deleted") {
      deleteButton.textContent = "還原";
      editButton.disabled = true;
      editButton.textContent = "不可編輯";
    } else {
      deleteButton.textContent = "刪除";
      editButton.disabled = false;
      editButton.textContent = "編輯";
    }

    buildStampRows(task).forEach((item) => {
      const wrapper = document.createElement("div");
      const dt = document.createElement("dt");
      const dd = document.createElement("dd");

      dt.textContent = item.label;
      dd.textContent = item.value;
      wrapper.append(dt, dd);
      stamps.appendChild(wrapper);
    });

    fragment.appendChild(card);
  });

  taskList.appendChild(fragment);
}

function renderTimeline() {
  timeline.innerHTML = "";

  const entries = state.tasks
    .flatMap((task) =>
      task.history
        .filter((event) => event.type === "completed")
        .map((event) => ({
          taskId: task.id,
          taskTitle: task.title,
          attributes: task.attributes,
          eventType: event.type,
          at: event.at,
          detail: event.detail,
        })),
    )
    .sort((left, right) => new Date(right.at) - new Date(left.at))
    .slice(0, 24);

  if (!entries.length) {
    timeline.append(createEmptyState("尚未有已完成紀錄，完成任務後會顯示在這裡。"));
    return;
  }

  const fragment = document.createDocumentFragment();

  entries.forEach((entry) => {
    const item = timelineItemTemplate.content.firstElementChild.cloneNode(true);
    const badge = item.querySelector(".timeline-badge");
    const time = item.querySelector(".timeline-time");
    const title = item.querySelector(".timeline-title");
    const detail = item.querySelector(".timeline-detail");

    badge.dataset.event = entry.eventType;
    badge.textContent = getEventLabel(entry.eventType);
    time.textContent = formatDateTime(entry.at);
    title.textContent = `${entry.taskTitle} ・ ${formatAttributeText(entry.attributes)}`;
    detail.textContent = entry.detail;

    fragment.appendChild(item);
  });

  timeline.appendChild(fragment);
}

function getFilteredTasks() {
  return [...state.tasks]
    .filter((task) => {
      if (state.filters.status !== "all" && task.status !== state.filters.status) {
        return false;
      }

      if (state.filters.type !== "all" && !task.attributes.includes(state.filters.type)) {
        return false;
      }

      if (state.filters.search) {
        const haystack = `${task.title} ${task.note}`.toLowerCase();
        return haystack.includes(state.filters.search);
      }

      return true;
    })
    .sort((left, right) => new Date(getLatestTime(right)) - new Date(getLatestTime(left)));
}

function buildStampRows(task) {
  const rows = [
    { label: "新增時間", value: formatDateTime(task.createdAt) },
    { label: "最後更新", value: formatDateTime(task.updatedAt) },
  ];

  if (task.completedAt) {
    rows.push({ label: "完成時間", value: formatDateTime(task.completedAt) });
  }

  if (task.deletedAt) {
    rows.push({ label: "刪除時間", value: formatDateTime(task.deletedAt) });
  }

  return rows;
}

function getLatestTime(task) {
  return task.history[0]?.at || task.updatedAt || task.createdAt;
}

function getStatusLabel(status) {
  const labels = {
    active: "進行中",
    completed: "已完成",
    deleted: "已刪除",
  };

  return labels[status] || status;
}

function getEventLabel(eventType) {
  const labels = {
    created: "新增",
    updated: "修改",
    completed: "完成",
    reopened: "重開",
    deleted: "刪除",
    restored: "還原",
  };

  return labels[eventType] || eventType;
}

function getAttributeLabel(value) {
  return ATTRIBUTE_LABEL_MAP[value] || value;
}

function formatAttributeText(attributes) {
  if (!attributes || attributes.length === 0) {
    return "未分類";
  }

  return attributes.map((item) => getAttributeLabel(item)).join(" / ");
}

function getSelectedAttributes() {
  const values = Array.from(form.querySelectorAll('input[name="taskAttributes"]:checked')).map(
    (input) => input.value,
  );
  return normalizeAttributes(values);
}

function normalizeTasks(rawTasks) {
  if (!Array.isArray(rawTasks)) {
    return [];
  }

  return rawTasks
    .map((task) => normalizeTask(task))
    .filter((task) => Boolean(task))
    .sort((left, right) => new Date(getLatestTime(right)) - new Date(getLatestTime(left)));
}

function normalizeTask(task) {
  if (!task || typeof task !== "object") {
    return null;
  }

  const createdAt = isValidDate(task.createdAt) ? task.createdAt : new Date().toISOString();
  const updatedAt = isValidDate(task.updatedAt) ? task.updatedAt : createdAt;
  const attributes = normalizeAttributes(task.attributes || legacyTypeToAttributes(task.type));
  const status = ["active", "completed", "deleted"].includes(task.status) ? task.status : "active";
  const completedAt = isValidDate(task.completedAt) ? task.completedAt : null;
  const deletedAt = isValidDate(task.deletedAt) ? task.deletedAt : null;

  return {
    id: String(task.id || createId()),
    title: typeof task.title === "string" && task.title.trim() ? task.title : "未命名任務",
    note: typeof task.note === "string" ? task.note : "",
    attributes,
    status,
    createdAt,
    updatedAt,
    completedAt,
    deletedAt,
    history: normalizeHistory(task.history, createdAt),
  };
}

function normalizeHistory(history, createdAt) {
  if (!Array.isArray(history) || history.length === 0) {
    return [{ type: "created", at: createdAt, detail: "建立任務" }];
  }

  const normalized = history
    .filter((event) => event && typeof event === "object")
    .map((event) => ({
      type: typeof event.type === "string" ? event.type : "updated",
      at: isValidDate(event.at) ? event.at : createdAt,
      detail: typeof event.detail === "string" && event.detail ? event.detail : "更新任務內容",
    }));

  if (normalized.length === 0) {
    return [{ type: "created", at: createdAt, detail: "建立任務" }];
  }

  return normalized;
}

function legacyTypeToAttributes(type) {
  const normalized = normalizeAttributeValue(type);
  return normalized ? [normalized] : [];
}

function normalizeAttributes(values) {
  if (!Array.isArray(values)) {
    return [];
  }

  const unique = new Set();

  values.forEach((value) => {
    const normalized = normalizeAttributeValue(value);
    if (normalized) {
      unique.add(normalized);
    }
  });

  return Array.from(unique).sort((left, right) => ATTRIBUTE_ORDER_MAP[left] - ATTRIBUTE_ORDER_MAP[right]);
}

function normalizeAttributeValue(value) {
  const mapping = {
    mon: "mon",
    tue: "tue",
    wed: "wed",
    thu: "thu",
    fri: "fri",
    daily: "daily",
    adhoc: "adhoc",
    週一: "mon",
    週二: "tue",
    週三: "wed",
    週四: "thu",
    週五: "fri",
    每日: "daily",
    每日工作: "daily",
    臨時: "adhoc",
    臨時安排: "adhoc",
  };

  return mapping[String(value || "").trim()] || null;
}

function isSameAttributes(left, right) {
  if (left.length !== right.length) {
    return false;
  }

  return left.every((value, index) => value === right[index]);
}

function createEmptyState(message) {
  const box = document.createElement("div");
  box.className = "empty-state";
  box.textContent = message;
  return box;
}

function loadTasks() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return [];
    }

    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    console.error("讀取任務資料失敗", error);
    return [];
  }
}

function persistTasks() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state.tasks));
}

function createId() {
  return `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
}

function isValidDate(value) {
  return Boolean(value) && !Number.isNaN(new Date(value).valueOf());
}

function isToday(value) {
  const today = new Date();
  const target = new Date(value);

  return (
    today.getFullYear() === target.getFullYear() &&
    today.getMonth() === target.getMonth() &&
    today.getDate() === target.getDate()
  );
}

function formatDateTime(value) {
  return new Intl.DateTimeFormat("zh-TW", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}
