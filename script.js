'use strict';

/* ============================================================
   FLOWBOARD — Smart Task Manager
   Vanilla JS, ES6+, LocalStorage persistence
============================================================ */

const STORAGE_KEYS = {
  tasks: 'flowboard.tasks',
  settings: 'flowboard.settings',
};

const CATEGORIES = ['Personal','Work','Study','Shopping','Fitness','Finance','Travel','Health'];
const CATEGORY_COLORS = {
  Personal:'#6D5EF0', Work:'#3D7FE1', Study:'#1F9C8C', Shopping:'#E1517E',
  Fitness:'#D98A2B', Finance:'#2BA37A', Travel:'#9C6CE0', Health:'#E15B4F'
};
const COLOR_LABELS = ['#6D5EF0','#3D7FE1','#1F9C8C','#E1517E','#D98A2B','#2BA37A','#9C6CE0','#E15B4F','#6B6877'];
const ACCENTS = ['violet','teal','rose','amber','blue'];

const DEFAULT_SETTINGS = {
  theme: 'light',
  accent: 'violet',
  animations: true,
  notifications: false,
  defaultPriority: 'Medium',
};

/* ---------------- State ---------------- */
let tasks = [];
let settings = { ...DEFAULT_SETTINGS };
let state = {
  view: 'all',
  category: null,
  priority: 'all',
  sort: 'manual',
  layout: 'list',
  search: '',
  editingId: null,
  selectedColor: COLOR_LABELS[0],
};
let confirmCallback = null;
let dragSrcId = null;

/* ---------------- Utilities ---------------- */
const $ = (sel, root=document) => root.querySelector(sel);
const $$ = (sel, root=document) => Array.from(root.querySelectorAll(sel));
const uid = () => 't_' + Date.now().toString(36) + Math.random().toString(36).slice(2,8);
const todayStr = () => {
  const d = new Date();
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

function escapeHtml(str){
  const div = document.createElement('div');
  div.textContent = str ?? '';
  return div.innerHTML.replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function formatDue(dateStr){
  if(!dateStr) return '';
  const d = new Date(dateStr + 'T00:00:00');
  const opts = { month:'short', day:'numeric' };
  return d.toLocaleDateString(undefined, opts);
}

function isOverdue(task){
  if(!task.dueDate || task.completed || task.archived) return false;
  return task.dueDate < todayStr();
}
function isToday(task){
  return task.dueDate === todayStr();
}

/* ---------------- Persistence ---------------- */
function loadData(){
  try{
    const rawTasks = localStorage.getItem(STORAGE_KEYS.tasks);
    tasks = rawTasks ? JSON.parse(rawTasks) : seedTasks();
  }catch(e){ tasks = seedTasks(); }
  try{
    const rawSettings = localStorage.getItem(STORAGE_KEYS.settings);
    settings = rawSettings ? { ...DEFAULT_SETTINGS, ...JSON.parse(rawSettings) } : { ...DEFAULT_SETTINGS };
  }catch(e){ settings = { ...DEFAULT_SETTINGS }; }
}
function saveTasks(){ localStorage.setItem(STORAGE_KEYS.tasks, JSON.stringify(tasks)); }
function saveSettings(){ localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(settings)); }

function seedTasks(){
  const t = todayStr();
  return [
    { id:uid(), title:'Welcome to Flowboard 👋', notes:'Click the checkbox to complete a task, or use the menu to edit, pin, or duplicate it.', category:'Personal', priority:'Medium', dueDate:t, reminder:'', color:COLOR_LABELS[0], favorite:true, pinned:true, completed:false, archived:false, order:0, createdAt:Date.now() },
    { id:uid(), title:'Plan the week ahead', notes:'', category:'Work', priority:'High', dueDate:t, reminder:'', color:COLOR_LABELS[1], favorite:false, pinned:false, completed:false, archived:false, order:1, createdAt:Date.now()-1000 },
    { id:uid(), title:'Buy groceries', notes:'Milk, eggs, spinach', category:'Shopping', priority:'Low', dueDate:'', reminder:'', color:COLOR_LABELS[4], favorite:false, pinned:false, completed:true, archived:false, order:2, createdAt:Date.now()-2000 },
  ];
}

/* ============================================================
   Toasts
============================================================ */
function showToast(message, type='info'){
  const stack = $('#toastStack');
  const icons = { success:'✓', error:'✕', info:'i', warn:'!' };
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.innerHTML = `<span class="toast-ico">${icons[type]||'i'}</span><span>${escapeHtml(message)}</span>`;
  stack.appendChild(toast);
  setTimeout(()=>{
    toast.classList.add('is-leaving');
    setTimeout(()=>toast.remove(), 200);
  }, 3000);
}

/* ============================================================
   Confirm Dialog
============================================================ */
function openConfirm({ title, message, okText='Confirm', danger=true, onConfirm }){
  $('#confirmTitle').textContent = title;
  $('#confirmMessage').textContent = message;
  $('#confirmOk').textContent = okText;
  $('#confirmOk').className = 'btn ' + (danger ? 'btn-danger' : 'btn-primary');
  confirmCallback = onConfirm;
  $('#confirmOverlay').hidden = false;
}
function closeConfirm(){ $('#confirmOverlay').hidden = true; confirmCallback = null; }

/* ============================================================
   Ripple effect
============================================================ */
function attachRipple(el){
  el.addEventListener('click', function(e){
    if(!settings.animations) return;
    const rect = this.getBoundingClientRect();
    const ripple = document.createElement('span');
    const size = Math.max(rect.width, rect.height);
    ripple.className = 'ripple';
    ripple.style.width = ripple.style.height = size + 'px';
    const x = (e.clientX === 0 && e.clientY === 0) ? rect.width / 2 : e.clientX - rect.left;
    const y = (e.clientX === 0 && e.clientY === 0) ? rect.height / 2 : e.clientY - rect.top;
    ripple.style.left = (x - size/2) + 'px';
    ripple.style.top = (y - size/2) + 'px';
    this.style.position = this.style.position || 'relative';
    this.appendChild(ripple);
    setTimeout(()=>ripple.remove(), 650);
  });
}

/* ============================================================
   Rendering: Sidebar categories + counts
============================================================ */
function renderCategories(){
  const wrap = $('#categoryList');
  wrap.innerHTML = CATEGORIES.map(cat => {
    const count = tasks.filter(t=>t.category===cat && !t.archived).length;
    const active = state.category === cat ? 'is-active' : '';
    return `<div class="cat-item ${active}" data-cat="${cat}">
      <span class="cat-dot" style="background:${CATEGORY_COLORS[cat]}"></span>
      ${cat}<span class="cat-count">${count}</span>
    </div>`;
  }).join('');
  $$('.cat-item', wrap).forEach(item=>{
    item.addEventListener('click', ()=>{
      const cat = item.dataset.cat;
      state.category = state.category === cat ? null : cat;
      setView(state.view, true);
      render();
    });
  });
}

function setView(view, skipNavReset){
  state.view = view;
  if(!skipNavReset) state.category = null;
  $$('.nav-item').forEach(b=>b.classList.toggle('is-active', b.dataset.view===view && !state.category));
  const headings = {
    all:'All Tasks', today:"Today's Tasks", overdue:'Overdue Tasks', favorites:'Favorite Tasks',
    pinned:'Pinned Tasks', completed:'Completed Tasks', archived:'Archived Tasks'
  };
  $('#viewHeading').textContent = state.category ? state.category + ' Tasks' : (headings[view] || 'Tasks');
}

/* ============================================================
   Filtering / Sorting
============================================================ */
function getFilteredTasks(){
  let list = tasks.slice();

  switch(state.view){
    case 'today': list = list.filter(t => !t.archived && isToday(t)); break;
    case 'overdue': list = list.filter(t => isOverdue(t)); break;
    case 'favorites': list = list.filter(t => !t.archived && t.favorite); break;
    case 'pinned': list = list.filter(t => !t.archived && t.pinned); break;
    case 'completed': list = list.filter(t => !t.archived && t.completed); break;
    case 'archived': list = list.filter(t => t.archived); break;
    default: list = list.filter(t => !t.archived);
  }

  if(state.category) list = list.filter(t => t.category === state.category);
  if(state.priority !== 'all') list = list.filter(t => t.priority === state.priority);
  if(state.search.trim()){
    const q = state.search.trim().toLowerCase();
    list = list.filter(t => t.title.toLowerCase().includes(q) || (t.notes||'').toLowerCase().includes(q));
  }

  const priorityRank = { High:0, Medium:1, Low:2 };
  switch(state.sort){
    case 'dueDate':
      list.sort((a,b)=> (a.dueDate||'9999').localeCompare(b.dueDate||'9999')); break;
    case 'priority':
      list.sort((a,b)=> priorityRank[a.priority]-priorityRank[b.priority]); break;
    case 'category':
      list.sort((a,b)=> a.category.localeCompare(b.category)); break;
    case 'created':
      list.sort((a,b)=> b.createdAt - a.createdAt); break;
    case 'alpha':
      list.sort((a,b)=> a.title.localeCompare(b.title)); break;
    default:
      list.sort((a,b)=> a.order - b.order);
  }
  list.sort((a,b)=> (b.pinned?1:0) - (a.pinned?1:0));
  return list;
}

/* ============================================================
   Rendering: Task list
============================================================ */
function taskCardHTML(task){
  const overdue = isOverdue(task);
  const today = isToday(task);
  const dueTag = task.dueDate
    ? `<span class="tag tag-due ${overdue?'is-overdue':''} ${today?'is-today':''}">${overdue?'⚠ ':''}${formatDue(task.dueDate)}</span>`
    : '';
  return `
  <article class="task-card ${task.completed?'is-done':''}" data-id="${task.id}" draggable="true" tabindex="0" aria-label="${escapeHtml(task.title)}">
    <span class="color-bar" style="background:${task.color}"></span>
    <span class="drag-handle" title="Drag to reorder">⠿</span>
    <button class="check-circle" data-action="toggle" aria-label="Mark complete">
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5L20 7"/></svg>
    </button>
    <div class="task-body">
      <div class="task-top">
        <span class="task-title">${escapeHtml(task.title)}</span>
        <span class="task-badges">
          ${task.pinned?'<span class="badge-pin" title="Pinned">📌</span>':''}
          ${task.favorite?'<span class="badge-fav" title="Favorite">⭐</span>':''}
        </span>
      </div>
      <p class="task-notes">${escapeHtml(task.notes||'')}</p>
      <div class="task-meta">
        <span class="tag tag-cat" style="background:${task.color}22;color:${task.color}">${task.category}</span>
        <span class="tag tag-pri-${task.priority}">${task.priority}</span>
        ${dueTag}
        ${task.reminder ? `<span class="tag tag-due">⏰ ${task.reminder}</span>` : ''}
      </div>
    </div>
    <div class="task-actions">
      <button data-action="fav" class="${task.favorite?'is-on':''}" title="Favorite" aria-label="Toggle favorite">★</button>
      <button data-action="pin" class="${task.pinned?'is-on':''}" title="Pin" aria-label="Toggle pin">📌</button>
      <button data-action="edit" title="Edit" aria-label="Edit task">✎</button>
      <button data-action="duplicate" title="Duplicate" aria-label="Duplicate task">⧉</button>
      ${task.archived
        ? `<button data-action="restore" title="Restore" aria-label="Restore task">↺</button>`
        : `<button data-action="archive" title="Archive" aria-label="Archive task">🗄</button>`}
      <button data-action="delete" class="danger" title="Delete" aria-label="Delete task">🗑</button>
    </div>
  </article>`;
}

function renderTaskList(){
  const listEl = $('#taskList');
  const emptyEl = $('#emptyState');
  const list = getFilteredTasks();

  listEl.classList.toggle('grid-mode', state.layout === 'grid');

  if(list.length === 0){
    listEl.innerHTML = '';
    emptyEl.hidden = false;
    const messages = {
      all: ["Nothing here yet", "Add your first task and start building momentum."],
      today: ["A clear day ahead", "Nothing due today. Enjoy the breathing room."],
      overdue: ["All caught up", "No overdue tasks — nice work staying on track."],
      favorites: ["No favorites yet", "Star a task to keep it close at hand."],
      pinned: ["Nothing pinned", "Pin important tasks to keep them on top."],
      completed: ["No completed tasks", "Finish a task and it'll show up here."],
      archived: ["Archive is empty", "Archived tasks will appear here."],
    };
    const [title, text] = messages[state.category ? 'all' : state.view] || messages.all;
    $('#emptyTitle').textContent = state.search ? 'No matches found' : title;
    $('#emptyText').textContent = state.search ? `No tasks match "${state.search}".` : text;
    $('#emptyAddBtn').style.display = (state.view==='archived' || state.search) ? 'none' : 'inline-flex';
    return;
  }
  emptyEl.hidden = true;
  listEl.innerHTML = list.map(taskCardHTML).join('');

  $$('.task-card', listEl).forEach(card=>{
    const id = card.dataset.id;
    card.querySelector('[data-action="toggle"]').addEventListener('click', ()=>toggleComplete(id));
    card.querySelector('[data-action="fav"]').addEventListener('click', ()=>toggleField(id,'favorite'));
    card.querySelector('[data-action="pin"]').addEventListener('click', ()=>toggleField(id,'pinned'));
    card.querySelector('[data-action="edit"]').addEventListener('click', ()=>openTaskModal(id));
    card.querySelector('[data-action="duplicate"]').addEventListener('click', ()=>duplicateTask(id));
    card.querySelector('[data-action="delete"]').addEventListener('click', ()=>confirmDelete(id));
    const archiveBtn = card.querySelector('[data-action="archive"]');
    if(archiveBtn) archiveBtn.addEventListener('click', ()=>archiveTask(id, true));
    const restoreBtn = card.querySelector('[data-action="restore"]');
    if(restoreBtn) restoreBtn.addEventListener('click', ()=>archiveTask(id, false));

    card.addEventListener('dragstart', ()=>{ dragSrcId = id; card.classList.add('is-dragging'); });
    card.addEventListener('dragend', ()=>{ card.classList.remove('is-dragging'); $$('.task-card').forEach(c=>c.classList.remove('drag-over')); });
    card.addEventListener('dragover', e=>{ e.preventDefault(); card.classList.add('drag-over'); });
    card.addEventListener('dragleave', ()=> card.classList.remove('drag-over'));
    card.addEventListener('drop', e=>{
      e.preventDefault(); card.classList.remove('drag-over');
      if(dragSrcId && dragSrcId !== id) reorderTasks(dragSrcId, id);
    });
  });
}

/* ============================================================
   Task CRUD
============================================================ */
function toggleComplete(id){
  const t = tasks.find(x=>x.id===id); if(!t) return;
  t.completed = !t.completed;
  saveTasks(); render();
  showToast(t.completed ? 'Task completed 🎉' : 'Task marked as pending', t.completed?'success':'info');
}
function toggleField(id, field){
  const t = tasks.find(x=>x.id===id); if(!t) return;
  t[field] = !t[field];
  saveTasks(); render();
  showToast(`${field === 'favorite' ? 'Favorite' : 'Pin'} ${t[field] ? 'added' : 'removed'}`, 'info');
}
function archiveTask(id, archived){
  const t = tasks.find(x=>x.id===id); if(!t) return;
  t.archived = archived;
  saveTasks(); render();
  showToast(archived ? 'Task archived' : 'Task restored', 'success');
}
function duplicateTask(id){
  const t = tasks.find(x=>x.id===id); if(!t) return;
  const copy = { ...t, id:uid(), title: t.title + ' (copy)', completed:false, createdAt:Date.now(), order: tasks.length };
  tasks.push(copy);
  saveTasks(); render();
  showToast('Task duplicated', 'success');
}
function confirmDelete(id){
  openConfirm({
    title:'Delete this task?', message:'This task will be permanently removed.', okText:'Delete',
    onConfirm: ()=>{
      tasks = tasks.filter(t=>t.id!==id);
      saveTasks(); render();
      showToast('Task deleted', 'error');
    }
  });
}
function reorderTasks(srcId, targetId){
  const srcIdx = tasks.findIndex(t=>t.id===srcId);
  let targetIdx = tasks.findIndex(t=>t.id===targetId);
  if(srcIdx<0||targetIdx<0) return;
  const [moved] = tasks.splice(srcIdx,1);
  if (srcIdx < targetIdx) targetIdx--;
  tasks.splice(targetIdx,0,moved);
  tasks.forEach((t,i)=>t.order=i);
  state.sort = 'manual';
  $('#sortSelect').value = 'manual';
  saveTasks(); render();
}

/* ============================================================
   Task Modal (Add / Edit)
============================================================ */
function buildColorRow(){
  $('#colorRow').innerHTML = COLOR_LABELS.map(c =>
    `<button type="button" class="color-swatch" style="background:${c}" data-color="${c}" aria-label="Color ${c}"></button>`
  ).join('');
  $$('.color-swatch').forEach(sw=>{
    sw.addEventListener('click', ()=>{
      state.selectedColor = sw.dataset.color;
      $$('.color-swatch').forEach(s=>s.classList.toggle('is-active', s===sw));
    });
  });
}

function openTaskModal(id=null){
  state.editingId = id;
  const overlay = $('#taskModalOverlay');
  const form = $('#taskForm');
  form.reset();

  if(id){
    const t = tasks.find(x=>x.id===id);
    $('#taskModalTitle').textContent = 'Edit Task';
    $('#fTitle').value = t.title;
    $('#fNotes').value = t.notes || '';
    $('#fCategory').value = t.category;
    $('#fPriority').value = t.priority;
    $('#fDueDate').value = t.dueDate || '';
    $('#fReminder').value = t.reminder || '';
    $('#fFavorite').checked = t.favorite;
    $('#fPinned').checked = t.pinned;
    state.selectedColor = t.color;
  } else {
    $('#taskModalTitle').textContent = 'New Task';
    $('#fPriority').value = settings.defaultPriority;
    $('#fCategory').value = state.category || 'Personal';
    state.selectedColor = COLOR_LABELS[0];
  }
  $$('.color-swatch').forEach(s=>s.classList.toggle('is-active', s.dataset.color===state.selectedColor));
  overlay.hidden = false;
  setTimeout(()=>$('#fTitle').focus(), 50);
}
function closeTaskModal(){ $('#taskModalOverlay').hidden = true; state.editingId = null; }

function handleTaskFormSubmit(e){
  e.preventDefault();
  const title = $('#fTitle').value.trim();
  if(!title){ showToast('Please enter a task title', 'error'); return; }

  const data = {
    title,
    notes: $('#fNotes').value.trim(),
    category: $('#fCategory').value,
    priority: $('#fPriority').value,
    dueDate: $('#fDueDate').value,
    reminder: $('#fReminder').value,
    color: state.selectedColor,
    favorite: $('#fFavorite').checked,
    pinned: $('#fPinned').checked,
  };

  if(state.editingId){
    const t = tasks.find(x=>x.id===state.editingId);
    Object.assign(t, data);
    showToast('Task updated', 'success');
  } else {
    tasks.push({
      id: uid(), ...data, completed:false, archived:false, order: tasks.length, createdAt: Date.now()
    });
    showToast('Task added', 'success');
  }
  saveTasks();
  closeTaskModal();
  render();
}

/* ============================================================
   Dashboard stats
============================================================ */
function renderDashboard(){
  const active = tasks.filter(t=>!t.archived);
  const total = active.length;
  const completed = active.filter(t=>t.completed).length;
  const pending = total - completed;
  const today = active.filter(isToday).length;
  const overdue = active.filter(isOverdue).length;
  const high = active.filter(t=>t.priority==='High' && !t.completed).length;

  $('#statTotal').textContent = total;
  $('#statCompleted').textContent = completed;
  $('#statPending').textContent = pending;
  $('#statToday').textContent = today;
  $('#statOverdue').textContent = overdue;
  $('#statHigh').textContent = high;

  $('#countAll').textContent = total;
  $('#countToday').textContent = today;
  $('#countOverdue').textContent = overdue;
  $('#countFav').textContent = active.filter(t=>t.favorite).length;
  $('#countPinned').textContent = active.filter(t=>t.pinned).length;
  $('#countCompleted').textContent = completed;
  $('#countArchived').textContent = tasks.filter(t=>t.archived).length;

  const pct = total === 0 ? 0 : Math.round((completed/total)*100);
  const circumference = 326.7;
  const offset = circumference - (circumference * pct/100);
  $('#ringFill').style.strokeDashoffset = offset;
  $('#progressPercent').textContent = pct + '%';

  let summary;
  if(total === 0) summary = 'No tasks yet — add one to get started.';
  else if(pct === 100) summary = 'Everything is done. Excellent work! 🎉';
  else if(overdue > 0) summary = `${overdue} task${overdue>1?'s':''} overdue — tackle those first.`;
  else summary = `${completed} of ${total} tasks complete. Keep the momentum going.`;
  $('#progressSummary').textContent = summary;
}

/* ============================================================
   Master render
============================================================ */
function render(){
  renderCategories();
  renderTaskList();
  renderDashboard();
}

/* ============================================================
   Settings panel
============================================================ */
function applySettingsToDOM(){
  document.documentElement.setAttribute('data-theme', settings.theme);
  document.documentElement.setAttribute('data-accent', settings.accent);
  document.body.classList.toggle('no-anim', !settings.animations);

  $$('#themeSeg .seg-btn').forEach(b=>b.classList.toggle('is-active', b.dataset.theme===settings.theme));
  $$('#accentRow .accent-dot').forEach(b=>b.classList.toggle('is-active', b.dataset.accent===settings.accent));
  $('#toggleAnimations').checked = settings.animations;
  $('#toggleNotifications').checked = settings.notifications;
  $('#defaultPriority').value = settings.defaultPriority;
}

function buildAccentRow(){
  $('#accentRow').innerHTML = ACCENTS.map(a=>{
    const colors = { violet:'#6D5EF0', teal:'#1F9C8C', rose:'#E1517E', amber:'#D98A2B', blue:'#3D7FE1' };
    return `<button type="button" class="accent-dot" style="background:${colors[a]}" data-accent="${a}" aria-label="${a} accent"></button>`;
  }).join('');
  $$('#accentRow .accent-dot').forEach(dot=>{
    dot.addEventListener('click', ()=>{
      settings.accent = dot.dataset.accent;
      saveSettings(); applySettingsToDOM();
    });
  });
}

function openSettings(){ $('#settingsOverlay').hidden = false; }
function closeSettings(){ $('#settingsOverlay').hidden = true; }

/* ============================================================
   Export / Import
============================================================ */
function exportJSON(){
  const blob = new Blob([JSON.stringify(tasks, null, 2)], { type:'application/json' });
  downloadBlob(blob, 'flowboard-tasks.json');
  showToast('Exported as JSON', 'success');
}
function exportCSV(){
  const headers = ['Title','Notes','Category','Priority','DueDate','Reminder','Completed','Favorite','Pinned'];
  const rows = tasks.map(t=>[t.title,t.notes,t.category,t.priority,t.dueDate,t.reminder,t.completed,t.favorite,t.pinned]
    .map(v=>`"${String(v??'').replace(/"/g,'""')}"`).join(','));
  const csv = [headers.join(','), ...rows].join('\n');
  downloadBlob(new Blob([csv], { type:'text/csv' }), 'flowboard-tasks.csv');
  showToast('Exported as CSV', 'success');
}
function exportPDF(){
  const win = window.open('', '_blank');
  if(!win){ showToast('Please allow popups to export PDF', 'error'); return; }
  const rows = tasks.map(t=>`
    <tr>
      <td>${escapeHtml(t.title)}</td><td>${escapeHtml(t.category)}</td>
      <td>${escapeHtml(t.priority)}</td><td>${escapeHtml(t.dueDate||'—')}</td>
      <td>${t.completed?'Yes':'No'}</td>
    </tr>`).join('');
  win.document.write(`
    <html><head><title>Flowboard Tasks</title>
    <style>
      body{font-family:Arial,sans-serif;padding:32px;color:#1c1b22;}
      h1{margin-bottom:4px;} p{color:#666;margin-top:0;}
      table{width:100%;border-collapse:collapse;margin-top:20px;}
      th,td{border:1px solid #ddd;padding:8px 10px;text-align:left;font-size:13px;}
      th{background:#f4f2ee;}
    </style></head>
    <body>
      <h1>Flowboard — Task Report</h1>
      <p>Generated ${new Date().toLocaleString()}</p>
      <table><thead><tr><th>Title</th><th>Category</th><th>Priority</th><th>Due</th><th>Completed</th></tr></thead>
      <tbody>${rows}</tbody></table>
      <script>window.onload = () => window.print();</script>
    </body></html>`);
  win.document.close();
  showToast('Opening print dialog for PDF export', 'info');
}
function downloadBlob(blob, filename){
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  URL.revokeObjectURL(url);
}

function importJSONFile(file){
  const reader = new FileReader();
  reader.onload = e => {
    try{
      const imported = JSON.parse(e.target.result);
      if(!Array.isArray(imported)) throw new Error('Invalid format');
      const normalized = imported.map(t => ({
        id: uid(), title: t.title || 'Untitled', notes: t.notes||'', category: CATEGORIES.includes(t.category)?t.category:'Personal',
        priority: ['High','Medium','Low'].includes(t.priority)?t.priority:'Medium', dueDate: t.dueDate||'', reminder: t.reminder||'',
        color: t.color || COLOR_LABELS[0], favorite: !!t.favorite, pinned: !!t.pinned, completed: !!t.completed,
        archived: !!t.archived, order: tasks.length, createdAt: Date.now()
      }));
      tasks.push(...normalized);
      saveTasks(); render();
      showToast(`Imported ${normalized.length} tasks`, 'success');
    }catch(err){
      showToast('Could not import file — invalid JSON', 'error');
    }
  };
  reader.readAsText(file);
}

function resetAllData(){
  openConfirm({
    title:'Reset all data?', message:'This will delete all tasks and restore default settings. This cannot be undone.',
    okText:'Reset everything',
    onConfirm: ()=>{
      localStorage.removeItem(STORAGE_KEYS.tasks);
      localStorage.removeItem(STORAGE_KEYS.settings);
      tasks = seedTasks();
      settings = { ...DEFAULT_SETTINGS };
      saveTasks(); saveSettings();
      applySettingsToDOM(); render();
      closeSettings();
      showToast('All data has been reset', 'success');
    }
  });
}

/* ============================================================
   Reminders / Notifications
============================================================ */
function checkReminders(){
  if(!settings.notifications || !('Notification' in window) || Notification.permission !== 'granted') return;
  const now = new Date();
  const hh = String(now.getHours()).padStart(2,'0');
  const mm = String(now.getMinutes()).padStart(2,'0');
  const nowTime = `${hh}:${mm}`;
  tasks.forEach(t=>{
    if(!t.completed && !t.archived && t.reminder === nowTime && t.dueDate === todayStr() && !t._notified){
      new Notification('Flowboard reminder', { body: t.title });
      t._notified = true;
    }
  });
}

/* ============================================================
   Event wiring
============================================================ */
function wireEvents(){
  $('#themeToggle').addEventListener('click', ()=>{
    settings.theme = settings.theme === 'light' ? 'dark' : 'light';
    saveSettings(); applySettingsToDOM();
  });

  $('#menuBtn').addEventListener('click', ()=>{
    $('#sidebar').classList.add('is-open'); $('#sidebarScrim').classList.add('is-open');
  });
  $('#sidebarClose').addEventListener('click', closeSidebar);
  $('#sidebarScrim').addEventListener('click', closeSidebar);
  function closeSidebar(){ $('#sidebar').classList.remove('is-open'); $('#sidebarScrim').classList.remove('is-open'); }

  $$('.nav-item').forEach(btn=>{
    btn.addEventListener('click', ()=>{ setView(btn.dataset.view); render(); closeSidebar(); });
  });

  $('#searchInput').addEventListener('input', e=>{ state.search = e.target.value; renderTaskList(); });

  $$('#priorityChips .chip').forEach(chip=>{
    chip.addEventListener('click', ()=>{
      state.priority = chip.dataset.priority;
      $$('#priorityChips .chip').forEach(c=>c.classList.toggle('is-active', c===chip));
      renderTaskList();
    });
  });

  $('#sortSelect').addEventListener('change', e=>{ state.sort = e.target.value; renderTaskList(); });

  $('#viewList').addEventListener('click', ()=>{ state.layout='list'; $('#viewList').classList.add('is-active'); $('#viewGrid').classList.remove('is-active'); renderTaskList(); });
  $('#viewGrid').addEventListener('click', ()=>{ state.layout='grid'; $('#viewGrid').classList.add('is-active'); $('#viewList').classList.remove('is-active'); renderTaskList(); });

  $('#addTaskBtn').addEventListener('click', ()=>openTaskModal());
  $('#emptyAddBtn').addEventListener('click', ()=>openTaskModal());
  $('#closeTaskModal').addEventListener('click', closeTaskModal);
  $('#cancelTaskForm').addEventListener('click', closeTaskModal);
  $('#taskForm').addEventListener('submit', handleTaskFormSubmit);
  $('#taskModalOverlay').addEventListener('click', e=>{ if(e.target.id==='taskModalOverlay') closeTaskModal(); });

  $('#confirmCancel').addEventListener('click', closeConfirm);
  $('#confirmOk').addEventListener('click', ()=>{ if(confirmCallback) confirmCallback(); closeConfirm(); });
  $('#confirmOverlay').addEventListener('click', e=>{ if(e.target.id==='confirmOverlay') closeConfirm(); });

  $('#openSettingsBtn').addEventListener('click', openSettings);
  $('#closeSettings').addEventListener('click', closeSettings);
  $('#settingsOverlay').addEventListener('click', e=>{ if(e.target.id==='settingsOverlay') closeSettings(); });

  $$('#themeSeg .seg-btn').forEach(btn=>{
    btn.addEventListener('click', ()=>{ settings.theme = btn.dataset.theme; saveSettings(); applySettingsToDOM(); });
  });
  $('#toggleAnimations').addEventListener('change', e=>{ settings.animations = e.target.checked; saveSettings(); applySettingsToDOM(); });
  $('#toggleNotifications').addEventListener('change', e=>{
    settings.notifications = e.target.checked;
    if(e.target.checked && 'Notification' in window && Notification.permission === 'default'){
      Notification.requestPermission().then(perm=>{
        if(perm !== 'granted'){ settings.notifications = false; e.target.checked = false; showToast('Notifications permission denied', 'warn'); }
        saveSettings();
      });
    } else { saveSettings(); }
  });
  $('#defaultPriority').addEventListener('change', e=>{ settings.defaultPriority = e.target.value; saveSettings(); });

  $('#exportJsonBtn').addEventListener('click', exportJSON);
  $('#exportCsvBtn').addEventListener('click', exportCSV);
  $('#exportPdfBtn').addEventListener('click', exportPDF);
  $('#importJsonBtn').addEventListener('click', ()=>$('#importFileInput').click());
  $('#importFileInput').addEventListener('change', e=>{ if(e.target.files[0]) importJSONFile(e.target.files[0]); e.target.value=''; });
  $('#resetDataBtn').addEventListener('click', resetAllData);

  $$('.btn, .icon-btn, .chip, .seg-btn, .nav-item').forEach(attachRipple);

  document.addEventListener('keydown', e=>{
    const tag = document.activeElement.tagName;
    const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
    if(e.key === 'Escape'){
      if(!$('#taskModalOverlay').hidden) closeTaskModal();
      else if(!$('#confirmOverlay').hidden) closeConfirm();
      else if(!$('#settingsOverlay').hidden) closeSettings();
      return;
    }
    if(typing) return;
    if(e.key === '/'){ e.preventDefault(); $('#searchInput').focus(); }
    else if(e.key.toLowerCase() === 'n'){ e.preventDefault(); openTaskModal(); }
    else if(e.key.toLowerCase() === 't'){ e.preventDefault(); $('#themeToggle').click(); }
  });
}

/* ============================================================
   Init
============================================================ */
function init(){
  loadData();
  buildColorRow();
  buildAccentRow();
  applySettingsToDOM();
  wireEvents();
  setView('all');
  render();
  setInterval(checkReminders, 30000);

  setTimeout(()=>{ $('#loader').classList.add('is-hidden'); }, 500);
}

document.addEventListener('DOMContentLoaded', init);
