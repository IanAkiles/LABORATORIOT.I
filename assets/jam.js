(() => {
  const el = id => document.getElementById(id);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let paused = reduced.matches;
  const syncMotion = () => {
    document.body.classList.toggle('paused', paused || document.hidden);
    el('motion').textContent = paused ? 'Girar vinil' : 'Pausar vinil';
    el('motion').setAttribute('aria-pressed', String(paused));
  };
  el('motion').onclick = () => { paused = !paused; syncMotion(); };
  reduced.addEventListener('change', e => { paused = e.matches; syncMotion(); });
  document.addEventListener('visibilitychange', () => { syncMotion(); if (!document.hidden) load(); });
  syncMotion();
  let loading = false;
  let revision = '';
  function clearInvite() {
    el('qr').hidden = true; el('qr').removeAttribute('src');
    el('join').hidden = true; el('join').removeAttribute('href');
    el('empty-art').hidden = false; el('updated').textContent = '';
  }
  function message(title, detail) {
    el('invite-title').textContent = title; el('invite-detail').textContent = detail;
    el('status').textContent = title;
  }
  function safeLink(value) {
    try { const u = new URL(value); return u.protocol === 'https:' && !u.username && !u.password && !u.port && ['open.spotify.com','spotify.link'].includes(u.hostname) ? u.href : null; } catch { return null; }
  }
  async function load() {
    if (loading) return;
    loading = true; el('retry').hidden = true;
    try {
      if (!window.JAM_API_ORIGIN) throw new Error('missing service');
      const res = await fetch(window.JAM_API_ORIGIN + '/api/jam', {cache:'no-store', credentials:'omit', signal:AbortSignal.timeout(10000)});
      if (!res.ok) throw new Error('invite unavailable');
      const data = await res.json();
      if (revision === data.revision && data.revision) return;
      revision = data.revision || '';
      clearInvite();
      if (!data.active) { message('A pausa está reservada.', 'Aguarde o professor abrir a próxima Jam. O convite aparecerá aqui.'); return; }
      const link = safeLink(data.link);
      if (!link || typeof data.qrImage !== 'string' || !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/.test(data.qrImage)) throw new Error('invalid invite');
      el('qr').src = data.qrImage; el('qr').hidden = false; el('empty-art').hidden = true;
      el('join').href = link; el('join').hidden = false;
      message('Sua música também entra.', 'Escaneie o QR Code ou toque no botão para participar.');
      const date = new Date(data.updatedAt);
      if (!Number.isNaN(date.getTime())) el('updated').textContent = 'Convite atualizado ' + new Intl.DateTimeFormat('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',timeZone:'America/Manaus'}).format(date);
    } catch {
      revision = ''; clearInvite();
      message('O convite não carregou.', 'Confira sua conexão e tente novamente.');
      el('retry').hidden = false;
    } finally { loading = false; }
  }
  el('retry').onclick = load;
  el('qr').addEventListener('error', () => { el('qr').hidden = true; el('empty-art').hidden = false; el('invite-detail').textContent = 'Use o botão abaixo para entrar na Jam.'; });
  window.addEventListener('pageshow', load);
  setInterval(() => { if (!document.hidden) load(); }, 30000);
  load();
})();
