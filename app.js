const STORAGE_KEY = "odapnote.v1";
const COLORS = ["#8978e8", "#e7a477", "#65b399", "#e58ba6", "#6f9edb", "#d0a04f", "#9d83cb"];
const DEFAULT_SUBJECTS = ["한국사", "컴퓨터활용능력", "토익"];
const SUBJECT_ICONS = ["◈", "⌘", "✦", "◉", "◇", "⊞", "✳"];
const DAY_LABELS = ["일", "월", "화", "수", "목", "금", "토"];

function readStore() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    return {
      subjects: Array.isArray(saved.subjects) && saved.subjects.length ? saved.subjects : [...DEFAULT_SUBJECTS],
      notes: Array.isArray(saved.notes) ? saved.notes : [],
      activity: saved.activity && typeof saved.activity === "object" ? saved.activity : {},
    };
  } catch (error) {
    console.error("오답노트 데이터를 불러오지 못했습니다.", error);
    return { subjects: [...DEFAULT_SUBJECTS], notes: [], activity: {} };
  }
}

let store = readStore();
let activePage = "dashboard";
let activeFilter = "all";
let reviewQueue = [];
let reviewIndex = 0;
let isAnswerRevealed = false;
let toastTimer;

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const dateKey = (date = new Date()) => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};
const escapeHTML = (value) => String(value ?? "").replace(/[&<>"']/g, (char) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[char]));
const formatDate = (value) => {
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value || "";
  return `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, "0")}.${String(date.getDate()).padStart(2, "0")}`;
};
const isDue = (note) => !note.mastered && (!note.nextReview || note.nextReview <= dateKey());
const subjectColor = (subject) => COLORS[Math.max(0, store.subjects.indexOf(subject)) % COLORS.length];

function saveStore() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    return true;
  } catch (error) {
    console.error("오답노트 데이터를 저장하지 못했습니다.", error);
    showToast("저장에 실패했어요. 브라우저 저장 공간을 확인해주세요.");
    return false;
  }
}

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2600);
}

function renderSubjects() {
  $("#subjectList").innerHTML = store.subjects.map((subject, index) => {
    const count = store.notes.filter((note) => note.subject === subject).length;
    return `<button class="subject-item" data-subject="${escapeHTML(subject)}"><span class="subject-dot" style="background:${subjectColor(subject)}"></span>${escapeHTML(subject)}<span class="subject-number">${count}</span></button>`;
  }).join("");
  $("#subjectInput").innerHTML = store.subjects.map((subject) => `<option value="${escapeHTML(subject)}">${escapeHTML(subject)}</option>`).join("");
}

function renderChart() {
  const today = new Date();
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(today);
    date.setDate(today.getDate() - (6 - index));
    const key = dateKey(date);
    return { key, label: DAY_LABELS[date.getDay()], count: Number(store.activity[key]) || 0, today: index === 6 };
  });
  const max = Math.max(1, ...days.map((day) => day.count));
  $("#activityChart").innerHTML = days.map((day) => {
    const height = day.count ? Math.max(12, Math.round((day.count / max) * 70)) : 5;
    return `<div class="chart-column"><div class="chart-bar${day.today ? " today" : ""}" style="height:${height}px" data-value="${day.count}회"></div></div>`;
  }).join("");
  $("#chartDays").innerHTML = days.map((day) => `<span class="${day.today ? "today" : ""}">${day.label}</span>`).join("");
  $("#activityTotal").textContent = days.reduce((sum, day) => sum + day.count, 0);
}

function renderRecent() {
  const recent = [...store.notes].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 4);
  $("#recentRows").innerHTML = recent.map((note) => `<tr>
    <td title="${escapeHTML(note.question)}">${escapeHTML(note.question)}</td>
    <td><span class="subject-tag"><i style="background:${subjectColor(note.subject)}"></i>${escapeHTML(note.subject)}</span></td>
    <td>${formatDate(note.createdAt)}</td>
    <td><span class="status-tag${note.mastered ? " done" : ""}">${note.mastered ? "이해 완료" : isDue(note) ? "복습 예정" : "기록 완료"}</span></td>
    <td><button class="row-action" data-open-note="${note.id}" aria-label="오답 보기">···</button></td>
  </tr>`).join("");
  $("#recentEmpty").classList.toggle("hidden", recent.length > 0);
}

function renderDashboard() {
  const due = store.notes.filter(isDue);
  $("#totalStat").textContent = store.notes.length;
  $("#dueStat").textContent = due.length;
  $("#weekStat").textContent = Object.entries(store.activity).reduce((sum, [day, count]) => {
    const age = (new Date(`${dateKey()}T00:00:00`) - new Date(`${day}T00:00:00`)) / 86400000;
    return age >= 0 && age < 7 ? sum + Number(count || 0) : sum;
  }, 0);
  $("#noteCount").textContent = store.notes.length;
  $("#reviewCount").textContent = due.length;
  $("#reviewEmpty").classList.toggle("hidden", due.length > 0);
  $("#reviewPreview").innerHTML = due.slice(0, 2).map((note) => `<div class="preview-item" data-start-review="${note.id}">
    <span class="preview-mark">${escapeHTML(SUBJECT_ICONS[Math.max(0, store.subjects.indexOf(note.subject)) % SUBJECT_ICONS.length])}</span>
    <span class="preview-copy"><strong>${escapeHTML(note.question)}</strong><span>${escapeHTML(note.subject)}${note.topic ? ` · ${escapeHTML(note.topic)}` : ""}</span></span>
    <span class="preview-arrow">→</span>
  </div>`).join("");
  renderRecent();
  renderChart();
}

function renderNotes() {
  const query = $("#noteSearch").value.trim().toLocaleLowerCase();
  const all = [...store.notes].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  $("#allFilterCount").textContent = all.length;
  $("#dueFilterCount").textContent = all.filter(isDue).length;
  const filtered = all.filter((note) => {
    const matchesFilter = activeFilter === "all" || (activeFilter === "due" ? isDue(note) : note.mastered);
    const matchesSearch = `${note.question} ${note.answer} ${note.subject} ${note.topic}`.toLocaleLowerCase().includes(query);
    return matchesFilter && matchesSearch;
  });
  if (!filtered.length) {
    const hasNotes = all.length > 0;
    $("#notesList").innerHTML = `<div class="list-empty"><span class="empty-paper"><svg viewBox="0 0 24 24"><path d="M6.5 3.5h8l4 4v13h-12a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2Z"/><path d="M14 3.5v5h4.5M8 13h8"/></svg></span><strong>${hasNotes ? "검색 결과가 없어요" : "아직 기록한 오답이 없어요"}</strong><span>${hasNotes ? "다른 검색어나 필터를 선택해보세요." : "틀린 문제를 기록하고 나만의 노트를 만들어보세요."}</span></div>`;
    return;
  }
  $("#notesList").innerHTML = filtered.map((note) => `<article class="note-card">
    <div class="note-card-top"><span class="subject-tag"><i style="background:${subjectColor(note.subject)}"></i>${escapeHTML(note.subject)}</span>${note.topic ? `<span class="note-topic">· ${escapeHTML(note.topic)}</span>` : ""}<span class="note-date">${formatDate(note.createdAt)}</span></div>
    <h3>${escapeHTML(note.question)}</h3>
    ${note.answer ? `<div class="note-answer"><strong>정답 / 해설</strong>${escapeHTML(note.answer)}</div>` : ""}
    <div class="note-card-bottom"><span class="status-tag${note.mastered ? " done" : ""}">${note.mastered ? "이해 완료" : isDue(note) ? "복습 예정" : "다시 복습하기"}</span>
      <div class="note-card-actions">
        <button class="small-action" data-review-note="${note.id}">${note.mastered ? "다시 풀기" : "복습하기"}</button>
        <button class="small-action" data-edit-note="${note.id}">수정</button>
        <button class="small-action danger" data-delete-note="${note.id}">삭제</button>
      </div>
    </div>
  </article>`).join("");
}

function render() {
  renderSubjects();
  renderDashboard();
  renderNotes();
  if (activePage === "review") renderReview();
}

function setPage(page, resetReview = true) {
  activePage = page;
  $$(".page-section").forEach((section) => section.classList.add("hidden"));
  $(`#${page}Page`).classList.remove("hidden");
  $$(".nav-link").forEach((button) => button.classList.toggle("active", button.dataset.page === page));
  $("#pageBreadcrumb").textContent = { dashboard: "대시보드", notes: "내 오답노트", review: "오늘의 복습" }[page];
  $("#sidebar").classList.remove("open");
  if (page === "notes") renderNotes();
  if (page === "review") {
    if (resetReview) {
      reviewQueue = store.notes.filter(isDue).map((note) => note.id);
      reviewIndex = 0;
      isAnswerRevealed = false;
    }
    renderReview();
  }
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function openModal(note = null) {
  const form = $("#noteForm");
  form.reset();
  $("#modalTitle").textContent = note ? "오답 수정하기" : "오답 기록하기";
  $("#questionInput").value = note?.question || "";
  $("#subjectInput").value = note?.subject || store.subjects[0] || "";
  $("#topicInput").value = note?.topic || "";
  $("#answerInput").value = note?.answer || "";
  form.dataset.editId = note?.id || "";
  $("#noteModal").classList.remove("hidden");
  setTimeout(() => $("#questionInput").focus(), 40);
}

function closeModal() {
  $("#noteModal").classList.add("hidden");
  delete $("#noteForm").dataset.editId;
}

function startReview(noteId) {
  const due = store.notes.filter(isDue).map((note) => note.id);
  reviewQueue = noteId ? [noteId, ...due.filter((id) => id !== noteId)] : due;
  reviewIndex = 0;
  isAnswerRevealed = false;
  setPage("review", false);
}

function renderReview() {
  const session = $("#reviewSession");
  const note = store.notes.find((item) => item.id === reviewQueue[reviewIndex]);
  if (!note) {
    session.innerHTML = `<div class="review-finished"><div class="finished-icon">✦</div><h2>${reviewQueue.length ? "오늘 복습을 마쳤어요!" : "복습할 문제가 없어요"}</h2><p>${reviewQueue.length ? "꾸준히 복습한 만큼 오래 기억할 수 있을 거예요." : "오답을 기록하면 여기에서 다시 풀어볼 수 있어요."}</p><button class="primary-button" data-page="dashboard">${reviewQueue.length ? "대시보드로 돌아가기" : "오답 기록하기"} <span>→</span></button></div>`;
    return;
  }
  const progress = (reviewIndex / reviewQueue.length) * 100;
  session.innerHTML = `<div class="session-progress"><span>${reviewIndex + 1} / ${reviewQueue.length}</span><div class="progress-track"><div class="progress-fill" style="width:${progress}%"></div></div><span>${Math.round(progress)}%</span></div>
    <article class="flashcard">
      <div class="flashcard-meta"><span class="subject-tag"><i style="background:${subjectColor(note.subject)}"></i>${escapeHTML(note.subject)}</span><span>${note.topic ? escapeHTML(note.topic) : "오답 복습"}</span></div>
      <div class="flashcard-question">${escapeHTML(note.question)}</div>
      ${isAnswerRevealed ? `<div class="flashcard-answer"><strong>정답 / 해설</strong>${note.answer ? escapeHTML(note.answer) : "기록된 해설이 없어요. 정답을 떠올려보고 다음 문제로 넘어가세요."}</div>` : `<button class="outline-button reveal-button" data-reveal>정답 확인하기 <span>↓</span></button>`}
    </article>
    ${isAnswerRevealed ? `<div class="review-rating"><button class="rating-button" data-rate="again">다시 복습할게요</button><button class="rating-button good" data-rate="mastered">완전히 이해했어요 ✓</button></div>` : ""}`;
}

function markReviewed(note, mastered) {
  const today = dateKey();
  store.activity[today] = (Number(store.activity[today]) || 0) + 1;
  if (mastered) {
    note.mastered = true;
    note.nextReview = null;
  } else {
    note.mastered = false;
    const next = new Date();
    next.setDate(next.getDate() + 1);
    note.nextReview = dateKey(next);
  }
  const saved = saveStore();
  reviewIndex += 1;
  isAnswerRevealed = false;
  render();
  if (saved) showToast(mastered ? "잘했어요! 이해 완료로 표시했어요." : "내일 다시 복습할 수 있도록 저장했어요.");
}

function deleteNote(id) {
  const note = store.notes.find((item) => item.id === id);
  if (!note || !window.confirm("이 오답 기록을 삭제할까요?")) return;
  store.notes = store.notes.filter((item) => item.id !== id);
  const saved = saveStore();
  render();
  if (saved) showToast("오답 기록을 삭제했어요.");
}

function addSubject() {
  const subject = window.prompt("새 과목 이름을 입력해주세요.");
  if (subject === null) return;
  const clean = subject.trim();
  if (!clean) return showToast("과목 이름을 입력해주세요.");
  if (store.subjects.some((item) => item.toLocaleLowerCase() === clean.toLocaleLowerCase())) return showToast("이미 등록된 과목이에요.");
  store.subjects.push(clean);
  const saved = saveStore();
  renderSubjects();
  if (saved) showToast("새 과목을 추가했어요.");
}

function updateDate() {
  const today = new Date();
  $("#todayDate").textContent = `${today.getFullYear()}년 ${today.getMonth() + 1}월 ${today.getDate()}일`;
}

document.addEventListener("click", (event) => {
  const pageButton = event.target.closest("[data-page]");
  if (pageButton) {
    event.preventDefault();
    setPage(pageButton.dataset.page);
    return;
  }
  const reviewButton = event.target.closest("[data-review-note], [data-start-review]");
  if (reviewButton) {
    startReview(reviewButton.dataset.reviewNote || reviewButton.dataset.startReview);
    return;
  }
  const editButton = event.target.closest("[data-edit-note]");
  if (editButton) {
    const note = store.notes.find((item) => item.id === editButton.dataset.editNote);
    if (note) openModal(note);
    return;
  }
  const deleteButton = event.target.closest("[data-delete-note]");
  if (deleteButton) {
    deleteNote(deleteButton.dataset.deleteNote);
    return;
  }
  const openNote = event.target.closest("[data-open-note]");
  if (openNote) {
    const note = store.notes.find((item) => item.id === openNote.dataset.openNote);
    if (note) setPage("notes");
    return;
  }
  if (event.target.closest("[data-reveal]")) {
    isAnswerRevealed = true;
    renderReview();
    return;
  }
  const rating = event.target.closest("[data-rate]");
  if (rating) {
    const note = store.notes.find((item) => item.id === reviewQueue[reviewIndex]);
    if (note) markReviewed(note, rating.dataset.rate === "mastered");
  }
});

$("#openAdd").addEventListener("click", () => openModal());
$("#notesAdd").addEventListener("click", () => openModal());
$("#emptyAdd").addEventListener("click", () => openModal());
$("#closeModal").addEventListener("click", closeModal);
$("#cancelModal").addEventListener("click", closeModal);
$("#noteModal").addEventListener("click", (event) => {
  if (event.target === $("#noteModal")) closeModal();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !$("#noteModal").classList.contains("hidden")) closeModal();
});
$("#noteForm").addEventListener("submit", (event) => {
  event.preventDefault();
  const question = $("#questionInput").value.trim();
  const subject = $("#subjectInput").value;
  if (!question || !subject) return;
  const editId = event.currentTarget.dataset.editId;
  const existing = store.notes.find((note) => note.id === editId);
  if (existing) {
    Object.assign(existing, {
      question,
      subject,
      topic: $("#topicInput").value.trim(),
      answer: $("#answerInput").value.trim(),
    });
  } else {
    store.notes.push({
      id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      question,
      subject,
      topic: $("#topicInput").value.trim(),
      answer: $("#answerInput").value.trim(),
      createdAt: dateKey(),
      mastered: false,
      nextReview: null,
    });
  }
  const saved = saveStore();
  closeModal();
  render();
  if (saved) showToast(existing ? "오답 기록을 수정했어요." : "오답을 기록했어요. 잘하셨어요!");
});
$("#noteSearch").addEventListener("input", renderNotes);
$("#noteFilters").addEventListener("click", (event) => {
  const button = event.target.closest("[data-filter]");
  if (!button) return;
  activeFilter = button.dataset.filter;
  $$(".filter-tab").forEach((tab) => tab.classList.toggle("active", tab === button));
  renderNotes();
});
$("#addSubject").addEventListener("click", addSubject);
$("#mobileMenu").addEventListener("click", () => $("#sidebar").classList.toggle("open"));
$("#subjectList").addEventListener("click", (event) => {
  const button = event.target.closest("[data-subject]");
  if (!button) return;
  setPage("notes");
  $("#noteSearch").value = button.dataset.subject;
  renderNotes();
});

updateDate();
render();
