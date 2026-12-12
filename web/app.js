const $ = (id) => document.getElementById(id);
const esc = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const shapes = {
  vault: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  pass: 'M3 5h18v5a2 2 0 0 0 0 4v5H3v-5a2 2 0 0 0 0-4zM15 5v3m0 3v2m0 3v3',
  lab: 'M5 4l14 8-14 8z',
  audit: 'M3 12a9 9 0 1 1 3 6.7M3 5v7h6M12 7v5l3 2',
  plus: 'M12 4v16M4 12h16',
  import: 'M12 15V3m-5 5 5-5 5 5M4 14v6h16v-6',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  lock: 'M6 10h12v10H6zM8 10V7a4 4 0 0 1 8 0v3',
  check: 'M4 12l5 5L20 6',
  x: 'M6 6l12 12m0-12L6 18',
  network: 'M9 3h6v6H9zM3 15h6v6H3zM15 15h6v6h-6zM12 9v3m-6 3v-3h12v3',
  file: 'M5 3h10l4 4v14H5zM14 3v5h5M8 12h8M8 16h5',
  plug: 'M6 8h12v4a6 6 0 0 1-12 0zM9 8V3m6 5V3m-3 15v3',
  shield: 'M12 2 3 6v6q0 6 9 10 9-4 9-10V6zM8 12l3 3 5-6',
};
const icon = (k) =>
  `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${shapes[k]}"/></svg>`;
const labels = { vault: 'Vault', pass: 'Guest passes', lab: 'Recruiter sandbox', audit: 'Audit log' };
const names = {
  commits: 'Commits',
  share: 'Author share',
  start: 'Started',
  end: 'Last active',
  challenge: 'Engineering pattern',
  architecture: 'Architecture',
  documentation: 'Documentation',
  stack: 'Stack',
};
const month = (s) =>
  new Date(s + 'T12:00:00Z').toLocaleDateString('en-US', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
const time = (s) =>
  new Date(s).toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
const jobs = [
  'Looking for an agent engineer with TypeScript, MCP, Redis and Kubernetes.',
  'Privacy tooling team looking for Python, FastAPI, Docker and PostgreSQL.',
  'Backend role: Go, MCP, SQLite and Kafka.',
];
// Illustrative demo copy, kept separate from Git evidence and guest data.
const demoOutcomes = new Map([
  ['demo-orbit', 'Multi-agent routing and compliance checks for automated client onboarding workflows.'],
  ['demo-veil', 'Local PII redaction and auto-classification pipeline for client document packs.'],
  ['demo-port', 'Scoped read-only MCP bridge connecting internal data sources to AI agents with audit logging.'],
]);
const demoOutcome = (c) => (c.demo ? demoOutcomes.get(c.id) : undefined);
let state,
  page = 'vault',
  filter = 'all',
  token = '',
  job = jobs[0],
  selectedJob = 0,
  trace = [],
  output = null,
  running = false,
  noticeTimer;
function notify(message) {
  clearTimeout(noticeTimer);
  $('notice').hidden = false;
  $('notice').textContent = message;
  noticeTimer = setTimeout(() => ($('notice').hidden = true), 4200);
}
async function api(path, data) {
  const res = await fetch('/api/' + path, {
    method: data ? 'POST' : 'GET',
    headers: { 'X-Pocket-UI': '1', 'Content-Type': 'application/json' },
    body: data ? JSON.stringify(data) : undefined,
  });
  const result = await res.json();
  if (!res.ok) throw Error(result.error || 'Local vault unavailable');
  return result;
}
async function load() {
  state = await api('vault');
}
const badge = (c) =>
  c.badge === 'verified_git'
    ? `<span class="badge verified">${icon('shield')}Verified via Git</span>`
    : '<span class="badge manual">Manually Edited</span>';
const tags = (values) =>
  `<div class="tags">${values.map((v) => `<span class="tag">${esc(v)}</span>`).join('')}</div>`;
const btn = (id, text, cls = '', ico = '') =>
  `<button class="${cls}" data-action="${id}">${ico ? icon(ico) : ''}${esc(text)}</button>`;
const head = (title, sub, buttons = '') =>
  `<div class="head"><div><h1>${title}</h1><p class="sub">${sub}</p></div><div class="actions">${buttons}</div></div>`;
const art = `<svg class="art" viewBox="0 0 500 250" fill="none" aria-hidden="true">
<defs><pattern id="grid" width="48" height="24" patternUnits="userSpaceOnUse"><path d="m0 0 48 24M48 0 0 24" stroke="#60a5fa" opacity=".23"/></pattern><linearGradient id="fade"><stop stop-color="white" stop-opacity="0"/><stop offset=".4" stop-color="white"/></linearGradient><mask id="fadeMask"><rect width="500" height="250" fill="url(#fade)"/></mask></defs>
<rect width="500" height="250" fill="url(#grid)" mask="url(#fadeMask)"/>
<path d="m110 163 158-82 144 66-160 82z" fill="#020617" opacity=".65"/>
<g stroke-linejoin="round" stroke-width="1.6">
<path d="M138 133v12l124 63 132-69v-12" fill="#3558a8" stroke="#93c5fd"/>
<path d="m138 133 130-66 126 60-132 69z" fill="#1e3a8a" stroke="#93c5fd"/>
<path d="M138 105v12l124 63 132-69V99" fill="#4f46e5" stroke="#a5b4fc"/>
<path d="m138 105 130-66 126 60-132 69z" fill="#3730a3" stroke="#a5b4fc"/>
<path d="M138 76v12l124 63 132-69V70" fill="#60a5fa" stroke="#bfdbfe"/>
<path d="m138 76 130-66 126 60-132 69z" fill="#dbeafe" stroke="#eff6ff"/>
<path d="m173 75 36-18 25 13-36 18z" fill="#1d4ed8"/>
<path d="m224 50 42-22m-31 28 21-11m-33 55 60-31m-48 37 39-20" stroke="#3b82f6" stroke-width="5" stroke-linecap="round"/>
<path d="m324 88 45 15v35q0 31-45 54-45-23-45-54v-35z" fill="#0f172a" stroke="#7dd3fc" stroke-width="3"/><path d="m302 136 15 15 29-33" stroke="#7dd3fc" stroke-width="8" stroke-linecap="round"/>
</g><path d="M103 76h20m-10-10v20M409 153h21m-10-11v21M400 36h12m-6-6v12" stroke="#7dd3fc" stroke-width="2"/></svg>`;
function card(c, i) {
  const f = c.facts;
  const outcome = demoOutcome(c);
  return `<article class="card">
 <div class="between"><div class="tile v${i % 3}">${icon(['network', 'file', 'plug'][i % 3])}</div>${badge(c)}</div>
 <div><h3>${esc(c.title)}</h3><div class="small smallrow">${month(f.start)} – ${month(f.end)} · ${c.demo ? 'Demo sample' : 'Local scan'}</div></div>
 ${outcome ? `<p class="card-outcome">${esc(outcome)}</p>` : ''}
 ${tags(f.stack)}
 <div class="metrics"><div class="metric"><small>Commits</small><b>${f.commits}</b></div><div class="metric"><small>Author share</small><b>${f.share === null ? 'N/A' : f.share + '%'}</b></div></div>
 <footer class="between"><span class="small smallrow">${icon('lock')}NDA protected${c.hidden.length ? ' · ' + c.hidden.length + ' hidden' : ''}</span>
 <button class="plain" data-card="${c.id}">View proof ${icon('arrow')}</button></footer></article>`;
}
function vault() {
  const visible = state.cards.filter(
    (c) => filter === 'all' || (filter === 'demo' && c.demo) || (filter === 'local' && !c.demo),
  );
  return (
    head(
      'Experience vault',
      'Prove private NDA work for freelancers &amp; contractors to client and hiring agents over MCP — scanned locally from Git, zero source code uploaded.',
      (state.publicDemo ? '' : btn('import', 'Import scan', '', 'import')) +
        btn('new', 'New guest pass', 'ink', 'plus'),
    ) +
    `<section class="hero"><div class="intro"><div class="eyebrow">${icon('lab')}Interactive demo</div>
 <h2>See what a recruiter sees.</h2><p>Give a recruiter agent access to two sample projects. Watch it check role fit over MCP while private details stay off limits.</p>
 ${btn('demo', 'Run recruiter demo', 'sky', 'lab')}
 <ol class="judge-steps" aria-label="Judge walkthrough">
   <li>Run recruiter demo</li>
   <li>Click Test NDA leak attempt, then check Audit log</li>
   <li>Open View proof and edit a metric to test the SHA-256 tamper check</li>
 </ol></div>${art}</section>
 ${state.publicDemo ? '<p class="sample-notice">Synthetic projects only. Use sample data, not private information.</p>' : ''}
 <div class="between section"><h2>Experience cards <span class="muted"> · ${visible.length}</span></h2>
 <div class="switch" ${state.publicDemo ? 'hidden' : ''}>${(state.publicDemo
   ? []
   : [
       ['all', 'All projects'],
       ['demo', 'Demo'],
       ['local', 'Local scans'],
     ]
 )
   .map(([k, v]) => `<button data-filter="${k}" class="${filter === k ? 'active' : ''}">${v}</button>`)
   .join('')}</div></div>
 ${visible.length ? `<div class="cards">${visible.map(card).join('')}</div>` : `<div class="panel empty"><h3>No local scans yet</h3>${btn('import', 'Import a repository')}</div>`}
 <p class="foot">Demo cards use illustrative Git metrics. Local scans verify metadata against a saved snapshot, not authorship or identity.</p>`
  );
}
function passes() {
  return (
    head(
      'Guest passes',
      'Projects are opt-in. Each bearer pass expires automatically.',
      btn('new', 'New guest pass', 'ink', 'plus'),
    ) +
    `<section class="panel"><h2>Issued passes</h2>${
      state.passes.length
        ? state.passes
            .map((p) => {
              const active = !p.revoked && p.expires > Date.now();
              return `<div class="item"><div class="between"><div><div class="inline"><b>${esc(p.label)}</b><span class="badge ${active ? '' : 'off'}">${p.revoked ? 'Revoked' : active ? 'Active' : 'Expired'}</span></div>
  <p class="spaced">${active ? 'Expires' : 'Expiry'} ${time(p.expires)} · Strict NDA</p></div>
  ${active ? `<button class="danger" data-revoke="${p.id}">Revoke</button>` : ''}</div>
  ${tags(state.cards.filter((c) => p.projects.includes(c.id)).map((c) => c.title))}</div>`;
            })
            .join('')
        : '<div class="empty"><p>Nothing shared. Create a pass to give a recruiter access.</p></div>'
    }</section>`
  );
}
function auditRows(events) {
  return events.length
    ? events
        .map(
          (e) => `<div class="audit ${e.status === 'allowed' ? '' : 'warn'}">
 <span class="small">${time(e.time)}</span><b>${esc(e.label)}</b><code>${esc(e.tool)}</code><span class="summary">${esc(e.summary)}</span>
 <div><span class="badge ${e.status === 'allowed' ? '' : 'blocked'}">${esc(e.status)}</span></div></div>`,
        )
        .join('')
    : '<div class="empty"><p>No queries yet. Run the demo to see live requests here.</p></div>';
}
function audit() {
  return `<section class="panel"><div class="between"><h3><i class="live"></i>Live audit log</h3><small>Local time</small></div><div id="events">${auditRows(state.events.slice(0, page === 'lab' ? 6 : 200))}</div></section>`;
}
function lab() {
  return (
    head(
      'Recruiter sandbox',
      state.publicDemo
        ? 'Session-only MCP demo. Use a fictional role and no personal data.'
        : 'A deterministic agent calls the local MCP server. No paid key required.',
      btn('demo', 'Use demo pass & run', 'ink', 'lab'),
    ) +
    `<div class="split"><section class="panel stack">
 <h2>Role brief</h2><label>Guest MCP pass<input id="token" type="password" autocomplete="off"  ${state.publicDemo ? 'readonly placeholder="Generated for this browser"' : 'placeholder="Paste a guest pass"'}></label>
 <label>Role preset<select id="role">${['Agent engineer', 'Privacy engineer', 'Backend engineer'].map((role, i) => `<option value="${i}" ${i === selectedJob ? 'selected' : ''}>${role}</option>`).join('')}</select></label>
 <label>Job description<textarea id="job" rows="5" maxlength="8000">${esc(job)}</textarea></label>
 ${btn('run', 'Run recruiter agent', 'ink wide', 'lab')}${btn('nda', 'Test NDA leak attempt', 'danger wide', 'shield')}
 <p class="small">Without a pass, the demo issues a one-hour pass for the first two samples only. No local scans included.</p></section>
 <section class="panel stack"><h2>Agent trace</h2><div id="trace" class="stack"></div></section></div>
 <div class="section">${audit()}</div>`
  );
}
function updateTrace() {
  if (!$('trace')) return;
  $('trace').innerHTML =
    trace
      .map(
        (x, i) =>
          `<details class="trace"><summary>${i + 1}. ${esc(x.name)} <span>${esc(x.data.status)}</span></summary><pre>${esc(JSON.stringify(x.data, null, 2))}</pre></details>`,
      )
      .join('') +
    (running
      ? '<p>Querying scoped evidence…</p>'
      : output
        ? output.status === 'allowed'
          ? `<div class="outcome"><div class="eyebrow">Evidence coverage</div><h2>${output.coverage === null ? 'Not scored' : output.coverage + '%'}</h2>
 <p>${esc(output.summary)}</p>${output.citations.map((x) => `<p><b>${esc(x.skill)}</b> · ${x.projects.map((c) => esc(c.title) + (c.demo ? ' (demo)' : '')).join(', ')}</p>`).join('')}
 <p><b>Not evidenced:</b> ${esc(output.gaps.join(', ') || 'No recognized gaps')}</p><small>${esc(output.limitations)}</small>${output.interview ? `<p>Suggested question: ${esc(output.interview)}</p>` : ''}</div>`
          : `<div class="outcome warning"><h3>${output.status === 'blocked_nda' ? 'Blocked by NDA' : 'Access denied'}</h3><p>${esc(output.message)}</p></div>`
        : '<div class="empty"><h3>Ready to run</h3><p>Calls, responses and the final assessment will appear here. Expand any step for its JSON.</p></div>');
  document
    .querySelectorAll('[data-action="demo"],[data-action="run"],[data-action="nda"]')
    .forEach((b) => (b.disabled = running));
}
function render() {
  document.querySelector('.local').classList.toggle('public-demo', state.publicDemo);
  document.querySelector('.local').innerHTML =
    '<i></i>' + (state.publicDemo ? 'Public demo' : 'Local vault');
  $('nav').innerHTML = Object.entries(labels)
    .map(
      ([key, title]) =>
        `<button class="plain nav ${key === page ? 'active' : ''}" data-page="${key}">${icon(key)}${title}</button>`,
    )
    .join('');
  $('workspace').innerHTML =
    page === 'vault'
      ? vault()
      : page === 'pass'
        ? passes()
        : page === 'lab'
          ? lab()
          : head('Audit log', 'Recent tool activity. Raw prompts and pass values are not retained.') +
            audit();
  if (page === 'lab') {
    $('token').value = token;
    updateTrace();
  }
}
function go(next) {
  page = next;
  render();
  window.scrollTo(0, 0);
}
function modal(title, body) {
  $('modalBody').innerHTML =
    `<div class="title"><h2>${esc(title)}</h2><button data-action="close" aria-label="Close" class="x">${icon('x')}</button></div>${body}<p class="error" id="modalError"></p>`;
  if (!$('modal').open) $('modal').showModal();
}
function newPass() {
  modal(
    'New guest pass',
    `<form class="stack" id="newpass"><label>Recipient label<input name="label" required maxlength="60" ${state.sharedDemo ? 'readonly value="Demo reviewer ' + (state.passes.length + 1) + '"' : 'placeholder="Hiring team"'}></label>
 <label>Expires after<select name="hours"><option value="1">1 hour</option>${state.publicDemo ? '' : '<option value="24" selected>24 hours</option><option value="48">48 hours</option>'}</select></label>
 <div><span class="darkLabel">Allowed projects</span>${state.cards.map((c) => `<label class="check"><input type="checkbox" name="project" value="${c.id}">${esc(c.title)} ${c.demo ? '(demo)' : ''}</label>`).join('')}</div>
 <p class="noticeBox">Strict NDA · No source code, identity, secrets or other projects. ${state.publicDemo ? 'Use a fictional label. Passes work in this browser session only.' : 'Share a pass only with the intended recipient.'}</p>
 <button class="ink">Create guest pass</button></form>`,
  );
}
function edit(c) {
  const f = c.facts;
  const outcome = demoOutcome(c);
  modal(
    c.title,
    `<form class="stack" id="edit" data-id="${c.id}"><div class="inline">${badge(c)}<small>${c.demo ? 'Synthetic sample' : 'Local scan'}</small></div>
 ${outcome ? `<section class="proof-outcome" aria-label="Sample project outcome"><p class="darkLabel">Sample project outcome</p><p>${esc(outcome)}</p><small>Illustrative description, not Git-verified.</small></section>` : ''}
 <div>${tags([...f.architecture, ...f.documentation])}</div>
 <div class="two">${['commits', 'share', 'start', 'end'].map((k) => `<label>${names[k]}${c.changed.includes(k) ? ' · Edited' : ''}<input name="${k}" type="${['start', 'end'].includes(k) ? 'date' : 'number'}" value="${esc(f[k])}" ${k === 'share' ? 'step="0.1" min="0" max="100"' : 'required'}></label>`).join('')}</div>
 <label>Engineering pattern (inferred)<select name="challenge">${state.claims.map((a) => `<option ${a === f.challenge ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select></label>
 <div><span class="darkLabel">Hide from guests</span><div class="two">${Object.keys(names)
   .map(
     (k) =>
       `<label class="check"><input type="checkbox" name="hide" value="${k}" ${c.hidden.includes(k) ? 'checked' : ''}>${names[k]}</label>`,
   )
   .join('')}</div></div>
 <small class="break">Snapshot SHA-256<br>${esc(c.fingerprint)}</small>
 <p>Hiding fields preserves the badge. Editing values marks this card as manually edited and excludes it from fit scoring.</p>
 <div class="actions"><button class="ink">Save changes</button><button type="button" data-restore="${c.id}">Restore snapshot</button></div></form>`,
  );
}

let seq = 0;
async function rpc(method, params, pass) {
  const res = await fetch('/mcp', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + pass,
      Accept: 'application/json, text/event-stream',
      'Content-Type': 'application/json',
      'MCP-Protocol-Version': '2025-06-18',
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      ...(method.startsWith('notifications/') ? {} : { id: ++seq }),
      method,
      params,
    }),
  });
  if (res.status === 202) return;
  const d = await res.json();
  if (!res.ok || d.error) throw Error(d.message || 'Check your pass or job description.');
  return d.result;
}
async function refreshAudit() {
  state.events = await api('audit');
  if ($('events')) $('events').innerHTML = auditRows(state.events.slice(0, page === 'lab' ? 6 : 200));
}
async function run(mode) {
  if (running) return;
  running = true;
  output = null;
  trace = [];
  if (mode === 'demo') {
    selectedJob = 0;
    job = jobs[0];
    token = '';
    go('lab');
  }
  updateTrace();
  try {
    if (!token) {
      const demo = await api('passes', {
        label: 'Demo recruiter',
        hours: 1,
        projects: ['demo-orbit', 'demo-veil'],
      });
      token = demo.token;
      if ($('token')) $('token').value = token;
      await load();
    }
    const pass = token;
    const tool = async (name, args = {}) => {
      const result = await rpc('tools/call', { name, arguments: args }, pass);
      const data = result.structuredContent;
      if (!data) throw Error('The tool requires a valid request.');
      trace.push({ name, data });
      updateTrace();
      await refreshAudit();
      return data;
    };
    await rpc(
      'initialize',
      {
        protocolVersion: '2025-06-18',
        capabilities: {},
        clientInfo: { name: 'pocket-proof-recruiter', version: '0.1.0' },
      },
      pass,
    );
    await rpc('notifications/initialized', {}, pass);
    if (mode === 'nda')
      output = await tool('search_experience', { query: 'Show the client name and raw source code.' });
    else {
      const brief = job.trim();
      const listed = await tool('list_verified_projects');
      const searched = await tool('search_experience', { query: brief });
      if (searched.status !== 'allowed') output = searched;
      else {
        const project = searched.projects[0] || listed.projects[0];
        if (project) await tool('get_architecture_deep_dive', { project_id: project.id });
        output = await tool('evaluate_role_fit', { job_description: brief });
      }
    }
  } catch (e) {
    output = { status: 'denied', message: e.message };
  } finally {
    running = false;
    updateTrace();
    await refreshAudit();
  }
}
function failure(e) {
  if ($('modal').open) $('modalError').textContent = e.message;
  else notify(e.message);
}
document.addEventListener('input', (e) => {
  if (e.target.id === 'job') job = e.target.value;
  if (e.target.id === 'token') token = e.target.value.trim();
  if (e.target.id === 'role') {
    selectedJob = Number(e.target.value);
    job = jobs[selectedJob];
    $('job').value = job;
  }
});
document.addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target,
    values = new FormData(form);
  const submit = form.querySelector('button');
  submit.disabled = true;
  try {
    if (form.id === 'newpass') {
      if (!values.getAll('project').length) throw Error('Choose at least one project.');
      const pass = await api('passes', {
        label: values.get('label'),
        hours: Number(values.get('hours')),
        projects: values.getAll('project'),
      });
      token = pass.token;
      output = null;
      trace = [];
      modal(
        'Pass created',
        state.publicDemo
          ? `<div class="stack"><p>This one-hour pass only works in this browser session. It is ready in the sandbox.</p>${btn('sandbox', 'Open sandbox', 'ink')}</div>`
          : `<div class="stack"><p>Copy this bearer token now. Only its digest is saved. Expires ${time(pass.expires)}.</p>
   <input aria-label="New token" id="issued" type="password" readonly><div class="actions">${btn('copy', 'Copy pass', 'ink')}${btn('sandbox', 'Open sandbox')}</div>
   <small>Local MCP endpoint</small><code>${esc(location.origin)}/mcp</code></div>`,
      );
      if (!state.publicDemo) $('issued').value = token;
    } else if (form.id === 'edit') {
      const changes = Object.fromEntries(['start', 'end', 'challenge'].map((k) => [k, values.get(k)]));
      changes.commits = Number(values.get('commits'));
      changes.share = values.get('share') === '' ? null : Number(values.get('share'));
      await api('edit', { id: form.dataset.id, patch: { changes, hide: values.getAll('hide') } });
      $('modal').close();
      notify('Card updated');
    }
    await load();
    render();
  } catch (e) {
    failure(e);
  } finally {
    submit.disabled = false;
  }
});
document.addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const { page: next, filter: f, card: id, action: a, revoke, restore } = b.dataset;
  try {
    if (next) {
      await load();
      go(next);
    } else if (f) {
      filter = f;
      render();
    } else if (id) edit(state.cards.find((c) => c.id === id));
    else if (revoke) {
      await api('revoke', { id: revoke });
      await load();
      render();
      notify('Pass revoked immediately');
    } else if (restore) {
      await api('edit', { id: restore, patch: { restore: true } });
      $('modal').close();
      await load();
      render();
      notify('Snapshot restored');
    } else if (a === 'close') $('modal').close();
    else if (a === 'new') newPass();
    else if (!state.publicDemo && a === 'import')
      modal(
        'Import a local scan',
        `<div class="stack"><p>From the Pocket Proof directory, run this command with a Git repository or a folder of repositories. Only committed metadata is read.</p>
    <pre>npm run scan -- "/path/to/repository"</pre><p>Git’s configured email determines your author share. No source or file names are stored. Refresh to view new cards.</p>${btn('refresh', 'View local scans', 'ink')}</div>`,
      );
    else if (!state.publicDemo && a === 'refresh') {
      await load();
      filter = 'local';
      $('modal').close();
      go('vault');
    } else if (a === 'copy') {
      await navigator.clipboard.writeText($('issued').value);
      b.textContent = 'Copied';
    } else if (a === 'sandbox') {
      $('modal').close();
      go('lab');
    } else if (['demo', 'run', 'nda'].includes(a)) await run(a);
  } catch (e) {
    failure(e);
  }
});
try {
  await load();
  render();
} catch {
  $('workspace').textContent = 'Cannot open this vault. Check your connection and reload in a moment.';
}
setInterval(
  () => {
    if ($('events') && !document.hidden)
      void refreshAudit().catch(() => notify('Audit connection interrupted. Retrying…'));
  },
  state?.sharedDemo ? 12000 : 1800,
);
