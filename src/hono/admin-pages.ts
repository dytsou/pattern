import type { AdminMessages } from "./admin-messages.js";

/* Pages for patternAdmin. Every dynamic string goes through esc() on the server
   or textContent in the browser, so token names and reasons cannot inject markup. */

const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (ch) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        ch
      ] as string,
  );

/** JSON safe to embed inside a <script> element. */
const scriptJson = (value: unknown) =>
  JSON.stringify(value).replace(/</g, "\\u003c");

const baseStyle = `
  :root {
    color-scheme: light dark;
    font-family: system-ui, sans-serif;
    --line: color-mix(in srgb, currentColor 18%, transparent);
    --muted: color-mix(in srgb, currentColor 60%, transparent);
  }
  [hidden] { display: none !important; }
  a { color: inherit; }
  button { font: inherit; padding: 7px 14px; cursor: pointer; white-space: nowrap; }
  [role=alert], .error { color: #c62828; margin: 0; }`;

function shell(m: AdminMessages, title: string, style: string, body: string) {
  return `<!doctype html>
<html lang="${m.lang}">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex"><title>${esc(title)}</title>
<style>${baseStyle}${style}</style>
</head>
<body>
${body}
</body>
</html>`;
}

const centered = `
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 16px; }
  form, main { width: min(28rem, 100%); display: grid; gap: 12px; }
  h1 { margin: 0; font-size: 1.4rem; }
  textarea { font: 13px ui-monospace, monospace; padding: 8px; min-height: 7rem; resize: vertical; }`;

export function loginPage(
  m: AdminMessages,
  base: string,
  heading: string,
  reason?: string,
) {
  const error = reason
    ? `<p class="error" role="alert">${esc(m.reasons[reason] ?? m.loginFailed)}</p>`
    : "";
  return shell(
    m,
    m.loginTitle,
    centered,
    `<form method="post" action="${base}/login">
  <h1>${esc(heading)}</h1>
  <label for="token">${esc(m.loginLabel)}</label>
  <textarea id="token" name="token" required autofocus spellcheck="false" autocomplete="off"></textarea>
  ${error}
  <button type="submit">${esc(m.loginSubmit)}</button>
</form>`,
  );
}

export function forbiddenPage(m: AdminMessages, base: string) {
  return shell(
    m,
    m.forbiddenTitle,
    centered,
    `<main>
  <h1>${esc(m.forbiddenTitle)}</h1>
  <p>${esc(m.forbiddenBody)}</p>
  <p><a href="${base}/">${esc(m.back)}</a></p>
</main>`,
  );
}

export function managePage(
  m: AdminMessages,
  base: string,
  defaultDays: number,
) {
  const style = `
  body { margin: 0; padding: 24px 16px 48px; }
  main { max-width: 64rem; margin: 0 auto; display: grid; gap: 28px; }
  header { display: flex; flex-wrap: wrap; gap: 12px; align-items: baseline; justify-content: space-between; }
  h1 { margin: 0; font-size: 1.5rem; }
  h2 { margin: 0 0 12px; font-size: 1.1rem; }
  form { display: flex; flex-wrap: wrap; gap: 10px; align-items: end; }
  label { display: grid; gap: 4px; font-size: 0.85rem; color: var(--muted); }
  input { font: inherit; padding: 7px 9px; min-width: 0; }
  .issued { display: grid; gap: 8px; margin-top: 14px; padding: 12px; border: 1px solid var(--line); border-radius: 8px; }
  .issued textarea { font: 12px ui-monospace, monospace; padding: 8px; min-height: 5rem; resize: vertical; }
  .table { overflow-x: auto; }
  table { width: 100%; border-collapse: collapse; font-size: 0.9rem; }
  th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid var(--line); vertical-align: top; }
  th { font-weight: 600; color: var(--muted); }
  code { font-size: 0.8rem; }
  .grants { white-space: pre-line; }
  .status-active { color: #2e7d32; }
  .status-revoked { color: #c62828; }
  .muted { color: var(--muted); }`;
  const body = `<main>
  <header>
    <h1>${esc(m.manageTitle)}</h1>
    <a href="${base}/">${esc(m.back)}</a>
  </header>
  <section>
    <h2>${esc(m.issueHeading)}</h2>
    <form id="issue">
      <label>${esc(m.issueName)}<input name="name" required placeholder="${esc(m.issueNamePlaceholder)}" autocomplete="off"></label>
      <label>${esc(m.issueDays)}<input name="days" type="number" min="0.05" step="any" value="${defaultDays}" style="width:7rem"></label>
      <button type="submit">${esc(m.issueSubmit)}</button>
    </form>
    <p id="issue-error" role="alert" hidden></p>
    <div class="issued" id="issued" hidden>
      <strong>${esc(m.issuedOnce)}</strong>
      <textarea id="issued-token" readonly></textarea>
      <div><button type="button" id="copy">${esc(m.copy)}</button></div>
    </div>
  </section>
  <section>
    <h2>${esc(m.listHeading)}</h2>
    <p id="list-error" role="alert" hidden></p>
    <div class="table">
      <table>
        <thead><tr><th>${esc(m.colName)}</th><th>${esc(m.colKind)}</th><th>${esc(m.colGrants)}</th><th>${esc(m.colExpires)}</th><th>${esc(m.colStatus)}</th><th></th></tr></thead>
        <tbody id="rows"><tr><td colspan="6" class="muted">${esc(m.loading)}</td></tr></tbody>
      </table>
    </div>
  </section>
</main>
<script>
const M = ${scriptJson(m)};
const rows = document.getElementById('rows');
const fmt = (s) => new Date(s * 1000).toLocaleString(M.lang, { hour12: false });

function cell(text, className) {
  const td = document.createElement('td');
  td.textContent = text;
  if (className) td.className = className;
  return td;
}

function showError(id, message) {
  const el = document.getElementById(id);
  el.textContent = message;
  el.hidden = false;
}

async function load() {
  const res = await fetch('tokens', { headers: { Accept: 'application/json' } });
  if (!res.ok) return showError('list-error', M.listFailed + res.status);
  document.getElementById('list-error').hidden = true;
  const { self, tokens } = await res.json();
  rows.replaceChildren();
  if (!tokens.length) {
    const tr = document.createElement('tr');
    tr.append(cell(M.empty, 'muted'));
    tr.firstChild.colSpan = 6;
    rows.append(tr);
  }
  for (const t of tokens) {
    const tr = document.createElement('tr');
    const name = cell((t.name || M.unnamed) + (t.jti === self ? M.you : ''));
    const jti = document.createElement('code');
    jti.textContent = t.jti;
    jti.className = 'muted';
    name.append(document.createElement('br'), jti);
    tr.append(
      name,
      cell(t.kind === 'delegation' ? M.kindOwner : M.kindMember),
      cell((t.grants || []).map((g) => g.method + ' ' + g.path).join('\\n') || '—', 'grants'),
      cell(t.expiresAt ? fmt(t.expiresAt) : '—'),
      cell(t.revokedAt ? M.revokedAt + fmt(t.revokedAt) : M.active, t.revokedAt ? 'status-revoked' : 'status-active'),
    );
    const action = document.createElement('td');
    if (!t.revokedAt) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = M.revoke;
      button.onclick = () => armRevoke(button, t);
      action.append(button);
    }
    tr.append(action);
    rows.append(tr);
  }
}

/* Two-step revoke instead of confirm(): the first click arms, a second within 4s revokes. */
function armRevoke(button, t) {
  if (button.dataset.armed) return revoke(t);
  button.dataset.armed = '1';
  button.textContent = t.kind === 'delegation' ? M.revokeConfirmOwner : M.revokeConfirm;
  setTimeout(() => { delete button.dataset.armed; button.textContent = M.revoke; }, 4000);
}

async function revoke(t) {
  const res = await fetch('tokens/' + encodeURIComponent(t.jti) + '/revoke', { method: 'POST' });
  if (!res.ok) return showError('list-error', M.revokeFailed + res.status);
  load();
}

document.getElementById('issue').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = new FormData(event.target);
  const res = await fetch('tokens', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: form.get('name'), days: Number(form.get('days')) }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) return showError('issue-error', M.issueFailed + (body.error || res.status));
  document.getElementById('issue-error').hidden = true;
  document.getElementById('issued-token').value = body.token;
  document.getElementById('issued').hidden = false;
  event.target.reset();
  load();
});

document.getElementById('copy').onclick = async (event) => {
  const area = document.getElementById('issued-token');
  area.select();
  try { await navigator.clipboard.writeText(area.value); event.target.textContent = M.copied; }
  catch { event.target.textContent = M.copyManually; }
};

load();
</script>`;
  return shell(m, m.manageTitle, style, body);
}
