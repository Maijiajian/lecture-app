// 学期管理：多学期独立管理 + 教学周自动排布 + 节假日与调休
import { icon } from '../icons.js';
import {
  state,
  createSemester,
  updateSemesterMeta,
  switchSemester,
  setSemesterArchived,
  deleteSemester,
  copyCoursesBetween,
  listSemesters,
  semesterName,
  semesterRange,
  addHoliday,
  removeHoliday,
} from '../store.js';
import { esc, openModal, confirmDialog, toast } from '../utils.js';
import {
  buildWeekTable,
  holidayLabel,
  inferTermFromDate,
  semesterEndDate,
  semesterProgress,
  semesterTitle,
  TERM_NAMES,
} from '../semester-logic.js';
import { WEEKDAY_NAMES, fmtYMD, parseYMD, getWeekday } from '../schedule-logic.js';

function semesterCard(sem, { active, current }) {
  const progress = semesterProgress(sem, new Date());
  const range = semesterRange(sem);
  const courseCount = sem.courses.length;
  let statusPill = '<span class="pill pill-muted">历史学期</span>';
  if (active) statusPill = '<span class="pill pill-success">当前学期</span>';
  else if (progress.before) statusPill = '<span class="pill pill-info">下学期 · 提前规划</span>';
  else if (sem.archived) statusPill = '<span class="pill pill-muted">已归档</span>';
  return `
    <article class="semester-card ${active ? 'is-active' : ''}" data-semester-id="${esc(sem.id)}">
      <header class="semester-card-head">
        <div>
          <h3>${esc(semesterTitle(sem))}</h3>
          <p class="muted small">${esc(sem.academicYear)} 学年 · ${esc(TERM_NAMES[sem.term] || '')}${active ? ' · 进行中' : ''}</p>
        </div>
        ${statusPill}
      </header>
      <dl class="semester-meta">
        <div><dt>第一教学周</dt><dd>${esc(range.start)}<small>（${WEEKDAY_NAMES[getWeekday(parseYMD(range.start) || new Date()) - 1]}）</small></dd></div>
        <div><dt>教学周</dt><dd>${sem.totalWeeks} 周</dd></div>
        <div><dt>学期结束</dt><dd>${esc(range.end)}</dd></div>
        <div><dt>课程</dt><dd>${courseCount} 门</dd></div>
        <div><dt>进度</dt><dd>${current ? `${progress.percent}%（第 ${Math.min(progress.totalWeeks, Math.max(1, progress.week))} 周）` : progress.after ? '已结束' : '未开始'}</dd></div>
      </dl>
      <div class="semester-actions">
        ${active ? '' : `<button type="button" class="btn btn-sm btn-primary-soft" data-sem-switch="${esc(sem.id)}">${icon('check', 14)} 设为当前学期</button>`}
        <button type="button" class="btn btn-sm" data-sem-edit="${esc(sem.id)}">${icon('edit', 14)} 编辑</button>
        <button type="button" class="btn btn-sm" data-sem-copy="${esc(sem.id)}">${icon('copy', 14)} 复制课程到…</button>
        <button type="button" class="btn btn-sm" data-sem-weeks="${esc(sem.id)}">${icon('calendar', 14)} 教学周表</button>
        <button type="button" class="btn btn-sm" data-sem-archive="${esc(sem.id)}">${icon('flag', 14)} ${sem.archived ? '取消归档' : '归档'}</button>
        <span class="grow"></span>
        <button type="button" class="btn btn-sm btn-danger-soft" data-sem-delete="${esc(sem.id)}" ${state.semesters.length <= 1 ? 'disabled' : ''}>${icon('trash', 14)} 删除</button>
      </div>
    </article>`;
}

function holidayRows(sem) {
  if (!sem.holidays.length) return '<p class="muted small">还没有节假日或调休安排。添加后，课表里那天的课会按设置自动停课 / 按指定星期上课。</p>';
  return `<ul class="holiday-list">
    ${sem.holidays
      .map(
        (h) => `<li>
          <div>
            <strong>${esc(h.date)}<small>（${WEEKDAY_NAMES[getWeekday(parseYMD(h.date) || new Date()) - 1]}）</small></strong>
            <span class="muted small">${esc(holidayLabel(h))}</span>
          </div>
          <button type="button" class="icon-btn icon-btn-sm" data-holiday-remove="${esc(h.date)}" title="删除" aria-label="删除 ${esc(h.date)} 的安排">${icon('trash', 14)}</button>
        </li>`
      )
      .join('')}
  </ul>`;
}

export function render(root, ctx) {
  const now = new Date();
  const semesters = listSemesters();
  const activeSem = state.semester;
  const upcoming = semesters.filter((s) => s.id !== activeSem.id && semesterProgress(s, now).before);
  const history = semesters.filter((s) => s.id !== activeSem.id && !semesterProgress(s, now).before);

  const page = document.createElement('div');
  page.className = 'page semesters-page';
  page.innerHTML = `
    <div class="card semester-hero">
      <div class="semester-hero-main">
        <span class="pill pill-accent">${icon('layers', 13)} 多学期 · 独立数据</span>
        <h2>${esc(semesterName(activeSem))}</h2>
        <p class="muted small">每个学期的课表、作业、记事、项目、作息时间、节假日与统计都独立保存，切换学期不会覆盖之前的数据。</p>
        <div class="semester-hero-actions">
          <button type="button" class="btn btn-primary btn-sm" id="sem-new">${icon('plus', 14)} 新建学期</button>
          <button type="button" class="btn btn-sm" id="sem-import-hint">${icon('upload', 14)} 导入下学期课表</button>
        </div>
      </div>
      <div class="semester-hero-stats">
        <div><small>第一教学周</small><strong>${esc(semesterRange(activeSem).start)}</strong></div>
        <div><small>教学周数</small><strong>${activeSem.totalWeeks} 周</strong></div>
        <div><small>学期结束</small><strong>${esc(semesterRange(activeSem).end)}</strong></div>
        <div><small>课程</small><strong>${activeSem.courses.length} 门</strong></div>
      </div>
    </div>

    <section class="card">
      <div class="card-head">
        <h3>${icon('calendar', 16)} 学期列表</h3>
        <span class="muted small">共 ${semesters.length} 个学期</span>
      </div>
      <div class="semester-list">
        ${semesterCard(activeSem, { active: true, current: true })}
        ${upcoming.map((s) => semesterCard(s, { active: false, current: false })).join('')}
        ${history.map((s) => semesterCard(s, { active: false, current: false })).join('')}
      </div>
    </section>

    <section class="card" data-card="holidays">
      <div class="card-head">
        <h3>${icon('flag', 16)} 节假日与调休（${esc(semesterName(activeSem))}）</h3>
      </div>
      <p class="muted small">学校调课时不用改变整个学期的单双周：这里单独标记某一天「停课」或「按某个星期上课」，课表当天会自动跟着变。</p>
      <form class="holiday-form" id="holiday-form">
        <label class="field">
          <span>日期</span>
          <input type="date" name="date" required value="${esc(fmtYMD(now))}">
        </label>
        <label class="field">
          <span>类型</span>
          <select name="type">
            <option value="off">停课（当天不上课）</option>
            <option value="swap">调休补课（按某星期的课表）</option>
          </select>
        </label>
        <label class="field" id="holiday-weekday-field" hidden>
          <span>按星期几上课</span>
          <select name="weekday">
            ${WEEKDAY_NAMES.map((n, i) => `<option value="${i + 1}">${n}</option>`).join('')}
          </select>
        </label>
        <label class="field">
          <span>备注</span>
          <input type="text" name="name" maxlength="40" placeholder="如：国庆节 / 补周一课">
        </label>
        <button type="submit" class="btn btn-primary btn-sm">${icon('plus', 14)} 添加</button>
      </form>
      <div id="holiday-list">${holidayRows(activeSem)}</div>
    </section>
  `;

  /* ---------- 事件 ---------- */

  page.querySelector('#sem-new').addEventListener('click', () => openSemesterModal(null, ctx));
  page.querySelector('#sem-import-hint').addEventListener('click', () => {
    toast('导入课表时可在弹窗里选择要导入到哪个学期', 'info', 3600);
    ctx.navigate('#/schedule?import=1');
  });

  page.addEventListener('click', async (e) => {
    const sw = e.target.closest('[data-sem-switch]');
    if (sw) {
      switchSemester(sw.dataset.semSwitch);
      toast(`已切换到「${semesterName(state.semester)}」`, 'success');
      ctx.refresh();
      return;
    }
    const ed = e.target.closest('[data-sem-edit]');
    if (ed) {
      const sem = state.semesters.find((s) => s.id === ed.dataset.semEdit);
      if (sem) openSemesterModal(sem, ctx);
      return;
    }
    const wk = e.target.closest('[data-sem-weeks]');
    if (wk) {
      const sem = state.semesters.find((s) => s.id === wk.dataset.semWeeks);
      if (sem) openWeekTableModal(sem);
      return;
    }
    const cp = e.target.closest('[data-sem-copy]');
    if (cp) {
      openCopyCoursesModal(cp.dataset.semCopy);
      return;
    }
    const ar = e.target.closest('[data-sem-archive]');
    if (ar) {
      const sem = state.semesters.find((s) => s.id === ar.dataset.semArchive);
      if (!sem) return;
      setSemesterArchived(sem.id, !sem.archived);
      toast(sem.archived ? '已归档' : '已取消归档', 'success');
      ctx.refresh();
      return;
    }
    const del = e.target.closest('[data-sem-delete]');
    if (del) {
      const sem = state.semesters.find((s) => s.id === del.dataset.semDelete);
      if (!sem) return;
      const ok = await confirmDialog({
        title: '删除学期',
        message: `将删除「${esc(semesterTitle(sem))}」及其课表、作业、记事、项目（${sem.courses.length} 门课）。此操作不可恢复，建议先导出备份。`,
        confirmText: '删除',
        danger: true,
      });
      if (!ok) return;
      deleteSemester(sem.id);
      toast('学期已删除', 'success');
      ctx.refresh();
      return;
    }
    const rm = e.target.closest('[data-holiday-remove]');
    if (rm) {
      removeHoliday(rm.dataset.holidayRemove);
      toast('已删除该安排', 'success');
      ctx.refresh();
    }
  });

  const holidayForm = page.querySelector('#holiday-form');
  const typeSelect = holidayForm.querySelector('[name=type]');
  const weekdayField = page.querySelector('#holiday-weekday-field');
  typeSelect.addEventListener('change', () => {
    weekdayField.hidden = typeSelect.value !== 'swap';
  });
  holidayForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const fd = new FormData(holidayForm);
    const date = String(fd.get('date') || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      toast('请选择日期', 'error');
      return;
    }
    const type = String(fd.get('type') || 'off');
    const item = addHoliday({
      date,
      type,
      weekday: type === 'swap' ? Number(fd.get('weekday')) : undefined,
      name: String(fd.get('name') || '').trim(),
    });
    if (!item) {
      toast('添加失败，请检查日期', 'error');
      return;
    }
    toast(`已添加：${date} ${holidayLabel(item)}`, 'success', 3600);
    ctx.refresh();
  });

  root.replaceChildren(page);
}

/* ---------- 弹窗：新建 / 编辑学期 ---------- */

function openSemesterModal(semester, ctx) {
  const isEdit = !!semester;
  const today = new Date();
  const defaults = semester
    ? { academicYear: semester.academicYear, term: semester.term, semesterStart: semester.semesterStart, totalWeeks: semester.totalWeeks, campus: semester.campus }
    : (() => {
        const meta = inferTermFromDate(fmtYMD(new Date(today.getFullYear(), today.getMonth() + 6, 1)));
        return {
          academicYear: meta.academicYear,
          term: meta.term,
          semesterStart: fmtYMD(new Date(today.getFullYear(), today.getMonth() + 6 - today.getDay() + 1, 1)),
          totalWeeks: 20,
          campus: state.settings.campus,
        };
      })();

  const otherSemesters = state.semesters.filter((s) => s.id !== semester?.id);
  const body = `
    <form class="form-grid semester-form" id="semester-form">
      <label class="field"><span>学年 <i>*</i></span>
        <input name="academicYear" value="${esc(defaults.academicYear)}" placeholder="如 2026-2027" pattern="\\d{4}-\\d{4}" required>
        <small class="field-hint">格式：入学年-毕业年，例如 2026-2027</small>
      </label>
      <label class="field"><span>学期 <i>*</i></span>
        <select name="term">
          <option value="1" ${defaults.term === 1 ? 'selected' : ''}>第一学期（秋季）</option>
          <option value="2" ${defaults.term === 2 ? 'selected' : ''}>第二学期（春季）</option>
        </select>
      </label>
      <label class="field"><span>第一教学周起始日期 <i>*</i></span>
        <input type="date" name="semesterStart" value="${esc(defaults.semesterStart)}" required>
        <small class="field-hint">填第 1 周的星期一，系统据此自动推算每周日期与单双周</small>
      </label>
      <label class="field"><span>教学周数量 <i>*</i></span>
        <input type="number" name="totalWeeks" min="1" max="60" value="${defaults.totalWeeks}" required>
      </label>
      <label class="field span-2"><span>校区</span>
        <input name="campus" value="${esc(defaults.campus)}" maxlength="30" placeholder="如：大学城校区">
      </label>
      ${
        isEdit
          ? ''
          : `<label class="field span-2"><span>课程来源</span>
              <select name="copyFrom">
                <option value="">空白课表（稍后导入或手动添加）</option>
                ${otherSemesters.map((s) => `<option value="${esc(s.id)}">复制「${esc(semesterTitle(s))}」的 ${s.courses.length} 门课程</option>`).join('')}
              </select>
              <small class="field-hint">下学期课表可以先建好学期、导入或复制课程，开学前就能看到完整安排</small>
            </label>`
      }
      <div class="span-2 semester-preview" id="semester-preview"></div>
    </form>`;

  openModal({
    title: isEdit ? '编辑学期' : '新建学期',
    body,
    size: 'md',
    footer: `<span class="grow"></span><button type="button" class="btn" data-modal-close>取消</button><button type="button" class="btn btn-primary" id="semester-save">${icon('check', 15)} ${isEdit ? '保存修改' : '创建学期'}</button>`,
    onMount(wrap, close) {
      const form = wrap.querySelector('#semester-form');
      const preview = wrap.querySelector('#semester-preview');
      const updatePreview = () => {
        const start = form.querySelector('[name=semesterStart]').value;
        const weeks = Number(form.querySelector('[name=totalWeeks]').value) || 0;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(start)) {
          preview.innerHTML = '';
          return;
        }
        const end = semesterEndDate(start, weeks);
        const rows = buildWeekTable(start, Math.min(weeks, 4));
        preview.innerHTML = `
          <div class="semester-preview-head">
            <strong>${esc(start)} → ${esc(end)}</strong>
            <span class="muted small">共 ${weeks} 个教学周 · 自动计算单双周与每周日期</span>
          </div>
          <div class="semester-preview-weeks">
            ${rows
              .map(
                (r) =>
                  `<span class="week-chip-mini"><b>第${r.week}周</b> ${esc(r.label)} <i>${r.parity}</i></span>`
              )
              .join('')}
            ${weeks > rows.length ? `<span class="muted small">… 还有 ${weeks - rows.length} 周</span>` : ''}
          </div>`;
      };
      form.querySelector('[name=semesterStart]').addEventListener('input', updatePreview);
      form.querySelector('[name=totalWeeks]').addEventListener('input', updatePreview);
      updatePreview();

      wrap.querySelector('#semester-save').addEventListener('click', () => {
        const fd = new FormData(form);
        const academicYear = String(fd.get('academicYear') || '').trim();
        const term = Number(fd.get('term')) === 2 ? 2 : 1;
        const semesterStart = String(fd.get('semesterStart') || '');
        const totalWeeks = Number(fd.get('totalWeeks'));
        const campus = String(fd.get('campus') || '').trim();
        if (!/^\d{4}-\d{4}$/.test(academicYear)) {
          toast('学年格式应为 2026-2027', 'error');
          return;
        }
        if (!/^\d{4}-\d{2}-\d{2}$/.test(semesterStart)) {
          toast('请填写第一教学周的起始日期', 'error');
          return;
        }
        if (!Number.isFinite(totalWeeks) || totalWeeks < 1 || totalWeeks > 60) {
          toast('教学周数量应在 1-60 之间', 'error');
          return;
        }
        if (isEdit) {
          updateSemesterMeta(semester.id, { academicYear, term, semesterStart, totalWeeks, campus });
          toast('学期信息已更新', 'success');
        } else {
          const copyFromId = String(fd.get('copyFrom') || '');
          const created = createSemester({ academicYear, term, semesterStart, totalWeeks, campus, copyFromId, setActive: false });
          toast(`已创建「${semesterTitle(created)}」${copyFromId ? '（已复制课程）' : ''}`, 'success', 3600);
        }
        close();
        ctx.refresh();
      });
    },
  });
}

/* ---------- 弹窗：教学周表 ---------- */

function openWeekTableModal(semester) {
  const rows = buildWeekTable(semester.semesterStart, semester.totalWeeks);
  const body = `
    <div class="week-table-wrap">
      <p class="muted small">${esc(semesterTitle(semester))} · 第 1 周从 ${esc(semester.semesterStart)} 开始，共 ${semester.totalWeeks} 周（到 ${esc(semesterEndDate(semester.semesterStart, semester.totalWeeks))}）</p>
      <table class="week-table">
        <thead><tr><th>教学周</th><th>日期</th><th>类型</th></tr></thead>
        <tbody>
          ${rows
            .map(
              (r) =>
                `<tr><td>第 ${r.week} 周</td><td>${esc(r.label)}<small class="muted"> ${esc(r.start)} ~ ${esc(r.end)}</small></td><td><span class="pill ${r.parity === '单' ? 'pill-info' : 'pill-muted'}">${r.parity}周</span></td></tr>`
            )
            .join('')}
        </tbody>
      </table>
    </div>`;
  openModal({
    title: '教学周表',
    body,
    size: 'md',
    footer: '<span class="grow"></span><button type="button" class="btn btn-primary" data-modal-close>知道了</button>',
  });
}

/* ---------- 弹窗：把课程复制到另一个学期 ---------- */

function openCopyCoursesModal(fromId) {
  const from = state.semesters.find((s) => s.id === fromId);
  const targets = state.semesters.filter((s) => s.id !== fromId);
  if (!from || !targets.length) {
    toast('还没有其它学期可以复制', 'warning');
    return;
  }
  const body = `
    <form class="form-grid" id="copy-form">
      <label class="field span-2"><span>把「${esc(semesterTitle(from))}」的 ${from.courses.length} 门课程复制到</span>
        <select name="target">
          ${targets.map((s) => `<option value="${esc(s.id)}">${esc(semesterTitle(s))}（当前 ${s.courses.length} 门课）</option>`).join('')}
        </select>
      </label>
      <label class="field span-2"><span>复制方式</span>
        <select name="mode">
          <option value="merge">仅追加目标学期没有的课程（推荐）</option>
          <option value="replace">覆盖目标学期的全部课程</option>
        </select>
      </label>
    </form>`;
  openModal({
    title: '复制课程到其它学期',
    body,
    footer: `<span class="grow"></span><button type="button" class="btn" data-modal-close>取消</button><button type="button" class="btn btn-primary" id="copy-save">${icon('check', 15)} 开始复制</button>`,
    onMount(wrap, close) {
      wrap.querySelector('#copy-save').addEventListener('click', () => {
        const fd = new FormData(wrap.querySelector('#copy-form'));
        const added = copyCoursesBetween(fromId, String(fd.get('target') || ''), { mode: String(fd.get('mode') || 'merge') });
        toast(added ? `已复制 ${added} 门课程` : '目标学期已有相同课程，没有新增', added ? 'success' : 'info');
        close();
      });
    },
  });
}
