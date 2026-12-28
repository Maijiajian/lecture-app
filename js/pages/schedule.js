import { icon } from '../icons.js';
import { courseColor, COURSE_COLOR_KEYS } from '../course-colors.js';
import { state, createCourse, updateCourse, deleteCourse } from '../store.js';
import { esc, openModal, confirmDialog, toast } from '../utils.js';
import { openJwImportModal, decodeJwParam } from '../jw-import.js';
import { buildWeekGrid, holidayLabel } from '../semester-logic.js';
import {
  parseWeekSpec,
  normalizeWeekSpec,
  countSpecWeeks,
  describeWeekSegments,
  weekSpecMatches,
  getWeekInfo,
  clampWeek,
  getWeekDates,
  parityLabel,
  fmtMD,
  fmtYMD,
  getCoursesForDay,
  getPeriodRange,
  WEEKDAY_NAMES,
} from '../schedule-logic.js';

let showInactive = true;

function weekPreviewText(spec, totalWeeks) {
  const parsed = parseWeekSpec(spec);
  if (!parsed.valid) return `<span class="text-danger">${esc(parsed.error)}</span>`;
  const count = countSpecWeeks(parsed, totalWeeks);
  if (count === 0) return `<span class="text-warning">识别为：${esc(describeWeekSegments(parsed.segments))}，本学期（1-${totalWeeks} 周）内不会上课</span>`;
  return `识别为：${esc(describeWeekSegments(parsed.segments))} · 本学期共 <strong>${count}</strong> 次课`;
}

function slotCells(periodCount) {
  const parts = [];
  for (let day = 1; day <= 7; day++) {
    for (let period = 1; period <= periodCount; period++) {
      parts.push(
        `<button type="button" class="slot-cell" style="grid-column:${day + 1}; grid-row:${period + 2}" data-add-day="${day}" data-add-period="${period}" aria-label="在${WEEKDAY_NAMES[day - 1]}第${period}节添加课程" title="点击添加课程"></button>`
      );
    }
  }
  return parts.join('');
}

// 把一周的课程排成「本周上的课 + 灰色的其它周次课程」。
// 灰色的课程如果和本周课程占用同一格（或多门灰色课挤在同一格），只保留一个代表，避免叠在一起看不清。
function layoutWeek(week, weekDates) {
  const grid = buildWeekGrid({
    courses: state.courses,
    week,
    weekDates,
    holidays: state.holidays,
    includeInactive: true,
    includeOutOfRange: true,
  });
  return grid.map((dayInfo) => {
    const active = dayInfo.courses.filter((c) => c.status === 'active');
    const ghosts = [];
    for (const c of dayInfo.courses.filter((x) => x.status !== 'active')) {
      const s = Number(c.startPeriod) || 1;
      const e = Math.max(s, Number(c.endPeriod) || s);
      const clashActive = active.some((a) => s <= Number(a.endPeriod) && Number(a.startPeriod) <= e);
      if (clashActive) continue;
      const group = ghosts.find((g) => g.startPeriod <= e && s <= g.endPeriod);
      if (group) {
        group.items.push(c);
        if (c.status === 'inactive') group.status = 'inactive';
      } else {
        ghosts.push({ startPeriod: s, endPeriod: e, items: [c], status: c.status });
      }
    }
    return { ...dayInfo, active, ghosts };
  });
}

function courseBlocks(settings, week, weekDates, showGhosts) {
  const parts = [];
  const periodCount = settings.periods.length;
  const days = layoutWeek(week, weekDates);
  const clampRange = (c) => {
    const start = Math.max(1, Math.min(periodCount, Number(c.startPeriod) || 1));
    const end = Math.max(start, Math.min(periodCount, Number(c.endPeriod) || start));
    return { start, end };
  };
  const push = (day, c, { ghostClass = '', tag = '', title = '' } = {}) => {
    const color = courseColor(c.color);
    const { start, end } = clampRange(c);
    const range = getPeriodRange(settings.periods, start, end);
    const span = end - start + 1;
    const compact = span === 1 ? 'compact' : span === 2 ? 'short' : '';
    parts.push(`
        <button type="button" class="course-block ${ghostClass} ${compact}" style="grid-column:${day + 1}; grid-row:${start + 1} / ${end + 2}; background:${color.bg}" data-course-id="${esc(c.id)}" title="${esc(title || c.name)}">
          <span class="cb-name">${tag}${esc(c.name)}</span>
          ${c.room ? `<span class="cb-meta">@${esc(c.room)}</span>` : ''}
          ${c.teacher ? `<span class="cb-meta">${esc(c.teacher)}</span>` : ''}
          ${span >= 2 ? `<span class="cb-time">${esc(range.text)}</span>` : ''}
        </button>`);
  };

  days.forEach((info, index) => {
    const day = index + 1;
    for (const c of info.active) {
      const tag = c.moved ? '<em class="cb-tag">调课</em>' : c.swappedIn ? '<em class="cb-tag">调休</em>' : '';
      push(day, c, { tag, title: `${c.name}${c.movedFrom ? `（由 ${c.movedFrom} 调来）` : ''}` });
    }
    if (!showGhosts) return;
    for (const g of info.ghosts) {
      const rep = g.items[0];
      const more = g.items.length > 1 ? ` +${g.items.length - 1}` : '';
      const label = g.status === 'inactive' ? '非本周' : '其它周次';
      push(day, rep, {
        ghostClass: g.status === 'inactive' ? 'inactive' : 'outofrange',
        tag: `<em class="cb-tag">${label}${more}</em>`,
        title: `${rep.name}（${label}${more ? `，另有 ${g.items.length - 1} 门课也在该时段` : ''}）`,
      });
    }
  });
  return parts.join('');
}

export function render(root, ctx) {
  const settings = state.settings;
  const now = new Date();
  const info = getWeekInfo(now, settings.semesterStart, settings.totalWeeks);
  const currentWeek = clampWeek(info.week, settings.totalWeeks);
  const qWeek = Number(ctx.query.get('week'));
  const week = Number.isFinite(qWeek) && qWeek >= 1 ? clampWeek(qWeek, settings.totalWeeks) : currentWeek;

  const weekDates = getWeekDates(settings.semesterStart, week);
  const todayStr = fmtYMD(now);
  const periodCount = settings.periods.length;
  const daysLayout = layoutWeek(week, weekDates);
  const activeCourses = daysLayout.flatMap((d) => d.active);
  const ghostCount = daysLayout.reduce((n, d) => n + d.ghosts.length, 0);
  const holidayNotes = daysLayout.filter((d) => d.holiday).map((d) => ({ date: d.dateStr, text: holidayLabel(d.holiday) }));
  const showGhosts = ghostCount > 0 && showInactive;

  const page = document.createElement('div');
  page.className = 'page schedule-page';
  page.innerHTML = `
    <div class="card schedule-toolbar">
      <div class="week-nav">
        <button class="icon-btn" data-week-step="-1" ${week <= 1 ? 'disabled' : ''} aria-label="上一周">${icon('chevronLeft', 18)}</button>
        <div class="week-select-wrap">
          <select id="week-select" aria-label="选择周次">
            ${Array.from({ length: settings.totalWeeks }, (_, i) => `<option value="${i + 1}" ${i + 1 === week ? 'selected' : ''}>第 ${i + 1} 周</option>`).join('')}
          </select>
          <span class="week-parity ${week % 2 === 1 ? 'odd' : 'even'}">${parityLabel(week)}</span>
          <span class="week-range">${fmtMD(weekDates[0])} – ${fmtMD(weekDates[6])}</span>
        </div>
        <button class="icon-btn" data-week-step="1" ${week >= settings.totalWeeks ? 'disabled' : ''} aria-label="下一周">${icon('chevronRight', 18)}</button>
        ${week !== currentWeek ? `<button class="btn btn-ghost btn-sm" data-week-today>${icon('today', 14)} 回到本周（第 ${currentWeek} 周）</button>` : `<span class="chip chip-accent">${icon('today', 13)} 本周</span>`}
        <span class="muted small">本周 ${activeCourses.length} 门课${ghostCount ? ` · 非本周 ${ghostCount} 门` : ''}</span>
      </div>
      <div class="toolbar-actions">
        <label class="check-inline ${ghostCount ? '' : 'is-disabled'}" title="${ghostCount ? '显示本周不上、但在其它周次会上课的课程（灰色显示）' : '本周所有课程都在上，没有非本周课程'}">
          <input type="checkbox" id="show-inactive" ${showGhosts ? 'checked' : ''} ${ghostCount ? '' : 'disabled'}>
          显示非本周课程${ghostCount ? `（${ghostCount}）` : '（无）'}
        </label>
        <button class="btn btn-sm btn-primary-soft" id="jw-import-btn" title="导入课表 PDF，或从教务系统一键抓取并自动编排">${icon('upload', 15)} 导入课表</button>
        <button class="btn btn-primary btn-sm" id="add-course-btn">${icon('plus', 15)} 添加课程</button>
      </div>
    </div>

    ${holidayNotes.length ? `<div class="schedule-holiday-bar">${holidayNotes.map((h) => `<span class="pill pill-warn">${icon('flag', 13)} ${esc(h.date)} ${esc(h.text)}</span>`).join('')}</div>` : ''}

    <div class="card schedule-board-wrap">
      <div class="schedule-board" style="--slots:${periodCount}">
        <div class="sched-corner">节次</div>
        ${weekDates
          .map((d, i) => {
            const day = i + 1;
            const isToday = fmtYMD(d) === todayStr;
            const info = daysLayout[i];
            const mark = info.off ? '<span class="day-tag off">停课</span>' : info.swapped ? '<span class="day-tag swap">调休</span>' : '';
            return `<button class="sched-day-head ${isToday ? 'is-today' : ''} ${info.off ? 'is-off' : ''}" data-add-day="${day}" title="点击添加${WEEKDAY_NAMES[i]}的课程">${WEEKDAY_NAMES[i]}${isToday ? '<span class="today-tag">今天</span>' : ''}${mark}<small>${fmtMD(d)}</small></button>`;
          })
          .join('')}
        ${settings.periods
          .map(
            (p, i) =>
              `<div class="time-cell" style="grid-column:1; grid-row:${i + 2}"><strong>${i + 1}</strong><span>${esc(p.start)}</span><span>${esc(p.end)}</span></div>`
          )
          .join('')}
        ${slotCells(periodCount)}
        ${courseBlocks(settings, week, weekDates, showGhosts)}
      </div>
    </div>

    <div class="schedule-legend">
      <span class="legend-item"><i class="legend-swatch"></i> 本周课程</span>
      <span class="legend-item"><i class="legend-swatch inactive"></i> 非本周（单双周交替）</span>
      <span class="legend-item"><i class="legend-swatch ghost"></i> 其它周次（本学期才上）</span>
      <span class="legend-item"><i class="legend-swatch empty"></i> 点击空白格添加课程</span>
      <span class="legend-item">${icon('info', 13)} 周次写法：1-18、1-15单、2-16双、1-8,10-16</span>
    </div>
  `;

  const goWeek = (nextWeek) => {
    ctx.setQuery({ week: nextWeek });
  };

  page.addEventListener('click', (e) => {
    const step = e.target.closest('[data-week-step]');
    if (step) {
      goWeek(week + Number(step.dataset.weekStep));
      return;
    }
    if (e.target.closest('[data-week-today]')) {
      goWeek(currentWeek);
      return;
    }
    const addBtn = e.target.closest('[data-add-day]');
    if (addBtn) {
      const day = Number(addBtn.dataset.addDay) || 1;
      const period = Number(addBtn.dataset.addPeriod) || 1;
      openCourseModal(null, { day, startPeriod: period }, () => ctx.refresh());
      return;
    }
    const courseEl = e.target.closest('[data-course-id]');
    if (courseEl) {
      const course = state.courses.find((c) => c.id === courseEl.dataset.courseId);
      if (course) openCourseDetail(course, week, () => ctx.refresh());
    }
  });

  page.querySelector('#week-select').addEventListener('change', (e) => {
    goWeek(Number(e.target.value));
  });
  page.querySelector('#show-inactive').addEventListener('change', (e) => {
    showInactive = e.target.checked;
    ctx.refresh();
  });
  page.querySelector('#add-course-btn').addEventListener('click', () => {
    openCourseModal(null, { day: info.weekday, startPeriod: 1 }, () => ctx.refresh());
  });
  page.querySelector('#jw-import-btn').addEventListener('click', () => {
    openJwImportModal({ onDone: () => ctx.refresh() });
  });

  root.replaceChildren(page);

  // 书签小助手 / 外部链接携带的教务数据：#/schedule?jw=<数据> 或 ?import=paste
  const jwParam = ctx.query.get('jw');
  const wantsImport = ctx.query.get('import');
  if (jwParam || wantsImport) {
    const tuples = jwParam ? decodeJwParam(jwParam) : null;
    try {
      history.replaceState(null, '', `${location.pathname}${location.search}#/schedule`);
    } catch {
      /* ignore */
    }
    setTimeout(() => {
      openJwImportModal({
        initialItems: tuples && tuples.length ? tuples : null,
        onDone: () => ctx.refresh(),
      });
      if (jwParam && (!tuples || !tuples.length)) toast('教务链接中的数据无法解析，请改用粘贴或书签重新导入', 'error', 4200);
    }, 80);
  }
}

function openCourseDetail(course, week, onChanged) {
  const settings = state.settings;
  const color = courseColor(course.color);
  const parsed = parseWeekSpec(course.weeks);
  const range = getPeriodRange(settings.periods, course.startPeriod, course.endPeriod);
  const isThisWeek = weekSpecMatches(parsed, week);
  const span = course.endPeriod > course.startPeriod ? `${course.startPeriod}-${course.endPeriod}` : `${course.startPeriod}`;
  const times = parsed.valid ? countSpecWeeks(parsed, settings.totalWeeks) : 0;
  const body = `
    <div class="course-detail">
      <div class="cd-banner" style="background:${color.bg}">
        <strong>${esc(course.name)}</strong>
        <span>${WEEKDAY_NAMES[course.day - 1]} · 第 ${span} 节 · ${esc(range.text)}</span>
      </div>
      <dl class="detail-list">
        <div><dt>教师</dt><dd>${esc(course.teacher || '—')}</dd></div>
        <div><dt>教室</dt><dd>${esc(course.room || '—')}</dd></div>
        <div><dt>校区</dt><dd>${esc(course.campus || '—')}</dd></div>
        <div><dt>上课周次</dt><dd>${parsed.valid ? `${esc(describeWeekSegments(parsed.segments))}（本学期 ${times} 次）` : esc(course.weeks)}</dd></div>
        <div><dt>第 ${week} 周</dt><dd>${isThisWeek ? '<span class="text-success">本周上课</span>' : '<span class="text-warning">本周不上（单双周或周次范围外）</span>'}</dd></div>
        <div><dt>备注</dt><dd>${esc(course.note || '—')}</dd></div>
      </dl>
    </div>`;
  openModal({
    title: '课程详情',
    body,
    footer: `<button class="btn btn-ghost-soft" id="cd-delete">${icon('trash', 15)} 删除</button><span class="grow"></span><button class="btn" data-modal-close>关闭</button><button class="btn btn-primary" id="cd-edit">${icon('edit', 15)} 编辑课程</button>`,
    onMount(wrap, close) {
      wrap.querySelector('#cd-edit').addEventListener('click', () => {
        close();
        openCourseModal(course, {}, onChanged);
      });
      wrap.querySelector('#cd-delete').addEventListener('click', async () => {
        const ok = await confirmDialog({
          title: '删除课程',
          message: `确定删除「${esc(course.name)}」吗？此操作不可恢复。`,
          confirmText: '删除',
          danger: true,
        });
        if (!ok) return;
        deleteCourse(course.id);
        toast('课程已删除', 'success');
        close();
        onChanged();
      });
    },
  });
}

export function openCourseModal(course, defaults = {}, onSaved) {
  const settings = state.settings;
  const periods = settings.periods;
  const startDefault = Math.min(periods.length, Math.max(1, Number(defaults.startPeriod) || 1));
  const data = course || {
    name: '',
    teacher: '',
    room: '',
    campus: settings.campus,
    day: defaults.day || 1,
    startPeriod: startDefault,
    endPeriod: Math.min(periods.length, startDefault + 1),
    weeks: `1-${settings.totalWeeks}`,
    color: COURSE_COLOR_KEYS[state.courses.length % COURSE_COLOR_KEYS.length],
    note: '',
  };

  const body = `
    <form id="course-form" class="form-grid" autocomplete="off">
      <label class="field span-2"><span>课程名称 <i>*</i></span><input name="name" value="${esc(data.name)}" required maxlength="60" placeholder="如：复变函数和积分变换"></label>
      <label class="field"><span>教师</span><input name="teacher" value="${esc(data.teacher)}" maxlength="30" placeholder="选填"></label>
      <label class="field"><span>教室</span><input name="room" value="${esc(data.room)}" maxlength="40" placeholder="如：A1206 / 网球场"></label>
      <label class="field"><span>校区</span><input name="campus" value="${esc(data.campus || settings.campus)}" maxlength="30"></label>
      <label class="field"><span>星期</span><select name="day">${WEEKDAY_NAMES.map((n, i) => `<option value="${i + 1}" ${Number(data.day) === i + 1 ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <label class="field"><span>开始节次</span><select name="startPeriod">${periods.map((p, i) => `<option value="${i + 1}" ${Number(data.startPeriod) === i + 1 ? 'selected' : ''}>第 ${i + 1} 节（${esc(p.start)}）</option>`).join('')}</select></label>
      <label class="field"><span>结束节次</span><select name="endPeriod">${periods.map((p, i) => `<option value="${i + 1}" ${Number(data.endPeriod) === i + 1 ? 'selected' : ''}>第 ${i + 1} 节（${esc(p.end)}）</option>`).join('')}</select></label>
      <div class="field span-2">
        <span>课程颜色</span>
        <div class="swatches">
          ${COURSE_COLOR_KEYS.map((k) => {
            const c = courseColor(k);
            return `<label class="swatch" style="--sw:${c.bg}" title="${c.name}"><input type="radio" name="color" value="${k}" ${data.color === k ? 'checked' : ''}><span></span></label>`;
          }).join('')}
        </div>
      </div>
      <label class="field span-2">
        <span>上课周次 <i>*</i></span>
        <input name="weeks" value="${esc(data.weeks || `1-${settings.totalWeeks}`)}" placeholder="1-16 / 1-15单 / 2-16双 / 1-8,10-16" required>
        <div class="chip-row">
          <button type="button" class="chip chip-btn" data-weeks-preset="1-${settings.totalWeeks}">全学期</button>
          <button type="button" class="chip chip-btn" data-weeks-preset="1-${settings.totalWeeks}单">单周</button>
          <button type="button" class="chip chip-btn" data-weeks-preset="2-${settings.totalWeeks}双">双周</button>
          <button type="button" class="chip chip-btn" data-weeks-preset="1-8">前八周</button>
          <button type="button" class="chip chip-btn" data-weeks-preset="9-${settings.totalWeeks}">后段周次</button>
        </div>
        <small class="field-hint" id="weeks-preview"></small>
      </label>
      <label class="field span-2"><span>备注</span><textarea name="note" rows="2" placeholder="选填，如调课说明">${esc(data.note)}</textarea></label>
    </form>`;

  openModal({
    title: course ? '编辑课程' : '添加课程',
    body,
    size: 'lg',
    footer: `${course ? `<button class="btn btn-ghost-soft" id="course-delete">${icon('trash', 15)} 删除课程</button>` : ''}<span class="grow"></span><button class="btn" data-modal-close>取消</button><button class="btn btn-primary" id="course-save">${icon('check', 15)} 保存课程</button>`,
    onMount(wrap, close) {
      const form = wrap.querySelector('#course-form');
      const weeksInput = form.querySelector('[name=weeks]');
      const preview = wrap.querySelector('#weeks-preview');
      const updatePreview = () => {
        preview.innerHTML = weekPreviewText(weeksInput.value, settings.totalWeeks);
      };
      weeksInput.addEventListener('input', updatePreview);
      updatePreview();
      wrap.querySelectorAll('[data-weeks-preset]').forEach((btn) => {
        btn.addEventListener('click', () => {
          weeksInput.value = btn.dataset.weeksPreset;
          updatePreview();
        });
      });
      const startSel = form.querySelector('[name=startPeriod]');
      const endSel = form.querySelector('[name=endPeriod]');
      startSel.addEventListener('change', () => {
        if (Number(endSel.value) < Number(startSel.value)) endSel.value = startSel.value;
      });
      endSel.addEventListener('change', () => {
        if (Number(endSel.value) < Number(startSel.value)) startSel.value = endSel.value;
      });

      const submit = () => {
        if (!form.reportValidity()) return;
        const fd = new FormData(form);
        const parsed = parseWeekSpec(fd.get('weeks'));
        if (!parsed.valid) {
          toast(parsed.error, 'error');
          weeksInput.focus();
          return;
        }
        const payload = {
          name: String(fd.get('name') || '').trim(),
          teacher: String(fd.get('teacher') || '').trim(),
          room: String(fd.get('room') || '').trim(),
          campus: String(fd.get('campus') || '').trim(),
          day: Number(fd.get('day')),
          startPeriod: Number(fd.get('startPeriod')),
          endPeriod: Math.max(Number(fd.get('startPeriod')), Number(fd.get('endPeriod'))),
          weeks: normalizeWeekSpec(fd.get('weeks')),
          color: String(fd.get('color') || 'blue'),
          note: String(fd.get('note') || '').trim(),
        };
        if (course) {
          updateCourse(course.id, payload);
          toast('课程已更新', 'success');
        } else {
          createCourse(payload);
          toast('课程已添加', 'success');
        }
        close();
        if (onSaved) onSaved();
      };
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        submit();
      });
      wrap.querySelector('#course-save').addEventListener('click', submit);
      const delBtn = wrap.querySelector('#course-delete');
      if (delBtn) {
        delBtn.addEventListener('click', async () => {
          const ok = await confirmDialog({
            title: '删除课程',
            message: `确定删除「${esc(course.name)}」吗？此操作不可恢复。`,
            confirmText: '删除',
            danger: true,
          });
          if (!ok) return;
          deleteCourse(course.id);
          toast('课程已删除', 'success');
          close();
          if (onSaved) onSaved();
        });
      }
    },
  });
}
