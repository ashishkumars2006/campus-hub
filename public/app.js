(() => {
  'use strict';
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const prettyType = type => ({academic:'Academic',deadline:'Deadline',people:'People',places:'Places',admin:'Admin',announcements:'Announcement'})[type] || type;
  const initials = name => String(name || 'S').trim().split(/\s+/).slice(0,2).map(x => x[0] || '').join('').toUpperCase();
  let currentUser = null;
  let DATA = [];
  let actions = [];
  let currentFilter = 'all';
  let taskFilter = 'open';
  let toastTimer = null;
  let authMode = 'login';

  async function api(url, options = {}) {
    const response = await fetch(url, {
      credentials: 'same-origin',
      ...options,
      headers: { ...(options.body ? {'Content-Type':'application/json'} : {}), ...(options.headers || {}) }
    });
    const data = response.status === 204 ? {} : await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `Request failed (${response.status}).`);
    return data;
  }

  function showToast(message) {
    const toast = $('#toast');
    toast.textContent = message;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 2600);
  }

  function showAuth(mode = 'login') {
    authMode = mode;
    $('#authShell').classList.remove('hidden');
    $('#authShell').style.display = 'grid';
    $('#appShell').style.display = 'none';
    $('.mobile-nav').style.display = 'none';
    const register = mode === 'register';
    $('#authTitle').textContent = register ? 'Create your account' : 'Welcome back';
    $('#authSubtitle').textContent = register ? 'Set up your student space in a few quick steps.' : 'Sign in to find what you need and pick up where you left off.';
    $('#loginTab').classList.toggle('active', !register);
    $('#registerTab').classList.toggle('active', register);
    ['nameField','yearField','deptField','sectionField'].forEach(id => $(`#${id}`).classList.toggle('hidden', !register));
    $('#authPassword').autocomplete = register ? 'new-password' : 'current-password';
    $('#authName').required = register;
    $('#authSubmit').textContent = register ? 'Create my account →' : 'Sign in to CampusHub →';
    $('#authPassword').value = '';
  }

  async function enterApp(user) {
    currentUser = user;
    try {
      await loadAll();
    } catch (err) {
      currentUser = null;
      showAuth('login');
      throw err;
    }
    $('#authShell').style.display = 'none';
    $('#appShell').style.display = 'grid';
    $('.mobile-nav').style.display = '';
    $('#sideName').textContent = user.name;
    $('#sideMeta').textContent = user.role === 'admin' ? 'Administrator' : `${user.year} · ${user.department}`;
    $('#topName').textContent = user.name;
    $('#topMeta').textContent = user.role === 'admin' ? 'Administrator' : `${user.year} · ${user.department}`;
    $('#welcomeName').textContent = user.name.split(' ')[0] || 'student';
    $('#sideAvatar').textContent = initials(user.name);
    $('#topAvatar').textContent = initials(user.name);
    $('#adminNav').classList.toggle('hidden', user.role !== 'admin');
    $('#adminNavMobile').classList.toggle('hidden', user.role !== 'admin');
    $('#profileName').value = user.name || '';
    setSelectValue('#profileYear', user.year);
    setSelectValue('#profileDept', user.department);
    setSelectValue('#profileSection', user.section);
    $('#profileSelect').innerHTML = `<option>${escapeHTML(user.year)} · ${escapeHTML(user.department)} · Section ${escapeHTML(user.section)}</option>`;
    switchPage('home');
  }

  function setSelectValue(selector, value) {
    const select = $(selector);
    if (!select) return;
    if (![...select.options].some(option => option.value === value || option.textContent === value)) {
      const option = document.createElement('option');
      option.textContent = value || 'Other';
      select.appendChild(option);
    }
    select.value = value;
  }

  async function loadAll() {
    const [itemsData, actionsData] = await Promise.all([api('/api/items'), api('/api/actions')]);
    DATA = itemsData.items;
    actions = actionsData.actions;
    renderAll();
    if (currentUser?.role === 'admin') await renderAdmin();
  }

  function renderAll() {
    renderHomeDeadlines();
    renderHomeUpdates();
    renderCourses();
    renderExplore();
    renderFaculty();
    renderGuides();
    renderTasks();
    updateTaskCount();
  }

  function switchPage(page) {
    const valid = ['home','explore','courses','people','guides','tasks','profile','admin'];
    if (!valid.includes(page)) return;
    if (page === 'admin' && currentUser?.role !== 'admin') return;
    $$('.page').forEach(p => p.classList.toggle('active', p.id === `page-${page}`));
    $$('[data-page]').forEach(b => b.classList.toggle('active', b.dataset.page === page));
    $('#crumb').textContent = ({home:'Overview',explore:'Explore information',courses:'My courses',people:'People & places',guides:'How-to guides',tasks:'My actions',profile:'My student profile',admin:'Manage information'})[page];
    window.scrollTo({top:0,behavior:'smooth'});
    if (page === 'tasks') renderTasks();
    if (page === 'admin') renderAdmin().catch(err => showToast(err.message));
  }

  function isSaved(itemId) { return actions.some(a => a.item.id === String(itemId)); }
  function actionFor(itemId) { return actions.find(a => a.item.id === String(itemId)); }

  async function addTask(item) {
    if (isSaved(item.id)) { showToast('Already in My Actions'); return; }
    try {
      await api('/api/actions', { method:'POST', body:JSON.stringify({itemId:item.id}) });
      const result = await api('/api/actions');
      actions = result.actions;
      renderTasks(); updateTaskCount(); renderExplore(); renderHomeDeadlines();
      showToast('Saved to My Actions');
    } catch (err) { showToast(err.message); }
  }

  function updateTaskCount() {
    const open = actions.filter(a => !a.done).length;
    $('#taskNavCount').textContent = open;
  }

  function openModal(title, kicker, body, buttons = []) {
    $('#modalTitle').textContent = title;
    $('#modalKicker').textContent = kicker;
    $('#modalBody').innerHTML = body;
    const area = $('#modalActions');
    area.innerHTML = '';
    buttons.forEach(spec => {
      const button = document.createElement('button');
      button.className = spec.className || 'secondary-btn';
      button.textContent = spec.label;
      button.type = 'button';
      button.addEventListener('click', spec.onClick);
      area.appendChild(button);
    });
    $('#modalBackdrop').classList.add('open');
  }

  function closeModal() { $('#modalBackdrop').classList.remove('open'); }
  $('#modalClose').addEventListener('click', closeModal);
  $('#modalBackdrop').addEventListener('click', event => { if (event.target === $('#modalBackdrop')) closeModal(); });
  document.addEventListener('keydown', event => { if (event.key === 'Escape') closeModal(); });

  function openInfo(item) {
    const steps = (item.steps || []).map((step, index) => `<div class="step"><div class="step-num">${index+1}</div><p>${escapeHTML(step)}</p></div>`).join('');
    const status = item.verified ? '<span class="status">✓ Confirmed</span>' : '<span class="status unconfirmed">Needs confirmation</span>';
    const body = `
      <div class="result-meta" style="margin-bottom:10px"><span>${escapeHTML(prettyType(item.type))}</span>${status}<span>Updated ${escapeHTML(item.updated)}</span></div>
      <p>${escapeHTML(item.description)}</p>
      ${steps ? `<div class="steps">${steps}</div>` : ''}
      ${item.detail ? `<div class="source-box"><strong>What to do next</strong><br>${escapeHTML(item.detail)}</div>` : ''}
      ${item.extra ? `<p>${escapeHTML(item.extra)}</p>` : ''}
      <div class="source-box"><strong>Source:</strong> ${escapeHTML(item.source)}<br><strong>Location:</strong> ${escapeHTML(item.where || 'Not specified')}<br><strong>Last updated:</strong> ${escapeHTML(item.updated)}</div>`;
    openModal(item.title, 'CAMPUS INFORMATION', body, [
      {label:isSaved(item.id) ? 'Already saved' : 'Save to My Actions',className:'primary-btn',onClick:()=>{closeModal();if(!isSaved(item.id))addTask(item)}},
      {label:'Report an issue',className:'secondary-btn',onClick:()=>{closeModal();openReport(item)}}
    ]);
  }

  function openReport(item) {
    const body = `<p>Tell us what seems wrong or outdated. Your report will be sent to the campus information team.</p>
      <form id="reportForm" class="form-grid">
        <div class="field full"><label>Information entry</label><input name="entry" value="${escapeHTML(item?.title || 'General campus information')}" readonly></div>
        <div class="field full"><label for="reportType">What's the issue?</label><select name="type" id="reportType"><option>Outdated information</option><option>Incorrect detail</option><option>Conflicting information</option><option>Missing information</option><option>Broken or unclear instructions</option></select></div>
        <div class="field full"><label for="reportNotes">Add a little context</label><textarea id="reportNotes" name="notes" placeholder="What should be checked?" required></textarea></div>
      </form>`;
    openModal('Report an information issue','HELP KEEP THIS ACCURATE',body,[
      {label:'Submit report',className:'primary-btn',onClick:async()=>{
        const form = $('#reportForm');
        const notes = form.elements.namedItem('notes').value.trim();
        if (!notes) { showToast('Add a little context first'); return; }
        try {
          await api('/api/reports',{method:'POST',body:JSON.stringify({itemId:item?.id || null,entry:form.elements.namedItem('entry').value,type:form.elements.namedItem('type').value,notes})});
          closeModal(); showToast('Report sent to the information team.');
        } catch (err) { showToast(err.message); }
      }},
      {label:'Cancel',className:'secondary-btn',onClick:closeModal}
    ]);
  }

  function resultCard(item) {
    const status = item.verified ? '<span class="status">✓ Confirmed</span>' : '<span class="status unconfirmed">Needs confirmation</span>';
    const saved = isSaved(item.id);
    return `<article class="result-card"><div class="result-symbol">${escapeHTML(item.icon)}</div><div class="result-content">
      <div class="result-meta"><span>${escapeHTML(prettyType(item.type))}</span>${status}<span>Updated ${escapeHTML(item.updated)}</span></div>
      <h3>${escapeHTML(item.title)}</h3><p>${escapeHTML(item.description)}</p>
      <div class="result-meta"><span>⌖ ${escapeHTML(item.where || 'Location not specified')}</span><span class="source-label">Source: ${escapeHTML(item.source)}</span></div>
      </div><div class="result-actions"><button class="save-btn ${saved?'saved':''}" data-save="${escapeHTML(item.id)}" title="Save to My Actions" aria-label="${saved?'Already saved':'Save to My Actions'}">${saved?'✓':'☆'}</button><button class="text-link" data-open="${escapeHTML(item.id)}">Open →</button></div></article>`;
  }

  function renderExplore() {
    const q = ($('#exploreSearch').value || '').trim().toLowerCase();
    const tokens = q.split(/\s+/).filter(Boolean);
    const rows = DATA.filter(item => (currentFilter === 'all' || item.type === currentFilter) && tokens.every(token => {
      const haystack = [item.title,item.description,item.course,item.code,item.where,item.source,item.type,item.detail,(item.steps || []).join(' '),item.extra].join(' ').toLowerCase();
      return haystack.includes(token);
    })).sort((a,b) => {
      const score = item => tokens.reduce((sum,token) => sum + (item.title.toLowerCase().includes(token) ? 10 : 0) + ((item.course+' '+item.code).toLowerCase().includes(token) ? 6 : 0) + ((item.where+' '+item.source).toLowerCase().includes(token) ? 3 : 0) + (item.description.toLowerCase().includes(token) ? 2 : 0),0);
      return score(b)-score(a) || new Date(b.updatedAt)-new Date(a.updatedAt);
    });
    $('#resultCount').textContent = `${rows.length} result${rows.length === 1 ? '' : 's'}`;
    $('#resultList').innerHTML = rows.length ? rows.map(resultCard).join('') : '<div class="task-empty"><strong>No matches yet</strong><br>Try a different keyword or choose another category.</div>';
  }

  function setFilters() { $$('#filters .filter-chip').forEach(button => button.classList.toggle('active', button.dataset.filter === currentFilter)); }
  $('#filters').addEventListener('click', event => {
    const button = event.target.closest('[data-filter]');
    if (!button) return;
    currentFilter = button.dataset.filter; setFilters(); renderExplore();
  });
  $('#exploreSearch').addEventListener('input', renderExplore);
  $('#clearSearch').addEventListener('click', () => { $('#exploreSearch').value = ''; renderExplore(); });
  $('#resultList').addEventListener('click', event => {
    const open = event.target.closest('[data-open]');
    const save = event.target.closest('[data-save]');
    if (open) { const item = DATA.find(entry => entry.id === open.dataset.open); if (item) openInfo(item); }
    if (save) { const item = DATA.find(entry => entry.id === save.dataset.save); if (item) addTask(item); }
  });

  function renderHomeDeadlines() {
    const rows = DATA.filter(item => item.type === 'deadline').slice(0,3);
    $('#homeDeadlines').innerHTML = rows.length ? rows.map((item,index) => `<div class="deadline-item">
      <div class="date-box"><b>${index === 0 ? 'DUE' : 'NEXT'}</b><small>CHECK</small></div>
      <div class="deadline-info"><strong>${escapeHTML(item.title)}</strong><small>${escapeHTML(item.course)} · ${escapeHTML(item.where)}</small></div>
      <div class="deadline-side">${escapeHTML(item.due || 'Review')}</div>
      <button class="save-btn ${isSaved(item.id)?'saved':''}" data-home-save="${escapeHTML(item.id)}" aria-label="Save deadline">${isSaved(item.id)?'✓':'☆'}</button>
    </div>`).join('') : '<div class="empty-inline">No upcoming deadlines have been added.</div>';
  }

  function renderHomeUpdates() {
    const rows = DATA.filter(item => item.type === 'announcements' || item.type === 'admin').slice(0,3);
    $('#homeUpdates').innerHTML = rows.length ? rows.map(item => `<div class="update-item"><div class="update-mark">${escapeHTML(item.icon)}</div><div class="update-copy"><strong>${escapeHTML(item.title)}</strong><p>${escapeHTML(item.description)}</p><div class="meta-line">${escapeHTML(item.source)} · Updated ${escapeHTML(item.updated)}</div></div></div>`).join('') : '<div class="empty-inline">New campus updates will appear here.</div>';
  }

  function renderCourses() {
    const map = new Map();
    DATA.filter(item => item.type === 'academic' && item.code && item.course).forEach(item => {
      const key = item.course.toLowerCase();
      if (!map.has(key)) map.set(key,{name:item.course,code:item.code || '',count:0,query:item.course});
      const course = map.get(key); course.count += 1; if (!course.code && item.code) course.code = item.code;
    });
    const courses = [...map.values()].sort((a,b) => a.name.localeCompare(b.name));
    const html = courses.map((course,index) => `<button class="course-card" data-course="${escapeHTML(course.query)}"><span class="course-code">${escapeHTML(course.code || 'CAMPUS')}</span><strong>${escapeHTML(course.name)}</strong><small>${course.count} information entr${course.count === 1 ? 'y' : 'ies'}</small></button>`).join('');
    $('#homeCourses').innerHTML = html || '<div class="empty-inline">Course information will appear here.</div>';
    $('#coursePageList').innerHTML = html || '<div class="empty-inline">No courses available yet.</div>';
  }

  function renderFaculty() {
    const q = ($('#peopleSearch').value || '').toLowerCase().trim();
    const people = DATA.filter(item => item.type === 'people' && [item.title,item.course,item.where,item.description,item.source].join(' ').toLowerCase().includes(q));
    const locations = DATA.filter(item => item.type === 'places' && [item.title,item.description,item.where,item.source].join(' ').toLowerCase().includes(q));
    $('#facultyGrid').innerHTML = people.length ? people.map(item => `<article class="faculty-card"><div class="faculty-avatar">${escapeHTML(initials(item.title.replace(/ ·.*/,'')))}</div><div class="faculty-details"><div class="result-meta"><span class="status ${item.verified?'':'unconfirmed'}">${item.verified?'Confirmed':'Needs confirmation'}</span></div><h3>${escapeHTML(item.title)}</h3><p>${escapeHTML(item.course)} · ${escapeHTML(item.extra || 'Check with the department office for availability.')}</p><div class="faculty-meta"><span>⌖ ${escapeHTML(item.where)}</span><span>Source: ${escapeHTML(item.source)}</span></div><button class="text-link" data-person-open="${escapeHTML(item.id)}">View details →</button></div></article>`).join('') : '<div class="task-empty">No matching people entries.</div>';
    $('#locationGrid').innerHTML = locations.length ? locations.map(item => `<article class="faculty-card"><div class="faculty-avatar">⌖</div><div class="faculty-details"><div class="result-meta"><span class="status ${item.verified?'':'unconfirmed'}">${item.verified?'Confirmed':'Needs confirmation'}</span></div><h3>${escapeHTML(item.title)}</h3><p>${escapeHTML(item.description)}</p><div class="faculty-meta"><span>⌖ ${escapeHTML(item.where)}</span><span>Source: ${escapeHTML(item.source)}</span></div><button class="text-link" data-person-open="${escapeHTML(item.id)}">View directions →</button></div></article>`).join('') : '<div class="task-empty">No matching campus locations.</div>';
  }
  $('#peopleSearch').addEventListener('input', renderFaculty);
  ['#facultyGrid','#locationGrid'].forEach(selector => $(selector).addEventListener('click', event => {
    const button = event.target.closest('[data-person-open]');
    if (button) { const item = DATA.find(entry => entry.id === button.dataset.personOpen); if (item) openInfo(item); }
  }));

  const GUIDES = [
    {icon:'▣',tone:'tone-gold',title:'Bonafide certificate',desc:'Understand the request, supporting documents and collection steps.',tag:'Academic section',search:'bonafide'},
    {icon:'₹',tone:'tone-green',title:'Fee payment issue',desc:'What to keep ready and where to route a payment query.',tag:'Accounts office',search:'fee'},
    {icon:'▤',tone:'tone-blue',title:'Project submission',desc:'A checklist for files, format, portal upload and confirmation.',tag:'Course faculty',search:'project'},
    {icon:'♙',tone:'tone-purple',title:'Contact the right office',desc:'Choose a starting point for academic, accounts or department queries.',tag:'Campus support',search:'office'}
  ];
  function renderGuides() {
    $('#guideGrid').innerHTML = GUIDES.map(guide => `<article class="guide-card"><div class="quick-icon ${guide.tone}">${guide.icon}</div><h3>${escapeHTML(guide.title)}</h3><p>${escapeHTML(guide.desc)}</p><div class="result-meta" style="margin-bottom:11px">${escapeHTML(guide.tag)}</div><button data-guide="${escapeHTML(guide.search)}">View steps →</button></article>`).join('');
  }
  $('#guideGrid').addEventListener('click', event => {
    const button = event.target.closest('[data-guide]'); if (!button) return;
    const q = button.dataset.guide;
    const item = DATA.find(entry => (entry.title + ' ' + entry.description + ' ' + entry.course).toLowerCase().includes(q));
    if (item) openInfo(item); else { doSearch(q); }
  });

  function renderTasks() {
    const rows = actions.filter(action => taskFilter === 'all' || (taskFilter === 'open' ? !action.done : action.done));
    $$('[data-taskfilter]').forEach(button => button.classList.toggle('active', button.dataset.taskfilter === taskFilter));
    $('#taskList').innerHTML = rows.length ? rows.map(action => `<div class="task-item ${action.done?'done':''}">
      <input class="task-check" type="checkbox" data-action="${escapeHTML(action.actionId)}" ${action.done?'checked':''} aria-label="Mark task complete">
      <div class="task-text"><strong>${escapeHTML(action.item.title)}</strong><small>${escapeHTML(action.item.course)} · ${escapeHTML(action.item.source)}</small></div>
      <button class="danger-btn" data-remove="${escapeHTML(action.actionId)}">Remove</button>
    </div>`).join('') : '<div class="task-empty"><strong style="display:block;color:var(--ink);margin-bottom:5px">Nothing here just yet</strong>Save a useful information card and it will appear here.</div>';
  }
  $('#taskList').addEventListener('change', async event => {
    const checkbox = event.target.closest('[data-action]'); if (!checkbox) return;
    try {
      await api(`/api/actions/${checkbox.dataset.action}`,{method:'PATCH',body:JSON.stringify({completed:checkbox.checked})});
      actions = (await api('/api/actions')).actions; renderTasks(); updateTaskCount();
      showToast(checkbox.checked ? 'Marked as complete' : 'Moved back to To do');
    } catch (err) { showToast(err.message); }
  });
  $('#taskList').addEventListener('click', async event => {
    const button = event.target.closest('[data-remove]'); if (!button) return;
    try {
      await api(`/api/actions/${button.dataset.remove}`,{method:'DELETE'});
      actions = (await api('/api/actions')).actions; renderTasks(); renderExplore(); renderHomeDeadlines(); updateTaskCount();
      showToast('Removed from My Actions');
    } catch (err) { showToast(err.message); }
  });
  $$('[data-taskfilter]').forEach(button => button.addEventListener('click', () => { taskFilter = button.dataset.taskfilter; renderTasks(); }));
  $('#clearDone').addEventListener('click', async () => {
    try {
      await api('/api/actions/completed/all',{method:'DELETE'});
      actions = (await api('/api/actions')).actions; renderTasks(); renderExplore(); renderHomeDeadlines(); updateTaskCount();
      showToast('Completed actions cleared');
    } catch (err) { showToast(err.message); }
  });

  function doSearch(value) {
    switchPage('explore'); $('#exploreSearch').value = value || ''; currentFilter = 'all'; setFilters(); renderExplore();
  }
  $('#homeSearchBtn').addEventListener('click', () => doSearch($('#homeSearch').value));
  $('#homeSearch').addEventListener('keydown', event => { if (event.key === 'Enter') doSearch(event.target.value); });
  document.addEventListener('click', event => {
    const quick = event.target.closest('[data-go]');
    if (quick) {
      const destination = quick.dataset.go;
      if (destination === 'explore' && quick.dataset.query) doSearch(quick.dataset.query);
      else switchPage(destination);
    }
    const course = event.target.closest('[data-course]');
    if (course) doSearch(course.dataset.course);
    const homeSave = event.target.closest('[data-home-save]');
    if (homeSave) {
      const item = DATA.find(entry => entry.id === homeSave.dataset.homeSave);
      if (item) addTask(item);
    }
  });

  $('#reportFromSide').addEventListener('click', () => openReport());
  $('#reportFromExplore').addEventListener('click', () => openReport());
  $('#notificationBtn').addEventListener('click', () => {
    const updates = DATA.filter(item => item.type === 'announcements').slice(0,3);
    const body = updates.length ? updates.map(item => `<div class="update-item"><div class="update-mark">${escapeHTML(item.icon)}</div><div class="update-copy"><strong>${escapeHTML(item.title)}</strong><p>${escapeHTML(item.description)}</p><div class="meta-line">${escapeHTML(item.source)} · Updated ${escapeHTML(item.updated)}</div></div></div>`).join('') : '<p>You are all caught up. New campus updates will appear here.</p>';
    openModal('Campus updates','RECENT INFORMATION',body,[{label:'Explore information',className:'primary-btn',onClick:()=>{closeModal();switchPage('explore')}}]);
  });

  $('#saveProfile').addEventListener('click', async () => {
    const profile = {name:$('#profileName').value.trim(),year:$('#profileYear').value,department:$('#profileDept').value,section:$('#profileSection').value};
    try {
      const result = await api('/api/profile',{method:'PUT',body:JSON.stringify(profile)});
      await enterApp(result.user); showToast('Profile updated across your devices');
    } catch (err) { showToast(err.message); }
  });

  async function renderAdmin() {
    if (currentUser?.role !== 'admin') return;
    const [reportData,itemData] = await Promise.all([api('/api/admin/reports'),api('/api/admin/items')]);
    const openCount = reportData.reports.filter(report => report.status === 'open').length;
    $('#reportCount').textContent = `${openCount} open`;
    $('#adminReports').innerHTML = reportData.reports.length ? reportData.reports.map(report => `<article class="admin-row">
      <div class="result-meta"><span class="status ${report.status==='resolved'?'':'unconfirmed'}">${escapeHTML(report.status)}</span><span>${escapeHTML(new Date(report.createdAt).toLocaleString())}</span></div>
      <strong>${escapeHTML(report.entry)}</strong><p>${escapeHTML(report.type)} — ${escapeHTML(report.notes)}</p>
      <small>Submitted by ${escapeHTML(report.reporter)} · ${escapeHTML(report.email)}</small>
      <div class="admin-actions">${report.status !== 'reviewing' ? `<button class="secondary-btn" data-report-status="reviewing" data-report-id="${escapeHTML(report.id)}">Mark reviewing</button>` : ''}${report.status !== 'resolved' ? `<button class="primary-btn" data-report-status="resolved" data-report-id="${escapeHTML(report.id)}">Resolve</button>` : ''}<button class="secondary-btn" data-report-status="dismissed" data-report-id="${escapeHTML(report.id)}">Dismiss</button></div>
    </article>`).join('') : '<div class="empty-inline">No reports have been submitted.</div>';
    const unverified = itemData.items.filter(item => !item.verified);
    $('#adminItems').innerHTML = unverified.length ? unverified.map(item => `<article class="admin-row">
      <div class="result-meta"><span>${escapeHTML(prettyType(item.type))}</span><span>Source: ${escapeHTML(item.source)}</span></div>
      <strong>${escapeHTML(item.title)}</strong><p>${escapeHTML(item.description)}</p>
      <div class="admin-actions"><button class="primary-btn" data-verify="${escapeHTML(item.id)}">Confirm information</button><button class="secondary-btn" data-admin-open="${escapeHTML(item.id)}">View entry</button></div>
    </article>`).join('') : '<div class="empty-inline">All published entries have been reviewed.</div>';
    $('#adminContent').innerHTML = itemData.items.length ? itemData.items.map(item => `<article class="admin-row"><div class="result-meta"><span>${escapeHTML(prettyType(item.type))}</span><span class="status ${item.verified?'':'unconfirmed'}">${item.verified?'Confirmed':'Needs confirmation'}</span></div><strong>${escapeHTML(item.title)}</strong><p>${escapeHTML(item.description)}</p><small>Source: ${escapeHTML(item.source)} · Updated ${escapeHTML(item.updated)}</small><div class="admin-actions"><button class="secondary-btn" data-edit-item="${escapeHTML(item.id)}">Edit</button><button class="danger-btn" data-archive-item="${escapeHTML(item.id)}">Archive</button></div></article>`).join('') : '<div class="empty-inline">No published information entries.</div>';
  }

  $('#adminReports').addEventListener('click', async event => {
    const button = event.target.closest('[data-report-status]'); if (!button) return;
    try { await api(`/api/admin/reports/${button.dataset.reportId}`,{method:'PATCH',body:JSON.stringify({status:button.dataset.reportStatus})}); await renderAdmin(); showToast('Report status updated'); }
    catch (err) { showToast(err.message); }
  });
  $('#adminItems').addEventListener('click', async event => {
    const verify = event.target.closest('[data-verify]');
    const open = event.target.closest('[data-admin-open]');
    if (verify) {
      try {
        await api(`/api/admin/items/${verify.dataset.verify}/verify`,{method:'PATCH',body:JSON.stringify({verified:true})});
        DATA = (await api('/api/items')).items; renderAll(); await renderAdmin(); showToast('Information marked as confirmed');
      } catch (err) { showToast(err.message); }
    }
    if (open) { const item = DATA.find(entry => entry.id === open.dataset.adminOpen); if (item) openInfo(item); }
  });
  function openEditItem(item) {
    const body = `<form id="editItemForm" class="form-grid">
      <div class="field"><label>Category</label><select name="type">${['academic','deadline','people','places','admin','announcements'].map(type => `<option value="${type}" ${item.type===type?'selected':''}>${prettyType(type)}</option>`).join('')}</select></div>
      <div class="field"><label>Confirmation status</label><select name="verified"><option value="false" ${item.verified?'':'selected'}>Needs confirmation</option><option value="true" ${item.verified?'selected':''}>Confirmed</option></select></div>
      <div class="field full"><label>Title</label><input name="title" required maxlength="180" value="${escapeHTML(item.title)}"></div>
      <div class="field"><label>Course / area</label><input name="course" maxlength="120" value="${escapeHTML(item.course)}"></div>
      <div class="field"><label>Course code</label><input name="code" maxlength="40" value="${escapeHTML(item.code)}"></div>
      <div class="field"><label>Location</label><input name="location" maxlength="180" value="${escapeHTML(item.where)}"></div>
      <div class="field"><label>Source / responsible office</label><input name="source" required maxlength="180" value="${escapeHTML(item.source)}"></div>
      <div class="field"><label>Due / timing note</label><input name="due" maxlength="80" value="${escapeHTML(item.due)}"></div>
      <div class="field full"><label>Short description</label><textarea name="description" required maxlength="1200">${escapeHTML(item.description)}</textarea></div>
      <div class="field full"><label>Details / next step</label><textarea name="detail" maxlength="2000">${escapeHTML(item.detail)}</textarea></div>
      <div class="field full"><label>Steps (one per line)</label><textarea name="steps">${escapeHTML((item.steps||[]).join('\n'))}</textarea></div>
      <div class="field full"><label>Additional note</label><textarea name="extra" maxlength="1000">${escapeHTML(item.extra)}</textarea></div>
    </form>`;
    openModal('Edit campus information','UPDATE THE SHARED KNOWLEDGE BASE',body,[
      {label:'Save changes',className:'primary-btn',onClick:async()=>{
        const form = $('#editItemForm');
        const data = Object.fromEntries(new FormData(form).entries());
        data.verified = data.verified === 'true';
        data.steps = String(data.steps||'').split('\n').map(step=>step.trim()).filter(Boolean);
        try {
          await api(`/api/admin/items/${item.id}`,{method:'PUT',body:JSON.stringify(data)});
          closeModal(); DATA = (await api('/api/items')).items; renderAll(); await renderAdmin(); showToast('Campus information updated');
        } catch (err) { showToast(err.message); }
      }},
      {label:'Cancel',className:'secondary-btn',onClick:closeModal}
    ]);
  }

  $('#adminContent').addEventListener('click', async event => {
    const edit = event.target.closest('[data-edit-item]');
    const archive = event.target.closest('[data-archive-item]');
    if (edit) { const item = DATA.find(entry=>entry.id===edit.dataset.editItem); if (item) openEditItem(item); }
    if (archive) {
      if (!window.confirm('Archive this campus information entry? It will no longer appear in student search.')) return;
      try {
        await api(`/api/admin/items/${archive.dataset.archiveItem}`,{method:'DELETE'});
        DATA = (await api('/api/items')).items; actions = (await api('/api/actions')).actions; renderAll(); await renderAdmin(); showToast('Information entry archived');
      } catch (err) { showToast(err.message); }
    }
  });

  $('#newItemForm').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form).entries());
    data.steps = String(data.steps || '').split('\n').map(step => step.trim()).filter(Boolean);
    try {
      await api('/api/admin/items',{method:'POST',body:JSON.stringify(data)});
      form.reset(); DATA = (await api('/api/items')).items; renderAll(); await renderAdmin();
      showToast('Information published for all students');
    } catch (err) { showToast(err.message); }
  });

  $$('#authForm').forEach(form => form.addEventListener('submit', async event => {
    event.preventDefault();
    const register = authMode === 'register';
    const payload = {email:$('#authEmail').value.trim(),password:$('#authPassword').value};
    if (register) Object.assign(payload,{name:$('#authName').value.trim(),year:$('#authYear').value,department:$('#authDept').value,section:$('#authSection').value});
    const button = $('#authSubmit'); button.disabled = true; button.textContent = register ? 'Creating account…' : 'Signing in…';
    try {
      const result = await api(register ? '/api/auth/register' : '/api/auth/login',{method:'POST',body:JSON.stringify(payload)});
      await enterApp(result.user);
    } catch (err) {
      showToast(err.message);
    } finally {
      button.disabled = false; button.textContent = register ? 'Create my account →' : 'Sign in to CampusHub →';
    }
  }));
  $('#loginTab').addEventListener('click', () => showAuth('login'));
  $('#registerTab').addEventListener('click', () => showAuth('register'));
  $('#signoutBtn').addEventListener('click', async () => {
    try { await api('/api/auth/logout',{method:'POST',body:JSON.stringify({})}); } catch {}
    currentUser = null; DATA = []; actions = []; showAuth('login');
  });
  $$('[data-page]').forEach(button => button.addEventListener('click', () => switchPage(button.dataset.page)));

  (async function boot() {
    try {
      const sessionData = await api('/api/auth/me');
      if (sessionData.user) await enterApp(sessionData.user);
      else showAuth('login');
    } catch (err) {
      showAuth('login');
      showToast(err.message || 'Could not connect to CampusHub. Refresh to try again.');
    }
  })();
})();
