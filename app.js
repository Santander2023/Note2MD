// Inicializar Turndown con soporte de checkboxes
const turndownService = new TurndownService({ headingStyle: 'atx', bulletListMarker: '-' });
turndownService.addRule('taskList', {
  filter: (node) => node.nodeName === 'LI' && node.querySelector('input[type="checkbox"]'),
  replacement: (content, node) => {
    const checked = node.querySelector('input[type="checkbox"]').checked;
    return `${checked ? '- [x]' : '- [ ]'} ${content.replace(/^\s*/, '')}\n`;
  }
});

// Estado de notas
let notes = [];
try {
  const storedNotes = JSON.parse(localStorage.getItem('note2md_mobile_notes') || 'null');
  notes = Array.isArray(storedNotes) ? storedNotes.map((note) => ({ ...note, folderPath: note.folderPath ?? note.folder ?? '', tags: Array.isArray(note.tags) ? note.tags : [] })) : [];
} catch { notes = []; }
if (!notes.length) notes = [
  {
    id: Date.now(),
    title: 'Nota Móvil Dinámica',
    content: `<h1>📱 Note2MD Mobile</h1>
<p>Desliza el dedo hacia la <b>izquierda o derecha</b> para cambiar entre el editor, el código Markdown, la vista previa y los Rayos-X.</p>
<ul>
  <li><input type="checkbox" checked> Pulsa el botón flotante <b>⚡</b> para insertar bloques.</li>
  <li><input type="checkbox"> Usa <b>✨</b> arriba para traducir al inglés o portugués.</li>
  <li><input type="checkbox"> Toca <b>🎙️</b> para dictar con tu voz.</li>
</ul>`,
    updatedAt: 'Hoy'
  }
];
let activeNoteId = notes[0].id;
let currentTab = 0;
let showingTrash = false;
let trashNotes = [];
let noteVersions = [];
try { trashNotes = JSON.parse(localStorage.getItem('note2md_mobile_trash') || '[]'); if (!Array.isArray(trashNotes)) trashNotes = []; } catch { trashNotes = []; }
try { noteVersions = JSON.parse(localStorage.getItem('note2md_mobile_versions') || '[]'); if (!Array.isArray(noteVersions)) noteVersions = []; } catch { noteVersions = []; }
function saveTrash() { localStorage.setItem('note2md_mobile_trash', JSON.stringify(trashNotes)); saveAutomaticBackup(); }
function saveVersions() { localStorage.setItem('note2md_mobile_versions', JSON.stringify(noteVersions)); saveAutomaticBackup(); }
function saveVersion(note, reason = 'Versión manual', force = false) {
  if (!note) return;
  const last = noteVersions.find((version) => version.noteId === note.id);
  if (!force && last && last.content === note.content && last.title === note.title) return;
  noteVersions.unshift({ id: String(note.id) + '-' + Date.now(), noteId: note.id, title: note.title || 'Sin título', content: note.content || '', folderPath: note.folderPath ?? note.folder ?? '', tags: Array.isArray(note.tags) ? [...note.tags] : [], favorite: Boolean(note.favorite), savedAt: new Date().toISOString(), reason });
  const keepIds = new Set(noteVersions.filter((version) => version.noteId === note.id).slice(0, 20).map((version) => version.id));
  noteVersions = noteVersions.filter((version) => version.noteId !== note.id || keepIds.has(version.id));
  saveVersions();
}


const AUTO_BACKUP_KEY = 'note2md_mobile_auto_backups';
const AUTO_BACKUP_ENABLED_KEY = 'note2md_mobile_auto_backup_enabled';
function saveAutomaticBackup(force = false) {
  if (localStorage.getItem(AUTO_BACKUP_ENABLED_KEY) === 'false') return;
  try {
    const snapshots = JSON.parse(localStorage.getItem(AUTO_BACKUP_KEY) || '[]');
    const last = snapshots[0];
    if (!force && last && Date.now() - Date.parse(last.savedAt) < 15 * 60 * 1000) return;
    snapshots.unshift({
      savedAt: new Date().toISOString(),
      notes: JSON.parse(JSON.stringify(notes)),
      trashNotes: JSON.parse(JSON.stringify(trashNotes)),
      noteVersions: JSON.parse(JSON.stringify(noteVersions))
    });
    localStorage.setItem(AUTO_BACKUP_KEY, JSON.stringify(snapshots.slice(0, 10)));
    const status = document.getElementById('auto-backup-status');
    if (status) status.textContent = 'Último respaldo: ' + new Date().toLocaleString();
  } catch (error) {
    console.warn('No se pudo crear el respaldo automático local', error);
    showToast('Almacenamiento lleno: exporta un respaldo manual');
  }
}


const PIN_CONFIG_KEY = 'note2md_mobile_pin_config';
const PIN_LOCK_KEY = 'note2md_mobile_pin_enabled';
function bytesToBase64(bytes) { return btoa(String.fromCharCode(...new Uint8Array(bytes))); }
async function hashPin(pin, salt) {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 150000, hash: 'SHA-256' }, material, 256);
  return bytesToBase64(bits);
}
async function verifyPin(pin) {
  try {
    const config = JSON.parse(localStorage.getItem(PIN_CONFIG_KEY) || 'null');
    if (!config?.salt || !config?.hash) return false;
    const salt = Uint8Array.from(atob(config.salt), (char) => char.charCodeAt(0));
    return await hashPin(pin, salt) === config.hash;
  } catch { return false; }
}
function showPinScreen() {
  const screen = document.getElementById('pin-lock-screen');
  if (screen) { screen.hidden = false; document.getElementById('pin-unlock-input')?.focus(); }
}
function hidePinScreen() {
  const screen = document.getElementById('pin-lock-screen');
  if (screen) screen.hidden = true;
}
async function setupPin() {
  const first = prompt('Crea un PIN de 4 a 8 dígitos:');
  if (first === null) return;
  if (!/^\\d{4,8}$/.test(first)) return showToast('El PIN debe tener entre 4 y 8 dígitos');
  const second = prompt('Repite el PIN para confirmarlo:');
  if (first !== second) return showToast('Los PIN no coinciden');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await hashPin(first, salt);
  localStorage.setItem(PIN_CONFIG_KEY, JSON.stringify({ salt: bytesToBase64(salt), hash, createdAt: new Date().toISOString() }));
  localStorage.setItem(PIN_LOCK_KEY, 'true');
  showPinScreen();
  showToast('Bloqueo con PIN activado');
}
async function managePin() {
  const enabled = localStorage.getItem(PIN_LOCK_KEY) === 'true';
  if (!enabled) return setupPin();
  const current = prompt('Introduce tu PIN actual para desactivar el bloqueo:');
  if (current === null) return;
  if (!await verifyPin(current)) return showToast('PIN incorrecto');
  localStorage.removeItem(PIN_CONFIG_KEY);
  localStorage.setItem(PIN_LOCK_KEY, 'false');
  showToast('Bloqueo con PIN desactivado');
}
document.getElementById('btn-manage-pin')?.addEventListener('click', managePin);
document.getElementById('btn-auto-backup')?.addEventListener('click', () => {
  const enabled = localStorage.getItem(AUTO_BACKUP_ENABLED_KEY) !== 'false';
  localStorage.setItem(AUTO_BACKUP_ENABLED_KEY, enabled ? 'false' : 'true');
  if (!enabled) saveAutomaticBackup(true);
  document.getElementById('btn-auto-backup').textContent = enabled ? 'Activar' : 'Desactivar';
  showToast(enabled ? 'Respaldo automático pausado' : 'Respaldo automático activado');
});
document.getElementById('btn-restore-auto-backup')?.addEventListener('click', () => {
  let snapshots = [];
  try { snapshots = JSON.parse(localStorage.getItem(AUTO_BACKUP_KEY) || '[]'); } catch {}
  if (!snapshots.length) return showToast('Todavía no hay respaldos automáticos');
  const snapshot = snapshots[0];
  if (!confirm('Se restaurará la copia automática del ' + new Date(snapshot.savedAt).toLocaleString() + '. Las notas actuales serán reemplazadas. ¿Continuar?')) return;
  notes = Array.isArray(snapshot.notes) ? snapshot.notes : [];
  trashNotes = Array.isArray(snapshot.trashNotes) ? snapshot.trashNotes : [];
  noteVersions = Array.isArray(snapshot.noteVersions) ? snapshot.noteVersions : [];
  saveTrash(); saveVersions(); saveNotes();
  if (!notes.length) return showToast('El respaldo no contiene notas');
  activeNoteId = notes[0].id; selectNote(activeNoteId); renderNotesList();
  showToast('Respaldo automático restaurado');
});
document.getElementById('btn-pin-unlock')?.addEventListener('click', async () => {
  const input = document.getElementById('pin-unlock-input');
  if (!await verifyPin(input.value)) { input.value = ''; showToast('PIN incorrecto'); return; }
  input.value = ''; hidePinScreen();
});
document.getElementById('pin-unlock-input')?.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') document.getElementById('btn-pin-unlock')?.click();
});
if (localStorage.getItem(PIN_LOCK_KEY) === 'true' && localStorage.getItem(PIN_CONFIG_KEY)) showPinScreen();
document.addEventListener('visibilitychange', () => {
  if (document.hidden && localStorage.getItem(PIN_LOCK_KEY) === 'true') {
    window.note2mdShouldRelock = true;
  } else if (!document.hidden && window.note2mdShouldRelock) {
    window.note2mdShouldRelock = false;
    showPinScreen();
  }
});
const autoBackupToggle = document.getElementById('btn-auto-backup');
if (autoBackupToggle) autoBackupToggle.textContent = localStorage.getItem(AUTO_BACKUP_ENABLED_KEY) === 'false' ? 'Activar' : 'Desactivar';



const NOTE_REMINDERS_KEY = 'note2md_note_reminders';
function getNoteReminderMap() {
  try { return JSON.parse(localStorage.getItem(NOTE_REMINDERS_KEY) || '{}'); } catch { return {}; }
}
function noteNotificationId(noteId) {
  let hash = 0; for (const char of String(noteId)) hash = ((hash << 5) - hash + char.charCodeAt(0)) | 0;
  return Math.abs(hash % 2000000000) + 1;
}
async function setNoteReminder(note) {
  if (!note) return;
  const current = getNoteReminderMap();
  const suggested = new Date(Date.now() + 60 * 60 * 1000);
  const dateValue = prompt('Fecha y hora del recordatorio (AAAA-MM-DD HH:MM):', suggested.getFullYear() + '-' + String(suggested.getMonth()+1).padStart(2,'0') + '-' + String(suggested.getDate()).padStart(2,'0') + ' ' + String(suggested.getHours()).padStart(2,'0') + ':' + String(suggested.getMinutes()).padStart(2,'0'));
  if (dateValue === null) return;
  const parsed = new Date(dateValue.replace(' ', 'T') + ':00');
  if (Number.isNaN(parsed.getTime()) || parsed <= new Date()) return showToast('Elige una fecha y hora futura válida');
  const id = noteNotificationId(note.id);
  if (!window.Note2MDNative?.scheduleNoteReminder) return showToast('Los recordatorios requieren la versión Android de Note2MD');
  try {
    await window.Note2MDNative.scheduleNoteReminder(id, note.title || 'Nota de Note2MD', parsed.toISOString());
    current[note.id] = { at: parsed.toISOString(), notificationId: id };
    localStorage.setItem(NOTE_REMINDERS_KEY, JSON.stringify(current));
    showToast('Recordatorio programado');
  } catch (error) { console.error(error); showToast('No se pudo programar el recordatorio'); }
}
async function cancelNoteReminder(note) {
  if (!note) return;
  const current = getNoteReminderMap(), reminder = current[note.id];
  if (!reminder) return showToast('Esta nota no tiene recordatorio');
  try { await window.Note2MDNative?.cancelNoteReminder?.(reminder.notificationId); } catch {}
  delete current[note.id]; localStorage.setItem(NOTE_REMINDERS_KEY, JSON.stringify(current));
  showToast('Recordatorio cancelado');
}
document.getElementById('btn-note-reminder')?.addEventListener('click', async () => {
  const note = notes.find((item) => item.id === activeNoteId); if (!note) return;
  if (getNoteReminderMap()[note.id]) {
    if (confirm('Esta nota ya tiene un recordatorio. ¿Quieres cancelarlo?')) await cancelNoteReminder(note);
  } else await setNoteReminder(note);
});
document.getElementById('btn-note-lock')?.addEventListener('click', async () => {
  const note = notes.find((item) => item.id === activeNoteId); if (!note) return;
  if (localStorage.getItem(PIN_LOCK_KEY) !== 'true' || !localStorage.getItem(PIN_CONFIG_KEY)) {
    showToast('Primero configura el PIN en Seguridad y respaldos'); return;
  }
  if (note.locked) {
    const pin = prompt('Introduce el PIN para desbloquear esta nota:');
    if (pin === null) return;
    if (!await verifyPin(pin)) return showToast('PIN incorrecto');
    note.locked = false; saveNotes(); selectNote(note.id); showToast('Nota desbloqueada');
  } else {
    const pin = prompt('Confirma tu PIN para bloquear esta nota:');
    if (pin === null) return;
    if (!await verifyPin(pin)) return showToast('PIN incorrecto');
    note.locked = true; saveNotes();
    editor.innerHTML = '<p>🔒 Esta nota está bloqueada. Desbloquéala para ver su contenido.</p>';
    noteTitleInput.value = '🔒 Nota bloqueada';
    document.getElementById('btn-note-lock').textContent = '🔓';
    renderNotesList(); updateAll();
    showToast('Nota bloqueada para evitar accesos casuales');
  }
});

// Elementos principales
const swipeTrack = document.getElementById('swipe-track');
const navIndicator = document.getElementById('nav-indicator');
const navItems = document.querySelectorAll('.nav-item');
const editor = document.getElementById('editor');
const noteTitleInput = document.getElementById('note-title');
const markdownOutput = document.getElementById('markdown-output');
const renderedPreview = document.getElementById('rendered-preview');
const insightsView = document.getElementById('insights-view');
const drawer = document.getElementById('drawer');
const bottomSheet = document.getElementById('bottom-sheet');
const backdrop = document.getElementById('backdrop');

// Feedback háptico ligero (vibración en Android) + Toast
function vibrate(ms = 12) {
  if (navigator.vibrate) navigator.vibrate(ms);
}

function escapeHTML(value) {
  return String(value).replace(/[&<>\"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '\"': '&quot;', "'": '&#39;' }[char]));
}

function showToast(msg) {
  const toast = document.getElementById('toast');
  toast.textContent = msg;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 2200);
}

// Navegación dinámica entre pestañas + Swipe táctil
function goToTab(index) {
  currentTab = Math.max(0, Math.min(3, index));
  swipeTrack.style.transform = `translateX(-${currentTab * 25}%)`;
  navIndicator.style.transform = `translateX(${currentTab * 100}%)`;
  navItems.forEach((btn, i) => btn.classList.toggle('active', i === currentTab));
  document.getElementById('format-strip').style.display = currentTab === 0 ? 'flex' : 'none';
  vibrate(8);
}

navItems.forEach((btn) => {
  btn.addEventListener('click', () => goToTab(Number(btn.dataset.tab)));
});

// Detección de gestos Swipe (deslizar con el dedo)
let touchStartX = 0;
let touchStartY = 0;
const viewport = document.getElementById('swipe-viewport');

viewport.addEventListener('touchstart', (e) => {
  touchStartX = e.changedTouches[0].screenX;
  touchStartY = e.changedTouches[0].screenY;
}, { passive: true });

viewport.addEventListener('touchend', (e) => {
  const dx = e.changedTouches[0].screenX - touchStartX;
  const dy = e.changedTouches[0].screenY - touchStartY;
  // Solo cambiar pestaña si el deslizamiento horizontal es claro
  if (Math.abs(dx) > 65 && Math.abs(dx) > Math.abs(dy) * 1.4) {
    if (dx < 0 && currentTab < 3) goToTab(currentTab + 1);
    if (dx > 0 && currentTab > 0) goToTab(currentTab - 1);
  }
}, { passive: true });

// Control de Drawer y Bottom Sheet
function closeAllOverlays() {
  drawer.classList.remove('open');
  bottomSheet.classList.remove('open');
  backdrop.classList.add('hidden');
}

backdrop.addEventListener('click', closeAllOverlays);
document.getElementById('btn-close-sheet')?.addEventListener('click', closeAllOverlays);
document.querySelector('.sheet-handle')?.addEventListener('click', closeAllOverlays);

document.getElementById('btn-open-drawer').addEventListener('click', () => {
  vibrate();
  drawer.classList.add('open');
  backdrop.classList.remove('hidden');
});
document.getElementById('btn-close-drawer').addEventListener('click', closeAllOverlays);

function openSheet(mode) {
  vibrate();
  document.getElementById('sheet-insert-content').classList.toggle('hidden', mode !== 'insert');
  document.getElementById('sheet-tools-content').classList.toggle('hidden', mode !== 'tools');
  document.getElementById('sheet-calendar-content').classList.toggle('hidden', mode !== 'calendar');
  bottomSheet.classList.add('open');
  backdrop.classList.remove('hidden');
}

document.getElementById('fab-insert').addEventListener('click', () => openSheet('insert'));
document.getElementById('btn-open-tools').addEventListener('click', () => openSheet('tools'));

saveAutomaticBackup(true);


/* Nota diaria: una nota por fecha local, sin duplicados. */
function getLocalDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}
document.getElementById('btn-daily-note')?.addEventListener('click', () => {
  const today = getLocalDateKey();
  let daily = notes.find((note) => note.dailyDate === today);
  if (!daily) {
    const readableDate = new Date().toLocaleDateString('es', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
    daily = {
      id: Date.now(),
      title: 'Diario · ' + readableDate,
      dailyDate: today,
      folderPath: 'Diario',
      tags: ['diario'],
      favorite: false,
      content: '<h1>' + escapeHTML(readableDate) + '</h1><h2>Lo importante de hoy</h2><p><br></p><h2>Ideas y aprendizajes</h2><p><br></p><h2>Para mañana</h2><ul><li><input type="checkbox"> <span>Una cosa que quiero hacer</span></li></ul>',
      updatedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };
    notes.unshift(daily);
    saveNotes();
    showToast('Tu nota diaria está lista');
  } else {
    showToast('Abriendo tu nota de hoy');
  }
  showingTrash = false;
  selectNote(daily.id);
  renderNotesList();
  closeAllOverlays();
});


/* Calendario local: muestra fechas con notas y permite abrirlas. */
let calendarMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
let calendarSelectedDate = getLocalDateKey();
function noteCalendarDate(note) {
  const candidate = note.dailyDate || note.createdAt || note.dateCreated || note.date;
  return typeof candidate === 'string' && /^\\d{4}-\\d{2}-\\d{2}/.test(candidate) ? candidate.slice(0, 10) : '';
}
function renderNotesCalendar() {
  const grid = document.getElementById('calendar-grid');
  const label = document.getElementById('calendar-month-label');
  if (!grid || !label) return;
  label.textContent = calendarMonth.toLocaleDateString('es', { month: 'long', year: 'numeric' });
  const year = calendarMonth.getFullYear();
  const month = calendarMonth.getMonth();
  const firstOffset = (new Date(year, month, 1).getDay() + 6) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  const datedNotes = new Set(notes.map(noteCalendarDate).filter(Boolean));
  grid.innerHTML = '';
  for (let i = 0; i < firstOffset; i++) {
    const blank = document.createElement('span'); blank.className = 'calendar-empty'; grid.appendChild(blank);
  }
  for (let day = 1; day <= days; day++) {
    const date = year + '-' + String(month + 1).padStart(2, '0') + '-' + String(day).padStart(2, '0');
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'calendar-day';
    if (date === getLocalDateKey()) button.classList.add('today');
    if (date === calendarSelectedDate) button.classList.add('selected');
    if (datedNotes.has(date)) button.classList.add('has-notes');
    button.textContent = String(day);
    button.addEventListener('click', () => { calendarSelectedDate = date; renderNotesCalendar(); renderCalendarDayNotes(); });
    grid.appendChild(button);
  }
  renderCalendarDayNotes();
}
function renderCalendarDayNotes() {
  const target = document.getElementById('calendar-day-notes');
  if (!target) return;
  const found = notes.filter(note => noteCalendarDate(note) === calendarSelectedDate);
  const readable = new Date(calendarSelectedDate + 'T12:00:00').toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  target.innerHTML = '<strong>' + escapeHTML(readable) + '</strong>';
  if (!found.length) {
    const empty = document.createElement('small'); empty.textContent = 'No hay notas fechadas para este día.'; target.appendChild(empty); return;
  }
  found.forEach(note => {
    const button = document.createElement('button'); button.type = 'button'; button.className = 'calendar-note-link';
    button.textContent = note.title || 'Sin título';
    button.addEventListener('click', () => { showingTrash = false; selectNote(note.id); closeAllOverlays(); });
    target.appendChild(button);
  });
}
document.getElementById('btn-open-calendar')?.addEventListener('click', () => {
  showingTrash = false; calendarMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  calendarSelectedDate = getLocalDateKey(); renderNotesCalendar(); openSheet('calendar'); closeDrawerOnly();
});
document.getElementById('calendar-prev')?.addEventListener('click', () => { calendarMonth.setMonth(calendarMonth.getMonth() - 1); renderNotesCalendar(); });
document.getElementById('calendar-next')?.addEventListener('click', () => { calendarMonth.setMonth(calendarMonth.getMonth() + 1); renderNotesCalendar(); });
function closeDrawerOnly() { drawer.classList.remove('open'); }


// Gestión de múltiples notas
function saveNotes() {
  localStorage.setItem('note2md_mobile_notes', JSON.stringify(notes));
  saveAutomaticBackup();
  document.getElementById('save-badge').textContent = '● Guardado';
}

function renderNotesList(filter = document.getElementById('search-notes')?.value || '') {
  const list = document.getElementById('notes-list');
  const folderFilter = document.getElementById('folder-filter')?.value || '';
  const searchScope = document.getElementById('search-scope')?.value || 'all';
  const favoritesOnly = document.getElementById('favorites-only')?.checked || false;
  const query = filter.trim().toLocaleLowerCase();
  list.innerHTML = '';
  const folders = [...new Set(notes.map((n) => n.folderPath ?? n.folder).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const folderSelect = document.getElementById('folder-filter');
  if (folderSelect) {
    const previous = folderSelect.value;
    folderSelect.innerHTML = '<option value="">Todas las carpetas</option>' +
      folders.map((folder) => `<option value="${escapeHTML(folder)}">${escapeHTML(folder)}</option>`).join('');
    folderSelect.value = folders.includes(previous) ? previous : '';
  }
  const sourceNotes = showingTrash ? trashNotes : notes;
  const visibleNotes = sourceNotes.filter((note) => {
    const contentText = document.createElement('div');
    contentText.innerHTML = note.content || '';
    const searchable = searchScope === 'title' ? (note.title || '') : searchScope === 'content' ? (contentText.textContent || '') : `${note.title || ''} ${contentText.textContent || ''} ${(note.tags || []).join(' ')}`;
    const matches = searchable.toLocaleLowerCase().includes(query);
    const path = note.folderPath ?? note.folder ?? '';
    return matches && (!folderFilter || path === folderFilter) && (!favoritesOnly || Boolean(note.favorite));
  });
  visibleNotes.forEach((note) => {
    const li = document.createElement('li');
    li.className = `note-item ${note.id === activeNoteId ? 'active' : ''}`;
    const details = document.createElement('div');
    details.className = 'note-item-details';
    const title = document.createElement('div');
    title.className = 'note-item-title';
    title.textContent = `${note.locked ? '🔒 ' : ''}${note.favorite ? '★ ' : ''}${note.title || 'Sin título'}`;
    const date = document.createElement('div');
    date.className = 'note-item-date';
    date.textContent = [(note.folderPath ?? note.folder ?? '') || 'Sin carpeta', (note.tags || []).map((tag) => `#${tag}`).join(' '), note.updatedAt || ''].filter(Boolean).join(' · ');
    details.append(title, date);
    li.appendChild(details);

    const actions = document.createElement('div');
    actions.className = 'note-item-actions';
    if (showingTrash) {
      const restore = document.createElement('button');
      restore.className = 'note-action-btn'; restore.type = 'button'; restore.textContent = '↩️';
      restore.addEventListener('click', (event) => {
        event.stopPropagation();
        trashNotes = trashNotes.filter((item) => item.id !== note.id);
        delete note.deletedAt; notes.unshift(note); saveTrash(); saveNotes(); renderNotesList();
        showToast('Nota restaurada');
      });
      const destroy = document.createElement('button');
      destroy.className = 'note-action-btn'; destroy.type = 'button'; destroy.textContent = '✖';
      destroy.addEventListener('click', (event) => {
        event.stopPropagation();
        if (!confirm('¿Eliminar esta nota definitivamente? Esta acción no se puede deshacer.')) return;
        trashNotes = trashNotes.filter((item) => item.id !== note.id);
        noteVersions = noteVersions.filter((version) => version.noteId !== note.id);
        saveTrash(); saveVersions(); renderNotesList(); showToast('Nota eliminada definitivamente');
      });
      actions.append(restore, destroy);
    }
    const favorite = document.createElement('button');
    favorite.className = 'note-action-btn favorite-note-btn';
    if (showingTrash) favorite.hidden = true;
    favorite.type = 'button';
    favorite.textContent = note.favorite ? '★' : '☆';
    favorite.setAttribute('aria-label', note.favorite ? 'Quitar de favoritos' : 'Marcar favorito');
    favorite.addEventListener('click', (event) => {
      event.stopPropagation();
      note.favorite = !note.favorite;
      saveNotes();
      renderNotesList();
    });
    const folder = document.createElement('select');
    folder.className = 'note-folder-select';
    if (showingTrash) folder.hidden = true;
    folder.setAttribute('aria-label', 'Carpeta de la nota');
    folder.innerHTML = '<option value="">Sin carpeta</option>' +
      folders.map((name) => `<option value="${escapeHTML(name)}">${escapeHTML(name)}</option>`).join('');
    folder.value = note.folderPath ?? note.folder ?? '';
    folder.addEventListener('click', (event) => event.stopPropagation());
    folder.addEventListener('change', (event) => {
      note.folderPath = event.target.value;
      delete note.folder;
      saveNotes();
      renderNotesList();
    });
    actions.append(favorite, folder);
    if (!showingTrash && notes.length > 0) {
      const remove = document.createElement('button');
      remove.className = 'note-action-btn delete-note-btn';
      remove.type = 'button';
      remove.textContent = '🗑️';
      remove.setAttribute('aria-label', 'Eliminar nota');
      actions.appendChild(remove);
    }
    li.appendChild(actions);
    li.addEventListener('click', (event) => {
      if (event.target.closest('.delete-note-btn')) {
        if (!confirm(`¿Eliminar "${note.title || 'Sin título'}"?`)) return;
        saveVersion(note, 'Antes de enviar a la papelera', true);
        notes = notes.filter((n) => n.id !== note.id);
        note.deletedAt = new Date().toISOString();
        trashNotes.unshift(note);
        if (activeNoteId === note.id) activeNoteId = notes[0]?.id;
        saveTrash(); saveNotes();
        if (activeNoteId != null) selectNote(activeNoteId);
        else renderNotesList();
        showToast('Nota movida a la papelera');
      } else if (!showingTrash && !event.target.closest('.note-item-actions')) {
        selectNote(note.id);
        closeAllOverlays();
      }
    });
    list.appendChild(li);
  });
  if (!visibleNotes.length) {
    const empty = document.createElement('li');
    empty.className = 'notes-empty';
    empty.textContent = query ? 'No se encontraron documentos' : 'No hay documentos en esta carpeta';
    list.appendChild(empty);
  }
}

async function selectNote(id) {
  const note = notes.find((n) => n.id === id);
  if (!note) return;
  if (note.locked) {
    const pin = prompt('Esta nota está bloqueada. Introduce tu PIN:');
    if (pin === null || !await verifyPin(pin)) { showToast('No se pudo desbloquear la nota'); return; }
    note.locked = false; saveNotes();
  }
  activeNoteId = id;
  noteTitleInput.value = note.title;
  const tagsInput = document.getElementById('note-tags');
  if (tagsInput) tagsInput.value = (note.tags || []).join(', ');
  editor.innerHTML = DOMPurify.sanitize(note.content || '');
  document.getElementById('btn-note-lock').textContent = note.locked ? '🔓' : '🔒';
  document.getElementById('btn-note-reminder').textContent = getNoteReminderMap()[note.id] ? '🔔✓' : '🔔';
  renderNotesList();
  updateAll();
}

document.getElementById('btn-new-note').addEventListener('click', () => {
  const newNote = {
    id: Date.now(),
    title: `Nota #${notes.length + 1}`,
    folderPath: '',
    tags: [],
    favorite: false,
    content: '<p>Escribe aquí...</p>',
    updatedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  };
  notes.unshift(newNote);
  saveNotes();
  selectNote(newNote.id);
  closeAllOverlays();
  showToast('✨ Nueva nota creada');
});

document.getElementById('search-notes').addEventListener('input', (e) => renderNotesList(e.target.value));
document.getElementById('folder-filter').addEventListener('change', () => renderNotesList());
document.getElementById('search-scope').addEventListener('change', () => renderNotesList());
document.getElementById('favorites-only').addEventListener('change', () => renderNotesList());

document.getElementById('btn-favorites-view')?.addEventListener('click', () => {
  if (showingTrash) return;
  const checkbox = document.getElementById('favorites-only');
  const active = !checkbox.checked;
  checkbox.checked = active;
  document.getElementById('search-notes').value = '';
  document.getElementById('folder-filter').value = '';
  document.getElementById('documents-heading').textContent = active ? '★ FAVORITOS' : 'TUS DOCUMENTOS';
  document.getElementById('btn-favorites-view').setAttribute('aria-pressed', String(active));
  renderNotesList('');
  showToast(active ? 'Mostrando tus notas favoritas' : 'Mostrando todos tus documentos');
});
document.getElementById('note-tags').addEventListener('change', (event) => {
  const current = notes.find((note) => note.id === activeNoteId);
  if (!current) return;
  current.tags = [...new Set(event.target.value.split(',').map((tag) => tag.trim().replace(/^#/, '').slice(0, 24)).filter(Boolean))].slice(0, 12);
  saveNotes();
  renderNotesList();
  showToast('Etiquetas guardadas');
});
document.getElementById('btn-new-folder').addEventListener('click', () => {
  const name = prompt('Nombre de la nueva carpeta:');
  if (!name || !name.trim()) return;
  const folder = name.trim().split('/').map((part) => part.trim()).filter(Boolean).slice(0, 5).join('/').slice(0, 120);
  if (!folder) return;
  if (notes.some((note) => (note.folderPath ?? note.folder ?? '') === folder)) {
    document.getElementById('folder-filter').value = folder;
    renderNotesList();
    return showToast('Esa carpeta ya existe');
  }
  const current = notes.find((note) => note.id === activeNoteId);
  if (current) current.folderPath = folder;
  saveNotes();
  renderNotesList();
  showToast(`Carpeta "${folder}" creada`);
});

function openNoteHistory() {
  const current = notes.find((note) => note.id === activeNoteId);
  if (!current) return showToast('No hay una nota seleccionada');
  const versions = noteVersions.filter((version) => version.noteId === current.id);
  if (!versions.length) return showToast('Aún no hay versiones guardadas');
  const summary = versions.map((version, index) => (index + 1) + '. ' + new Date(version.savedAt).toLocaleString() + ' - ' + version.reason).join(String.fromCharCode(10));
  const choice = prompt('Historial de ' + (current.title || 'Sin título') + String.fromCharCode(10,10) + summary + String.fromCharCode(10,10) + 'Escribe el número de la versión que quieres recuperar:');
  if (choice === null || !choice.trim()) return;
  const index = Number(choice) - 1;
  if (!Number.isInteger(index) || index < 0 || index >= versions.length) return showToast('Número de versión no válido');
  if (!confirm('Se guardará la versión actual y se restaurará la seleccionada. ¿Continuar?')) return;
  saveVersion(current, 'Antes de restaurar historial', true);
  const selected = versions[index];
  current.title = selected.title; current.content = selected.content; current.folderPath = selected.folderPath || '';
  current.tags = Array.isArray(selected.tags) ? [...selected.tags] : []; current.favorite = Boolean(selected.favorite);
  current.updatedAt = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  saveNotes(); selectNote(current.id); showToast('Versión restaurada');
}
document.getElementById('btn-save-version')?.addEventListener('click', () => {
  const current = notes.find((note) => note.id === activeNoteId); if (!current) return;
  current.title = noteTitleInput.value; current.content = editor.innerHTML;
  saveVersion(current, 'Guardado manual', true); showToast('Versión guardada en el historial');
});
document.getElementById('btn-note-history')?.addEventListener('click', openNoteHistory);
document.getElementById('btn-trash')?.addEventListener('click', () => {
  showingTrash = !showingTrash;
  document.getElementById('btn-trash').textContent = showingTrash ? 'Volver a documentos' : 'Papelera (' + trashNotes.length + ')';
  document.getElementById('documents-heading').textContent = showingTrash ? 'PAPELERA' : 'TUS DOCUMENTOS';
  document.getElementById('btn-favorites-view').hidden = showingTrash;
  if (showingTrash) {
    document.getElementById('favorites-only').checked = false;
    document.getElementById('btn-favorites-view').setAttribute('aria-pressed', 'false');
  }
  document.getElementById('btn-new-folder').hidden = showingTrash;
  document.getElementById('folder-filter').hidden = showingTrash;
  document.getElementById('note-tags').hidden = showingTrash;
  renderNotesList();
});
// Actualización en vivo
function updateAll() {
  const html = editor.innerHTML;
  const md = turndownService.turndown(html);
  markdownOutput.value = md;
  const wikiMarkdown = md.replace(/\[\[([^\]]+)\]\]/g, (match, title) => {
    const target = notes.find((note) => (note.title || '').trim().toLocaleLowerCase() === title.trim().toLocaleLowerCase());
    return target ? '<a href="#" class="note-wiki-link" data-note-id="' + Number(target.id) + '">' + escapeHTML(title.trim()) + '</a>' : '<span class="note-wiki-missing">' + escapeHTML(title.trim()) + '</span>';
  });
  renderedPreview.innerHTML = DOMPurify.sanitize(marked.parse(wikiMarkdown), { ADD_ATTR: ['data-note-id'] });
  const previewHeadings = [...renderedPreview.querySelectorAll('h1, h2, h3')];
  previewHeadings.forEach((heading, index) => { heading.id = 'note2md-section-' + index; });
  if (previewHeadings.length) {
    const tocItems = previewHeadings.map((heading, index) =>
      '<li class="auto-toc-level-' + heading.tagName.toLowerCase() + '"><a href="#note2md-section-' + index + '">' + escapeHTML(heading.textContent.trim()) + '</a></li>'
    ).join('');
    const toc = document.createElement('nav');
    toc.className = 'auto-toc';
    toc.setAttribute('aria-label', 'Índice automático');
    toc.innerHTML = '<strong>📑 Índice del documento</strong><ol>' + tocItems + '</ol>';
    renderedPreview.prepend(toc);
  }

  const current = notes.find((n) => n.id === activeNoteId);
  if (current && !current.locked) {
    current.content = html;
    current.title = noteTitleInput.value;
    const latestVersion = noteVersions.find((version) => version.noteId === current.id);
    const lastVersionTime = latestVersion ? Date.parse(latestVersion.savedAt) : 0;
    if (current.content !== (latestVersion && latestVersion.content) && Date.now() - lastVersionTime > 300000) saveVersion(current, 'Guardado automático');
    current.updatedAt = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    saveNotes();
  }

  // Mantener el widget de Android actualizado sin exponer notas bloqueadas.
  const widgetNote = notes.find((note) => note.id === activeNoteId && !note.locked)
    || notes.find((note) => note.favorite && !note.locked)
    || notes.find((note) => !note.locked);
  if (widgetNote && window.Note2MDWidget?.update) {
    const holder = document.createElement('div'); holder.innerHTML = widgetNote.content || '';
    const preview = (holder.innerText || holder.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 125);
    const payload = JSON.stringify({ title: widgetNote.title || 'Nota sin título', preview: preview || 'Abre Note2MD para continuar escribiendo.' });
    if (localStorage.getItem('note2md_widget_payload') !== payload) {
      localStorage.setItem('note2md_widget_payload', payload);
      window.Note2MDWidget.update(JSON.parse(payload)).catch((error) => console.warn('No se pudo actualizar el widget', error));
    }
  }

  // Estadísticas rápidas
  const text = editor.innerText.trim();
  const words = text ? text.split(/\s+/).length : 0;
  const bytes = new Blob([md]).size;
  document.getElementById('stat-words').textContent = `${words} pal.`;
  document.getElementById('stat-size').textContent = `${bytes} B`;

  // Rayos-X
  const headings = (md.match(/^#{1,6}\s+.+/gm) || []).length;
  const tasksDone = (md.match(/- \[x\]/gi) || []).length;
  const tasksPending = (md.match(/- \[ \]/g) || []).length;
  const readMin = Math.max(1, Math.ceil(words / 200));

  const freq = {};
  (text.toLowerCase().match(/\b[a-záéíóúñ]{4,}\b/g) || []).forEach((w) => (freq[w] = (freq[w] || 0) + 1));
  const topWords = Object.entries(freq)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([w, c]) => `<span class="keyword-pill">${escapeHTML(w)} (${c})</span>`)
    .join(' ');

  const wordGoal = Math.max(100, Number(localStorage.getItem('note2md_word_goal') || 500));
  const goalProgress = Math.min(100, Math.round((words / wordGoal) * 100));

  // Registro local de actividad: evolución del total de palabras de la biblioteca.
  const activityKey = 'note2md_writing_activity';
  const now = new Date();
  const todayKey = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
  const libraryWords = notes.reduce((total, note) => {
    const holder = document.createElement('div');
    holder.innerHTML = note.content || '';
    const contentText = (holder.innerText || holder.textContent || '').trim();
    return total + (contentText ? contentText.split(/\\s+/).length : 0);
  }, 0);
  let activity = {};
  try { activity = JSON.parse(localStorage.getItem(activityKey) || '{}'); } catch { activity = {}; }
  activity[todayKey] = { words: libraryWords, notes: notes.length };
  const activityDays = Object.keys(activity).sort().slice(-90);
  activity = Object.fromEntries(activityDays.map((day) => [day, activity[day]]));
  localStorage.setItem(activityKey, JSON.stringify(activity));
  const lastSeven = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(); date.setDate(date.getDate() - (6 - index));
    const key = date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
    return { key, label: date.toLocaleDateString(undefined, { weekday: 'short' }).replace('.', ''), words: Number(activity[key]?.words || 0) };
  });
  const chartMax = Math.max(1, ...lastSeven.map((day) => day.words));
  let streak = 0;
  for (let offset = 0; offset < 90; offset++) {
    const date = new Date(); date.setDate(date.getDate() - offset);
    const key = date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
    if (activity[key]) streak++; else break;
  }
  const activeDays = lastSeven.filter((day) => day.words > 0).length;
  const activityBars = lastSeven.map((day) => {
    const height = day.words ? Math.max(6, Math.round(day.words / chartMax * 100)) : 3;
    return '<div class="activity-day"><div class="activity-bar-track"><span style="height:' + height + '%"></span></div><small>' + escapeHTML(day.label) + '</small><b>' + day.words + '</b></div>';
  }).join('');
  insightsView.innerHTML = `
    <div class="writing-goal">
      <div class="writing-goal-head"><div><span>OBJETIVO DE ESCRITURA</span><strong>${words} / ${wordGoal} palabras</strong></div><button id="btn-set-word-goal" type="button">Cambiar</button></div>
      <div class="writing-goal-track"><span style="width:${goalProgress}%"></span></div>
      <small>${goalProgress >= 100 ? 'Objetivo alcanzado. Buen trabajo.' : 'Llevas el ' + goalProgress + '% de tu objetivo'}</small>
    </div>
    <div class="insight-card writing-activity">\n      <div class="activity-heading"><div><h4>Actividad de escritura</h4><p>Palabras en toda tu biblioteca</p></div><span class="activity-streak">🔥 ${streak} días</span></div>\n      <div class="activity-chart">${activityBars}</div>\n      <small class="activity-caption">${activeDays} de los últimos 7 días con actividad · ${libraryWords} palabras actualmente</small>\n    </div>\n    <div class="insights-grid">
      <div class="insight-card"><h4>Palabras</h4><p>${words}</p></div>
      <div class="insight-card"><h4>Lectura Est.</h4><p>~${readMin} min</p></div>
      <div class="insight-card"><h4>Pendientes</h4><p>${tasksPending}</p></div>
      <div class="insight-card"><h4>Completadas</h4><p>${tasksDone}</p></div>
    </div>
    <div class="insight-card">
      <h4>Palabras clave detectadas (${headings} secciones)</h4>
      <div style="margin-top:0.6rem; display:flex; gap:0.4rem; flex-wrap:wrap;">
        ${topWords || '<small style="color:var(--muted)">Escribe más para analizar...</small>'}
      </div>
    </div>
  `;
  document.getElementById('btn-set-word-goal')?.addEventListener('click', () => {
    const next = Number(prompt('¿Cuántas palabras quieres como objetivo para esta nota?', String(wordGoal)));
    if (!Number.isFinite(next) || next < 100 || next > 20000) return showToast('El objetivo debe estar entre 100 y 20.000 palabras');
    localStorage.setItem('note2md_word_goal', String(Math.round(next)));
    updateAll();
  });
}


document.getElementById('btn-insert-wiki-link')?.addEventListener('click', () => {
  const choices = notes.filter((note) => note.id !== activeNoteId);
  if (!choices.length) return showToast('Crea otra nota para enlazarla');
  const menu = choices.map((note, index) => (index + 1) + '. ' + (note.title || 'Sin título')).join(String.fromCharCode(10));
  const answer = prompt('Elige la nota que quieres enlazar:\n' + menu + '\n\nNúmero:');
  if (answer === null) return;
  const target = choices[Number(answer) - 1];
  if (!target) return showToast('Selección no válida');
  editor.focus(); document.execCommand('insertText', false, '[[' + (target.title || 'Sin título') + ']]'); updateAll();
  showToast('Enlace interno insertado');
});
renderedPreview.addEventListener('click', (event) => {
  const link = event.target.closest('[data-note-id]');
  if (!link) return;
  event.preventDefault(); selectNote(Number(link.dataset.noteId)); goToTab(0);
});

editor.addEventListener('input', updateAll);
editor.addEventListener('change', updateAll); // Para checkboxes marcados con el dedo
noteTitleInput.addEventListener('input', () => {
  updateAll();
  renderNotesList();
});

// Barra rápida sobre teclado
document.querySelectorAll('.format-strip button[data-cmd]').forEach((btn) => {
  btn.addEventListener('click', () => {
    vibrate();
    document.execCommand(btn.dataset.cmd, false, btn.dataset.val || null);
    editor.focus();
    updateAll();
  });
});


document.getElementById('btn-insert-link')?.addEventListener('click', () => {
  const url = prompt('Dirección del enlace (https://...)');
  if (!url) return;
  if (!/^https?:\/\//i.test(url.trim())) return showToast('El enlace debe comenzar con https:// o http://');
  editor.focus();
  document.execCommand('createLink', false, url.trim());
  updateAll();
});
document.getElementById('btn-insert-hr')?.addEventListener('click', () => insertBlock('<hr><p><br></p>'));

function insertBlock(html) {
  editor.focus();
  document.execCommand('insertHTML', false, html);
  updateAll();
}

document.getElementById('quick-task').addEventListener('click', () => {
  vibrate();
  insertBlock('<ul><li><input type="checkbox"> Tarea pendiente</li></ul>');
});

document.getElementById('quick-code').addEventListener('click', () => {
  vibrate();
  insertBlock('<pre><code>// código aquí</code></pre><p><br></p>');
});


function createNoteFromTemplate() {
  const templates = [
    { name: 'Nota sencilla', title: 'Nueva nota', content: '<h1>Nueva nota</h1><p>Escribe tus ideas aquí...</p>' },
    { name: 'Reunión', title: 'Reunión', content: '<h1>Reunión</h1><p><b>Fecha:</b> </p><p><b>Participantes:</b> </p><h2>Temas tratados</h2><ul><li></li></ul><h2>Acuerdos</h2><ul><li></li></ul><h2>Próximos pasos</h2><ul><li><input type="checkbox"> </li></ul>' },
    { name: 'Proyecto', title: 'Proyecto', content: '<h1>Proyecto</h1><p><b>Objetivo:</b> </p><h2>Descripción</h2><p></p><h2>Etapas</h2><ul><li><input type="checkbox"> Planificación</li><li><input type="checkbox"> Ejecución</li><li><input type="checkbox"> Revisión</li></ul><h2>Notas</h2><p></p>' },
    { name: 'Estudio', title: 'Apuntes de estudio', content: '<h1>Apuntes de estudio</h1><p><b>Materia:</b> </p><p><b>Fecha:</b> </p><h2>Conceptos clave</h2><ul><li></li></ul><h2>Resumen</h2><p></p><h2>Preguntas</h2><ol><li></li></ol>' },
    { name: 'Diario', title: 'Diario', content: '<h1>Diario</h1><p><b>Fecha:</b> ' + new Date().toLocaleDateString() + '</p><h2>¿Qué pasó hoy?</h2><p></p><h2>¿Qué aprendí?</h2><p></p><h2>Ideas para mañana</h2><ul><li></li></ul>' },
    { name: 'Lista de tareas', title: 'Tareas', content: '<h1>Lista de tareas</h1><h2>Prioridad alta</h2><ul><li><input type="checkbox"> </li></ul><h2>En progreso</h2><ul><li><input type="checkbox"> </li></ul><h2>Completadas</h2><ul><li><input type="checkbox"> </li></ul>' }
  ];
  const menu = templates.map((template, index) => (index + 1) + '. ' + template.name).join(String.fromCharCode(10));
  const choice = prompt('Crear nota desde plantilla:\n' + menu + '\n\nEscribe el número:');
  if (choice === null || !choice.trim()) return;
  const selected = templates[Number(choice) - 1];
  if (!selected) return showToast('Plantilla no válida');
  const newNote = { id: Date.now(), title: selected.title, folderPath: '', tags: [], favorite: false, content: selected.content, updatedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) };
  notes.unshift(newNote);
  saveNotes();
  selectNote(newNote.id);
  closeAllOverlays();
  showToast('Plantilla creada como nueva nota');
}

// Acciones del Bottom Sheet de Inserción
document.querySelectorAll('.tile-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    vibrate(15);
    const action = btn.dataset.action;
    if (action === 'template') { createNoteFromTemplate(); return; }
    closeAllOverlays();
    goToTab(0);
    if (action === 'h1') document.execCommand('formatBlock', false, 'H1');
    if (action === 'h2') document.execCommand('formatBlock', false, 'H2');
    if (action === 'quote') document.execCommand('formatBlock', false, 'BLOCKQUOTE');
    if (action === 'task') insertBlock('<ul><li><input type="checkbox"> Nueva tarea</li></ul>');
    if (action === 'code') insertBlock('<pre><code>console.log("Note2MD");</code></pre><p><br></p>');
    if (action === 'table') insertBlock('<table><tr><th>Item</th><th>Estado</th></tr><tr><td>A</td><td>OK</td></tr></table><p><br></p>');
    if (action === 'date') insertBlock(`<b>📅 ${new Date().toLocaleDateString()}</b> `);
    if (action === 'toc') {
      const headings = editor.querySelectorAll('h1, h2');
      if (!headings.length) return showToast('Agrega títulos H1 o H2 primero');
      let toc = '<h2>📑 Índice</h2><ul>';
      headings.forEach((h) => (toc += `<li>${escapeHTML(h.innerText)}</li>`));
      toc += '</ul><hr>';
      editor.innerHTML = toc + editor.innerHTML;
      updateAll();
      showToast('📑 Índice generado');
    }
  });
});

// Traductor instantáneo
document.getElementById('btn-translate').addEventListener('click', async () => {
  const lang = document.getElementById('target-lang').value;
  const text = markdownOutput.value.trim();
  if (!text) return;

  const btn = document.getElementById('btn-translate');
  btn.textContent = '...';
  try {
    const res = await fetch(
      `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text.slice(0, 500))}&langpair=es|${lang}`
    );
    const data = await res.json();
    if (data.responseData?.translatedText) {
      markdownOutput.value = data.responseData.translatedText;
      renderedPreview.innerHTML = DOMPurify.sanitize(marked.parse(markdownOutput.value));
      document.getElementById('detected-lang').textContent = `MARKDOWN • ${lang.toUpperCase()}`;
      closeAllOverlays();
      goToTab(1);
      showToast(`🌐 Traducido a ${lang.toUpperCase()}`);
    }
  } catch {
    showToast('Sin conexión para traducir');
  } finally {
    btn.textContent = 'Traducir';
  }
});

// Extractor de tareas
document.getElementById('btn-extract-tasks').addEventListener('click', () => {
  const tasks = markdownOutput.value.match(/^- \[[ xX]\].+$/gm);
  if (!tasks) return showToast('No hay tareas en esta nota');
  markdownOutput.value = `# 🎯 Tareas Extraídas\n\n${tasks.join('\n')}`;
  closeAllOverlays();
  goToTab(1);
  showToast('🎯 Tareas aisladas en Markdown');
});

// Modo Zen
document.getElementById('btn-zen').addEventListener('click', () => {
  closeAllOverlays();
  goToTab(0);
  document.body.classList.add('zen-mode');
  document.getElementById('btn-exit-zen').classList.remove('hidden');
});

document.getElementById('btn-exit-zen').addEventListener('click', () => {
  document.body.classList.remove('zen-mode');
  document.getElementById('btn-exit-zen').classList.add('hidden');
});


 // Dictado por voz mejorado
const btnVoice = document.getElementById('btn-voice');
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognition = null;
let recording = false;
if (SpeechRecognition && btnVoice) {
  recognition = new SpeechRecognition();
  recognition.lang = localStorage.getItem('note2md_voice_language') || 'es-BO';
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;
  recognition.onstart = () => {
    recording = true;
    btnVoice.classList.add('recording');
    btnVoice.textContent = '⏹️ Detener';
    showToast('🎙️ Dictado activo');
  };
  recognition.onresult = (event) => {
    let finalText = '';
    let interimText = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const text = event.results[i][0].transcript;
      if (event.results[i].isFinal) finalText += text;
      else interimText += text;
    }
    const status = document.getElementById('voice-status');
    if (status) status.textContent = interimText ? 'Escuchando: ' + interimText : 'Dictado activo';
    if (finalText.trim()) {
      editor.focus();
      insertBlock('<p>' + escapeHTML(finalText.trim()) + '</p>');
    }
  };
  recognition.onerror = (event) => {
    const messages = { 'not-allowed':'Permite el acceso al micrófono en Android.', 'audio-capture':'No se encontró un micrófono.', 'no-speech':'No se detectó voz. Intenta de nuevo.', 'network':'El servicio de reconocimiento no está disponible.' };
    showToast(messages[event.error] || ('Error de dictado: ' + event.error));
  };
  recognition.onend = () => {
    recording = false;
    btnVoice.classList.remove('recording');
    btnVoice.textContent = '🎙️ Dictar';
    const status = document.getElementById('voice-status');
    if (status) status.textContent = 'Dictado detenido';
  };
  btnVoice.addEventListener('click', () => {
    vibrate(20);
    if (recording) recognition.stop();
    else {
      recognition.lang = document.getElementById('voice-language')?.value || localStorage.getItem('note2md_voice_language') || 'es-BO';
      localStorage.setItem('note2md_voice_language', recognition.lang);
      try { recognition.start(); } catch { showToast('El dictado ya está iniciándose.'); }
    }
  });
} else if (btnVoice) {
  btnVoice.addEventListener('click', () => showToast('Este dispositivo no ofrece reconocimiento de voz. Prueba el dictado del teclado Android.'));
}


 // Escáner OCR de imágenes
const ocrInput = document.getElementById('ocr-image-input');
const ocrButton = document.getElementById('btn-ocr-scan');
if (ocrButton && ocrInput) {
  ocrButton.addEventListener('click', () => ocrInput.click());
  ocrInput.addEventListener('change', async () => {
    const file = ocrInput.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) { showToast('Selecciona una imagen válida.'); ocrInput.value=''; return; }
    if (!window.Note2MDOCR?.createWorker) { showToast('El motor OCR no está disponible.'); return; }
    ocrButton.disabled = true;
    ocrButton.textContent = '⏳ Procesando...';
    const status = document.getElementById('ocr-status');
    if (status) status.textContent = 'Preparando reconocimiento...';
    let worker;
    try {
      worker = await window.Note2MDOCR.createWorker('spa', 1, {
        logger: (message) => {
          if (status && message.status) status.textContent = message.status + (message.progress ? ' ' + Math.round(message.progress * 100) + '%' : '');
        }
      });
      const result = await worker.recognize(file);
      const text = result.data.text.trim();
      if (!text) { showToast('No se detectó texto en la imagen.'); return; }
      editor.focus();
      insertBlock('<h2>Texto reconocido (OCR)</h2><p>' + escapeHTML(text).replace(/\n/g, '</p><p>') + '</p>');
      showToast('Texto extraído correctamente');
      closeAllOverlays();
    } catch (error) {
      console.error('OCR error', error);
      showToast('No se pudo leer la imagen. Comprueba tu conexión e inténtalo otra vez.');
    } finally {
      if (worker) await worker.terminate();
      ocrButton.disabled = false;
      ocrButton.textContent = '📷 Escanear imagen (OCR)';
      if (status) status.textContent = 'Puedes seleccionar una foto o tomar una nueva.';
      ocrInput.value = '';
    }
  });
}


function getEditorPlainText() { return (editor.innerText || '').trim(); }
function insertPlainTextAsParagraphs(value) {
  editor.innerHTML = escapeHTML(value).split(/\n{2,}/).map(part => '<p>' + part.replace(/\n/g, '<br>') + '</p>').join('') || '<p><br></p>';
  updateAll();
}
document.getElementById('btn-proofread-local')?.addEventListener('click', () => {
  editor.setAttribute('spellcheck', 'true'); editor.focus();
  showToast('Corrector del teclado activado: revisa las palabras subrayadas.');
});
document.getElementById('btn-clean-writing')?.addEventListener('click', () => {
  const text = getEditorPlainText(); if (!text) return showToast('La nota está vacía.');
  const cleaned = text.replace(/[ \t]+/g, ' ').replace(/ +([,.;!?])/g, '$1').replace(/([.!?])([A-Za-zÁÉÍÓÚÑáéíóúñ])/g, '$1 $2').replace(/\n{3,}/g, '\n\n').trim();
  if (cleaned === text) return showToast('No se encontraron ajustes sencillos.');
  if (!confirm('Se corregirán espacios repetidos y puntuación básica. ¿Aplicar cambios?')) return;
  insertPlainTextAsParagraphs(cleaned); showToast('Texto limpiado. Revisa el resultado.');
});
document.getElementById('btn-make-summary')?.addEventListener('click', () => {
  const text = getEditorPlainText(); if (!text) return showToast('Escribe algo antes de resumir.');
  const sentences = text.split(/(?<=[.!?])\s+/).filter(Boolean);
  const summary = sentences.length <= 3 ? text : sentences.slice(0, Math.max(2, Math.ceil(sentences.length * 0.3))).join(' ');
  insertBlock('<h2>Resumen preliminar</h2><p>' + escapeHTML(summary) + '</p>');
  showToast('Resumen preliminar insertado. Comprueba que conserve el sentido.');
});

// Temas visuales: conserva los temas anteriores y añade modo oscuro completo.
const themeSelect = document.getElementById('theme-select');
function applyTheme(theme, notify = false) {
  const validThemes = ['midnight', 'dark', 'dracula', 'sepia', 'matrix'];
  const selected = validThemes.includes(theme) ? theme : 'midnight';
  document.documentElement.setAttribute('data-theme', selected);
  if (themeSelect) themeSelect.value = selected;
  localStorage.setItem('note2md_mobile_theme', selected);
  if (notify) showToast(selected === 'dark' ? '🌙 Modo oscuro activado' : '☀️ Tema actualizado');
}
themeSelect?.addEventListener('change', (event) => applyTheme(event.target.value, true));


function applyPersonalization() {
  const root=document.documentElement;
  const fontSize=localStorage.getItem('note2md_font_size')||'16';
  const accent=localStorage.getItem('note2md_accent_color')||'#91a88e';
  const lineHeight=localStorage.getItem('note2md_line_height')||'1.65';
  root.style.setProperty('--note-font-size',fontSize+'px');
  root.style.setProperty('--note-line-height',lineHeight);
  root.style.setProperty('--primary',accent);
  const f=document.getElementById('font-size-setting'),a=document.getElementById('accent-color-setting'),l=document.getElementById('line-spacing-setting');
  if(f)f.value=fontSize;if(a)a.value=accent;if(l)l.value=lineHeight;
}
document.getElementById('font-size-setting')?.addEventListener('change',e=>{localStorage.setItem('note2md_font_size',e.target.value);applyPersonalization();});
document.getElementById('accent-color-setting')?.addEventListener('input',e=>{localStorage.setItem('note2md_accent_color',e.target.value);applyPersonalization();});
document.getElementById('line-spacing-setting')?.addEventListener('change',e=>{localStorage.setItem('note2md_line_height',e.target.value);applyPersonalization();});
applyPersonalization();

// Temporizador Pomodoro
let timer = null;
let secs = 25 * 60;
const btnTimer = document.getElementById('btn-focus-timer');
btnTimer.addEventListener('click', () => {
  if (timer) {
    clearInterval(timer);
    timer = null;
    secs = 25 * 60;
    btnTimer.textContent = '25:00 ▶';
    return;
  }
  showToast('⏱️ Temporizador de enfoque iniciado');
  timer = setInterval(() => {
    secs--;
    const m = String(Math.floor(secs / 60)).padStart(2, '0');
    const s = String(secs % 60).padStart(2, '0');
    btnTimer.textContent = `${m}:${s} ⏸`;
    if (secs <= 0) {
      clearInterval(timer);
      vibrate([200, 100, 200]);
      showToast('🎉 ¡Sesión completada!');
    }
  }, 1000);
});

// Copiar, Descargar y Compartir nativo Android
document.getElementById('btn-copy').addEventListener('click', async () => {
  await navigator.clipboard.writeText(markdownOutput.value);
  vibrate();
  showToast('📋 Markdown copiado');
});

function downloadText() {
  const text = editor.innerText || '';
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  const slug = (noteTitleInput.value || 'nota').toLowerCase().replace(/[^a-z0-9]+/g, '-');
  a.download = `${slug}.txt`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  showToast(`⬇ Descargado ${slug}.txt`);
}

function downloadMD() {
  const blob = new Blob([markdownOutput.value], { type: 'text/markdown;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  const slug = (noteTitleInput.value || 'nota').toLowerCase().replace(/[^a-z0-9]+/g, '-');
  a.download = `${slug}.md`;
  a.click();
  showToast(`⬇ Descargado ${slug}.md`);
}

document.getElementById('btn-download').addEventListener('click', downloadMD);

async function downloadPDF() {
  const PDF = window.Note2MDPDF;
  if (!PDF) return showToast('No se pudo cargar el exportador PDF');
  try {
    const pdf = new PDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const title = (noteTitleInput.value || 'Nota sin título').trim();
    const preview = renderedPreview.cloneNode(true);
    preview.querySelector('.auto-toc')?.remove();
    const bodyText = (preview.innerText || editor.innerText || '').replace(/\\n{3,}/g, '\\n\\n').trim();
    const margin = 18;
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const usableWidth = pageWidth - margin * 2;
    let y = 22;
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(20);
    const titleLines = pdf.splitTextToSize(title, usableWidth);
    pdf.text(titleLines, margin, y);
    y += titleLines.length * 9 + 5;
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9);
    pdf.setTextColor(115);
    pdf.text(new Date().toLocaleDateString(), margin, y);
    y += 10;
    pdf.setDrawColor(220);
    pdf.line(margin, y, pageWidth - margin, y);
    y += 8;
    pdf.setTextColor(35);
    pdf.setFontSize(11);
    const paragraphs = bodyText.split(/\\n/);
    for (const paragraph of paragraphs) {
      const clean = paragraph.trim();
      if (!clean) { y += 3; continue; }
      const lines = pdf.splitTextToSize(clean, usableWidth);
      for (const line of lines) {
        if (y > pageHeight - margin) { pdf.addPage(); y = margin; }
        pdf.text(line, margin, y);
        y += 6;
      }
      y += 2;
    }
    const slug = title.toLowerCase().normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'nota';
    const fileName = slug + '.pdf';
    if (window.Note2MDNative?.saveAndSharePdf) {
      const base64 = pdf.output('datauristring').split(',')[1];
      await window.Note2MDNative.saveAndSharePdf(fileName, base64);
      showToast('PDF preparado para guardar o compartir');
    } else {
      pdf.save(fileName);
      showToast('PDF descargado');
    }
  } catch (error) {
    console.error('Error al exportar PDF', error);
    showToast('No se pudo generar el PDF');
  }
}

document.getElementById('btn-download-pdf')?.addEventListener('click', downloadPDF);

async function downloadDOCX() {
  const DOCX = window.Note2MDDOCX;
  if (!DOCX) return showToast('No se pudo cargar el exportador Word');
  try {
    const title = (noteTitleInput.value || 'Nota sin título').trim();
    const blocks = [...editor.children];
    const source = blocks.length ? blocks : [editor];
    const paragraphs = source.map((node) => {
      const tag = node.tagName?.toLowerCase();
      const text = (node.innerText || node.textContent || '').trim();
      if (!text) return new DOCX.Paragraph({ children: [] });
      const heading = tag === 'h1' ? DOCX.HeadingLevel.HEADING_1 : tag === 'h2' ? DOCX.HeadingLevel.HEADING_2 : tag === 'h3' ? DOCX.HeadingLevel.HEADING_3 : undefined;
      return new DOCX.Paragraph({ text, heading, spacing: { after: 180 } });
    });
    const documentFile = new DOCX.Document({ sections: [{ properties: {}, children: [
      new DOCX.Paragraph({ text: title, heading: DOCX.HeadingLevel.TITLE, spacing: { after: 240 } }),
      new DOCX.Paragraph({ text: 'Exportado desde Note2MD · ' + new Date().toLocaleDateString(), style: 'Subtitle', spacing: { after: 360 } }),
      ...paragraphs
    ] }] });
    const blob = await DOCX.Packer.toBlob(documentFile);
    const slug = title.toLowerCase().normalize('NFD').replace(/[\\u0300-\\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'nota';
    const fileName = slug + '.docx';
    if (window.Note2MDNative?.saveAndShareDocx) {
      const base64 = await DOCX.Packer.toBase64String(documentFile);
      await window.Note2MDNative.saveAndShareDocx(fileName, base64);
      showToast('Documento Word preparado para guardar o compartir');
    } else {
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a'); link.href = url; link.download = fileName; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast('Documento Word descargado');
    }
  } catch (error) {
    console.error('Error al exportar Word', error);
    showToast('No se pudo generar el documento Word');
  }
}
document.getElementById('btn-download-docx')?.addEventListener('click', downloadDOCX);

document.getElementById('btn-download-txt').addEventListener('click', () => {
  closeAllOverlays();
  downloadText();
});
document.getElementById('btn-download-alt').addEventListener('click', () => {
  closeAllOverlays();
  downloadMD();
});

document.getElementById('btn-share').addEventListener('click', async () => {
  vibrate();
  if (navigator.share) {
    await navigator.share({
      title: noteTitleInput.value,
      text: markdownOutput.value
    });
  } else {
    await navigator.clipboard.writeText(markdownOutput.value);
    showToast('📤 Copiado listo para pegar en WhatsApp');
  }
});

// Respaldo completo de notas (JSON) para guardar o mover a otro dispositivo.
async function exportBackup() {
  const payload = JSON.stringify({
    app: 'Note2MD',
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    theme: localStorage.getItem('note2md_mobile_theme') || 'midnight',
    notes,
    trashNotes,
    noteVersions
  }, null, 2);
  const fileName = `note2md-respaldo-${new Date().toISOString().slice(0, 10)}.json`;
  try {
    if (window.Note2MDNative?.saveAndShareText) {
      await window.Note2MDNative.saveAndShareText(fileName, payload);
      showToast('Respaldo preparado para guardar');
      return;
    }
    const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.click();
    URL.revokeObjectURL(url);
    showToast('Respaldo descargado');
  } catch (error) {
    console.error(error);
    showToast('No se pudo crear el respaldo');
  }
}

document.getElementById('btn-backup-export').addEventListener('click', exportBackup);
document.getElementById('file-backup-import').addEventListener('change', (event) => {
  const file = event.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const backup = JSON.parse(String(reader.result || ''));
      if (!backup || !Array.isArray(backup.notes) || !backup.notes.every((n) => n && typeof n.title === 'string' && typeof n.content === 'string')) {
        throw new Error('Formato de respaldo no válido');
      }
      if (!window.confirm(`Se reemplazarán tus notas actuales por ${backup.notes.length} notas del respaldo. ¿Continuar?`)) return;
      notes = backup.notes.map((note, index) => ({
        id: note.id ?? (Date.now() + index),
        title: note.title,
        content: DOMPurify.sanitize(note.content),
        folderPath: typeof note.folderPath === 'string' ? note.folderPath : (typeof note.folder === 'string' ? note.folder : ''),
        tags: Array.isArray(note.tags) ? note.tags.filter((tag) => typeof tag === 'string').slice(0, 12) : [],
        favorite: Boolean(note.favorite),
        updatedAt: note.updatedAt || 'Restaurado'
      }));
      trashNotes = Array.isArray(backup.trashNotes) ? backup.trashNotes : [];
      noteVersions = Array.isArray(backup.noteVersions) ? backup.noteVersions : [];
      saveTrash(); saveVersions();
      if (!notes.length) notes = [{ id: Date.now(), title: 'Mi primera nota', content: '<p>Escribe aquí...</p>', updatedAt: 'Restaurado' }];
      activeNoteId = notes[0].id;
      if (['midnight', 'dark', 'dracula', 'sepia', 'matrix'].includes(backup.theme)) {
        localStorage.setItem('note2md_mobile_theme', backup.theme);
        document.documentElement.setAttribute('data-theme', backup.theme);
        document.getElementById('theme-select').value = backup.theme;
      }
      saveNotes();
      selectNote(activeNoteId);
      closeAllOverlays();
      showToast('Respaldo restaurado correctamente');
    } catch (error) {
      console.error(error);
      showToast('El archivo de respaldo no es válido');
    } finally {
      event.target.value = '';
    }
  };
  reader.readAsText(file);
});

// Importar .md
document.getElementById('file-import').addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    const isText = /\.txt$/i.test(file.name);
    const importedContent = isText
      ? `<pre>${escapeHTML(ev.target.result)}</pre>`
      : DOMPurify.sanitize(marked.parse(ev.target.result));
    const newNote = {
      id: Date.now(),
      title: file.name.replace(/\.(md|txt|markdown)$/i, ''),
      content: importedContent,
      folder: '',
      favorite: false,
      updatedAt: 'Importado'
    };
    notes.unshift(newNote);
    saveNotes();
    selectNote(newNote.id);
    closeAllOverlays();
    showToast('📥 Archivo importado');
  };
  reader.readAsText(file);
});

// Comprobación automática y manual de actualizaciones publicadas en GitHub Releases.
const UPDATE_ASSET_KEY = 'note2md_last_update_asset_id';
const UPDATE_CHECK_KEY = 'note2md_last_update_check';
async function checkForUpdates({ automatic = false } = {}) {
  const response = await fetch('https://api.github.com/repos/Santander2023/Note2MD/releases/tags/android-latest', {
    headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store'
  });
  if (!response.ok) throw new Error('No hay una versión publicada o no se pudo consultar');
  const release = await response.json();
  const apk = (release.assets || []).find((asset) => asset.name === 'app-release.apk');
  if (!apk) throw new Error('La versión todavía no tiene APK firmado');

  const previousAssetId = localStorage.getItem(UPDATE_ASSET_KEY);
  if (automatic) {
    localStorage.setItem(UPDATE_CHECK_KEY, String(Date.now()));
    // La primera consulta establece la versión de referencia sin generar un aviso falso.
    if (!previousAssetId) {
      localStorage.setItem(UPDATE_ASSET_KEY, String(apk.id));
      return;
    }
    if (previousAssetId !== String(apk.id)) {
      localStorage.setItem(UPDATE_ASSET_KEY, String(apk.id));
      if (window.Note2MDNative?.notifyUpdateAvailable) {
        await window.Note2MDNative.notifyUpdateAvailable(release.name || 'Nueva versión de Note2MD');
      } else {
        showToast('🔔 Hay una actualización disponible. Abre Configuración > Actualizaciones.');
      }
    }
    return;
  }

  const notesText = release.body ? `\\n\\nNovedades:\\n${release.body.slice(0, 700)}` : '';
  if (!confirm(`Versión publicada: ${release.name || release.tag_name}.${notesText}\\n\\nSe abrirá la descarga del APK. Instálala encima de la aplicación existente; no la desinstales.`)) return;
  if (window.Note2MDNative?.openExternal) await window.Note2MDNative.openExternal(apk.browser_download_url);
  else window.open(apk.browser_download_url, '_blank', 'noopener');
  localStorage.setItem(UPDATE_ASSET_KEY, String(apk.id));
  showToast('Descarga iniciada. Instala la actualización sin desinstalar.');
}
document.getElementById('btn-check-update')?.addEventListener('click', async (event) => {
  const button = event.currentTarget;
  const originalText = button.textContent;
  button.disabled = true;
  button.textContent = 'Buscando...';
  try {
    await checkForUpdates();
    showToast('Comprobación finalizada');
  } catch (error) {
    console.error(error); showToast(error.message || 'No se pudo buscar actualizaciones');
  } finally { button.disabled = false; button.textContent = originalText; }
});

// Comprueba al abrir y al volver a primer plano, con un intervalo mínimo de seis horas.
async function automaticUpdateCheck() {
  const lastCheck = Number(localStorage.getItem(UPDATE_CHECK_KEY) || 0);
  if (Date.now() - lastCheck < 6 * 60 * 60 * 1000) return;
  try { await checkForUpdates({ automatic: true }); }
  catch (error) { console.info('Comprobación automática de actualizaciones omitida:', error.message); }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) automaticUpdateCheck(); });
window.addEventListener('focus', automaticUpdateCheck);

// Cargar tema e iniciar
const savedTheme = localStorage.getItem('note2md_mobile_theme') || 'midnight';
applyTheme(savedTheme);
selectNote(activeNoteId);
automaticUpdateCheck();


/* Productividad local: tareas, proyectos y hábitos sin conexión. */
const PRODUCTIVITY_TASKS_KEY = 'note2md_productivity_tasks_v1';
const PRODUCTIVITY_HABITS_KEY = 'note2md_productivity_habits_v1';
let productivityTasks = [];
let productivityHabits = [];
try { productivityTasks = JSON.parse(localStorage.getItem(PRODUCTIVITY_TASKS_KEY) || '[]'); if (!Array.isArray(productivityTasks)) productivityTasks = []; } catch {}
try { productivityHabits = JSON.parse(localStorage.getItem(PRODUCTIVITY_HABITS_KEY) || '[]'); if (!Array.isArray(productivityHabits)) productivityHabits = []; } catch {}
function saveProductivityTasks() { localStorage.setItem(PRODUCTIVITY_TASKS_KEY, JSON.stringify(productivityTasks)); }
function saveProductivityHabits() { localStorage.setItem(PRODUCTIVITY_HABITS_KEY, JSON.stringify(productivityHabits)); }
function productivityDateKey(date = new Date()) {
  return date.getFullYear() + '-' + String(date.getMonth()+1).padStart(2,'0') + '-' + String(date.getDate()).padStart(2,'0');
}
function renderProductivity() {
  const taskList = document.getElementById('productivity-task-list');
  const habitList = document.getElementById('productivity-habit-list');
  if (!taskList || !habitList) return;
  const today = productivityDateKey();
  const open = productivityTasks.filter((task) => task.status !== 'done');
  document.getElementById('productivity-open-count').textContent = String(open.length);
  document.getElementById('productivity-task-summary').textContent = productivityTasks.length ? productivityTasks.filter((task) => task.status === 'done').length + ' de ' + productivityTasks.length + ' completadas' : 'Organiza lo que sigue';
  const projects = [...new Set(productivityTasks.map((task) => (task.project || '').trim()).filter(Boolean))].sort((a,b) => a.localeCompare(b));
  document.getElementById('productivity-projects').innerHTML = projects.length
    ? '<div class="productivity-project-label">PROYECTOS</div>' + projects.map((project) => '<span class="productivity-project-chip">' + escapeHTML(project) + ' · ' + productivityTasks.filter((task) => task.project === project && task.status !== 'done').length + '</span>').join('')
    : '';
  const priorityLabels = { high: 'Alta', normal: 'Normal', low: 'Baja' };
  taskList.innerHTML = productivityTasks.length ? productivityTasks.slice().sort((a,b) => (a.status === 'done') - (b.status === 'done') || (a.due || '9999').localeCompare(b.due || '9999')).map((task) => {
    const overdue = task.due && task.due < today && task.status !== 'done';
    const statusLabel = task.status === 'done' ? 'Completada' : task.status === 'doing' ? 'En curso' : 'Pendiente';
    return '<article class="productivity-task ' + (task.status === 'done' ? 'is-done' : '') + '">' +
      '<button type="button" class="productivity-task-status" data-task-status="' + escapeHTML(task.id) + '" aria-label="Cambiar estado">' + (task.status === 'done' ? '✓' : task.status === 'doing' ? '◷' : '○') + '</button>' +
      '<div class="productivity-task-main"><strong>' + escapeHTML(task.title) + '</strong><small>' + [task.project ? '▦ ' + escapeHTML(task.project) : '', task.due ? '📅 ' + escapeHTML(task.due) : '', priorityLabels[task.priority] || 'Normal', statusLabel].filter(Boolean).join(' · ') + '</small>' +
      (overdue ? '<em>Vencida</em>' : '') + '</div><button type="button" class="productivity-delete" data-task-delete="' + escapeHTML(task.id) + '" aria-label="Eliminar tarea">×</button></article>';
  }).join('') : '<p class="productivity-empty">Todavía no hay tareas. Añade la primera arriba.</p>';
  document.getElementById('productivity-habit-count').textContent = String(productivityHabits.length);
  habitList.innerHTML = productivityHabits.length ? productivityHabits.map((habit) => {
    const done = (habit.checks || []).includes(today);
    const streak = (() => { let count = 0; for (let offset=0; offset<365; offset++) { const d=new Date(); d.setDate(d.getDate()-offset); if ((habit.checks || []).includes(productivityDateKey(d))) count++; else if (offset>0) break; } return count; })();
    return '<article class="productivity-habit"><button type="button" class="productivity-habit-check ' + (done ? 'checked' : '') + '" data-habit-check="' + escapeHTML(habit.id) + '" aria-label="Marcar hábito">' + (done ? '✓' : '') + '</button><div class="productivity-task-main"><strong>' + escapeHTML(habit.name) + '</strong><small>🔥 ' + streak + ' días de racha</small></div><button type="button" class="productivity-delete" data-habit-delete="' + escapeHTML(habit.id) + '" aria-label="Eliminar hábito">×</button></article>';
  }).join('') : '<p class="productivity-empty">Crea hábitos pequeños que quieras mantener.</p>';
  document.getElementById('productivity-today-label').textContent = new Date().toLocaleDateString('es', { weekday:'long', day:'numeric', month:'long' });
}
const productivityPanel = document.getElementById('productivity-panel');
document.getElementById('btn-open-productivity')?.addEventListener('click', () => {
  renderProductivity(); productivityPanel.hidden = false; closeAllOverlays();
});
document.getElementById('btn-close-productivity')?.addEventListener('click', () => { productivityPanel.hidden = true; });
document.getElementById('productivity-task-form')?.addEventListener('submit', (event) => {
  event.preventDefault();
  const title = document.getElementById('productivity-task-title').value.trim();
  if (!title) return;
  productivityTasks.unshift({
    id: 'task-' + Date.now() + '-' + Math.random().toString(36).slice(2,7),
    title, project: document.getElementById('productivity-task-project').value.trim(),
    due: document.getElementById('productivity-task-due').value,
    priority: document.getElementById('productivity-task-priority').value,
    status: 'todo', createdAt: new Date().toISOString()
  });
  saveProductivityTasks(); event.target.reset(); renderProductivity(); showToast('Tarea guardada en este dispositivo');
});
document.getElementById('productivity-habit-form')?.addEventListener('submit', (event) => {
  event.preventDefault();
  const input = document.getElementById('productivity-habit-name');
  const name = input.value.trim(); if (!name) return;
  productivityHabits.push({ id: 'habit-' + Date.now(), name, checks: [], createdAt: new Date().toISOString() });
  saveProductivityHabits(); input.value = ''; renderProductivity(); showToast('Hábito creado');
});
document.getElementById('productivity-task-list')?.addEventListener('click', (event) => {
  const statusButton = event.target.closest('[data-task-status]');
  const deleteButton = event.target.closest('[data-task-delete]');
  if (statusButton) {
    const task = productivityTasks.find((item) => item.id === statusButton.dataset.taskStatus);
    if (task) task.status = task.status === 'todo' ? 'doing' : task.status === 'doing' ? 'done' : 'todo';
    saveProductivityTasks(); renderProductivity();
  }
  if (deleteButton) {
    productivityTasks = productivityTasks.filter((item) => item.id !== deleteButton.dataset.taskDelete);
    saveProductivityTasks(); renderProductivity();
  }
});
document.getElementById('productivity-habit-list')?.addEventListener('click', (event) => {
  const checkButton = event.target.closest('[data-habit-check]');
  const deleteButton = event.target.closest('[data-habit-delete]');
  if (checkButton) {
    const habit = productivityHabits.find((item) => item.id === checkButton.dataset.habitCheck);
    if (habit) {
      habit.checks = habit.checks || [];
      const today = productivityDateKey();
      habit.checks = habit.checks.includes(today) ? habit.checks.filter((day) => day !== today) : [...habit.checks, today].sort();
      saveProductivityHabits(); renderProductivity();
    }
  }
  if (deleteButton) {
    productivityHabits = productivityHabits.filter((item) => item.id !== deleteButton.dataset.habitDelete);
    saveProductivityHabits(); renderProductivity();
  }
});
document.getElementById('productivity-panel')?.addEventListener('click', (event) => {
  if (event.target === productivityPanel) productivityPanel.hidden = true;
});
