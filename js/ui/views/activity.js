import { html, setHtml, onAction, $ } from '../dom.js';
import { emptyState, options, downloadCsv } from '../components.js';
import { ACTIVITY_TYPES } from '../../core/activity.js';
import { reports } from '../../core/csv.js';
import { formatDate } from '../../core/utils.js';

const PAGE = 30;

export function activityView(root, store) {
  const filters = { search: '', type: '' };
  let limit = PAGE;
  const page = document.createElement('div');
  setHtml(page, html`
    <div class="toolbar">
      <input type="search" name="search" placeholder="Search descriptions" aria-label="Search activity">
      <select name="type" aria-label="Filter by action type">${options([['', 'All actions'], ...Object.entries(ACTIVITY_TYPES)], '')}</select>
      <span class="spacer"></span>
      <button class="btn" data-action="export">Export CSV</button>
    </div>
    <section class="panel" id="results"></section>`);
  root.append(page);

  onAction(page, {
    more: () => { limit += PAGE; update(); },
    export: () => downloadCsv('stockflow-activity.csv', reports.activity(store.getState())),
  });

  function update() {
    const term = filters.search.trim().toLowerCase();
    const list = store.getState().activities.filter((a) =>
      (!filters.type || a.type === filters.type) && (!term || a.description.toLowerCase().includes(term)));
    setHtml($('#results', page), list.length
      ? html`
        <ol class="timeline">${list.slice(0, limit).map((a) => html`
          <li>
            <span class="badge">${ACTIVITY_TYPES[a.type] ?? a.type}</span>
            <p>${a.description}</p>
            <time datetime="${a.timestamp}">${formatDate(a.timestamp)}</time>
          </li>`)}</ol>
        ${list.length > limit && html`<button class="btn" data-action="more">Show more</button>`}`
      : emptyState('No activity found', 'Actions you take will be recorded here.'));
  }

  page.addEventListener('input', (event) => {
    if (event.target.name in filters) {
      filters[event.target.name] = event.target.value;
      limit = PAGE;
      update();
    }
  });
  return update;
}
