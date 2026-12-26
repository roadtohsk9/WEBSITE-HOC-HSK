(function () {
  'use strict';
  const $ = (s) => document.querySelector(s);
  let categories = [];
  let clips = [];
  let loaded = false;

  function fmtSec(sec) {
    const n = Math.round(Number(sec) || 0);
    return Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0');
  }

  async function load() {
    try {
      const data = await API.get('/api/admin/dictation');
      categories = data.categories;
      clips = data.clips;
      loaded = true;
      render();
    } catch (e) { toast(e.message, 'error'); }
  }

  function render() {
    $('#dictClipCategory').innerHTML = categories.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')
      || '<option value="">Hãy tạo chủ đề trước</option>';
    $('#dictCatList').innerHTML = categories.length ? categories.map(c => `<tr>
      <td><b>${esc(c.name)}</b><br><small class="muted">${esc(c.description || '')}</small></td>
      <td>${c.clipCount}</td>
      <td class="actions"><button class="btn btn-outline btn-sm" data-cat-edit="${esc(c.id)}">Sửa</button>
      <button class="btn btn-outline btn-sm" data-cat-del="${esc(c.id)}">Xóa</button></td></tr>`).join('')
      : '<tr><td colspan="3" class="muted">Chưa có chủ đề.</td></tr>';
    $('#dictClipList').innerHTML = clips.length ? clips.map(c => {
      const cat = categories.find(x => x.id === c.categoryId);
      return `<tr>
        <td><b>${esc(c.title)}</b><br><small class="muted">${c.mediaType === 'audio' ? 'Âm thanh' : 'Video'} · ${esc(c.mediaUrl)}</small></td>
        <td>${esc(cat ? cat.name : '—')}</td>
        <td>${c.segmentCount} · ${fmtSec(c.duration)}</td>
        <td class="actions"><button class="btn btn-outline btn-sm" data-clip-edit="${esc(c.id)}">Sửa</button>
        <button class="btn btn-outline btn-sm" data-clip-del="${esc(c.id)}">Xóa</button></td></tr>`;
    }).join('') : '<tr><td colspan="4" class="muted">Chưa có clip.</td></tr>';
  }

  function resetCategory() {
    $('#dictCatId').value = ''; $('#dictCatName').value = ''; $('#dictCatDesc').value = ''; $('#dictCatOrder').value = '0';
  }

  function resetClip() {
    $('#dictClipId').value = ''; $('#dictClipName').value = ''; $('#dictClipMedia').value = '';
    $('#dictClipTimeline').value = ''; $('#dictClipError').textContent = ''; $('#dictClipFile').value = '';
    $('#dictClipTitle').textContent = 'Thêm clip chính tả';
  }

  async function saveCategory(event) {
    event.preventDefault();
    const body = { name: $('#dictCatName').value.trim(), description: $('#dictCatDesc').value.trim(), sortOrder: Number($('#dictCatOrder').value) || 0 };
    const id = $('#dictCatId').value;
    try {
      if (id) await API.put(`/api/admin/dictation/categories/${encodeURIComponent(id)}`, body);
      else await API.post('/api/admin/dictation/categories', body);
      resetCategory();
      toast('Đã lưu chủ đề.');
      load();
    } catch (e) { toast(e.message, 'error'); }
  }

  async function saveClip(event) {
    event.preventDefault();
    $('#dictClipError').textContent = '';
    const id = $('#dictClipId').value;
    const body = {
      categoryId: $('#dictClipCategory').value,
      title: $('#dictClipName').value.trim(),
      mediaUrl: $('#dictClipMedia').value.trim(),
      mediaType: $('#dictClipType').value,
      timeline: $('#dictClipTimeline').value
    };
    try {
      if (id) await API.put(`/api/admin/dictation/clips/${encodeURIComponent(id)}`, body);
      else await API.post('/api/admin/dictation/clips', body);
      resetClip();
      toast('Đã lưu clip.');
      load();
    } catch (e) { $('#dictClipError').textContent = e.message; }
  }

  async function uploadMedia(event) {
    const file = event.target.files[0];
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) return toast('Tệp vượt quá 25 MB.', 'error');
    const form = new FormData();
    form.append('file', file);
    form.append('bucket', 'lesson-media');
    toast('Đang tải tệp lên…');
    try {
      const result = await API.post('/api/admin/upload', form);
      $('#dictClipMedia').value = result.url;
      $('#dictClipType').value = String(result.mimeType || '').startsWith('audio/') ? 'audio' : 'video';
      toast('Đã tải lên. Hãy nhập timeline rồi lưu.');
    } catch (e) { toast(e.message, 'error'); }
  }

  function onListClick(event) {
    const catEdit = event.target.closest('[data-cat-edit]');
    const catDel = event.target.closest('[data-cat-del]');
    const clipEdit = event.target.closest('[data-clip-edit]');
    const clipDel = event.target.closest('[data-clip-del]');
    if (catEdit) {
      const c = categories.find(x => x.id === catEdit.dataset.catEdit);
      if (!c) return;
      $('#dictCatId').value = c.id; $('#dictCatName').value = c.name; $('#dictCatDesc').value = c.description || ''; $('#dictCatOrder').value = c.sortOrder || 0;
    } else if (catDel) {
      if (!confirm('Xóa chủ đề này sẽ xóa toàn bộ clip và kết quả chính tả trong đó. Tiếp tục?')) return;
      API.del(`/api/admin/dictation/categories/${encodeURIComponent(catDel.dataset.catDel)}`).then(() => { toast('Đã xóa chủ đề.'); load(); }).catch(e => toast(e.message, 'error'));
    } else if (clipEdit) {
      const id = clipEdit.dataset.clipEdit;
      API.get('/api/admin/dictation').then(data => {
        const c = data.clips.find(x => x.id === id);
        if (!c) return;
        $('#dictClipId').value = c.id; $('#dictClipCategory').value = c.categoryId; $('#dictClipName').value = c.title;
        $('#dictClipMedia').value = c.mediaUrl; $('#dictClipType').value = c.mediaType; $('#dictClipTimeline').value = c.timeline || '';
        $('#dictClipTitle').textContent = 'Chỉnh sửa clip';
        $('#dictClipForm').scrollIntoView({ behavior: 'smooth', block: 'start' });
      }).catch(e => toast(e.message, 'error'));
    } else if (clipDel) {
      if (!confirm('Xóa clip này và kết quả chính tả liên quan?')) return;
      API.del(`/api/admin/dictation/clips/${encodeURIComponent(clipDel.dataset.clipDel)}`).then(() => { toast('Đã xóa clip.'); load(); }).catch(e => toast(e.message, 'error'));
    }
  }

  function bind() {
    $('#dictCatForm').addEventListener('submit', saveCategory);
    $('#dictCatReset').addEventListener('click', resetCategory);
    $('#dictClipForm').addEventListener('submit', saveClip);
    $('#dictClipReset').addEventListener('click', resetClip);
    $('#dictClipFile').addEventListener('change', uploadMedia);
    $('#dictCatList').addEventListener('click', onListClick);
    $('#dictClipList').addEventListener('click', onListClick);
  }

  window.loadDictationAdmin = function () { if (!loaded) load(); else render(); };
  bind();
})();
