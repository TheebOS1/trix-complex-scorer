let currentGameId = null;
let currentGame = null;
let lastPreview = null;

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

const startScreen = $('#startScreen');
const gameScreen = $('#gameScreen');
const gamesList = $('#gamesList');
const scoreboard = $('#scoreboard');
const roundsHistory = $('#roundsHistory');
const trexForm = $('#trexForm');
const complexForm = $('#complexForm');
const preview = $('#preview');

function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.remove('hidden');
  setTimeout(() => el.classList.add('hidden'), 2800);
}

function scoreClass(score) {
  if (score > 0) return 'positive';
  if (score < 0) return 'negative';
  return '';
}

function formatScore(score) {
  return score > 0 ? `+${score}` : String(score);
}

async function api(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'حدث خطأ');
  return data;
}

async function loadGames() {
  const games = await api('/api/games');
  if (games.length === 0) {
    gamesList.innerHTML = '<p class="muted">لا يوجد ألعاب محفوظة بعد.</p>';
    return;
  }

  gamesList.innerHTML = games.map(game => `
    <div class="game-card">
      <div>
        <strong>${escapeHtml(game.title)}</strong>
        <div class="muted">${new Date(game.created_at).toLocaleString('ar-JO')} — عدد الجولات: ${game.rounds_count}</div>
      </div>
      <button onclick="openGame(${game.id})">فتح</button>
    </div>
  `).join('');
}

function escapeHtml(value) {
  return String(value).replace(/[&<>'"]/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    "'": '&#39;',
    '"': '&quot;'
  }[char]));
}

async function createGame() {
  const title = $('#gameTitle').value.trim() || 'لعبة تركس كمبلكس';
  const players = $$('.player-name').map(input => input.value.trim());

  const data = await api('/api/games', {
    method: 'POST',
    body: JSON.stringify({ title, players })
  });

  toast('تم إنشاء اللعبة');
  await openGame(data.id);
}

async function openGame(gameId) {
  currentGameId = gameId;
  startScreen.classList.add('hidden');
  gameScreen.classList.remove('hidden');
  await loadGame();
}

async function loadGame() {
  if (!currentGameId) return;
  currentGame = await api(`/api/games/${currentGameId}`);
  $('#gameName').textContent = currentGame.game.title;
  $('#gameDate').textContent = `تاريخ الإنشاء: ${new Date(currentGame.game.created_at).toLocaleString('ar-JO')}`;
  renderScoreboard();
  renderRoundForms();
  renderRoundsHistory();
}

function renderScoreboard() {
  scoreboard.innerHTML = currentGame.players.map(player => `
    <div class="score-card">
      <div class="name">${escapeHtml(player.name)}</div>
      <div class="score ${scoreClass(player.total_score)}">${formatScore(Number(player.total_score))}</div>
    </div>
  `).join('');
}

function playerOptions(selectedId = '') {
  return currentGame.players.map(player => `
    <option value="${player.id}" ${String(player.id) === String(selectedId) ? 'selected' : ''}>${escapeHtml(player.name)}</option>
  `).join('');
}

function renderRoundForms() {
  renderTrexForm();
  renderComplexForm();
  toggleContractForm();
}

function renderTrexForm() {
  trexForm.innerHTML = `
    <h3>حساب Trex</h3>
    <p class="muted">اختر ترتيب إنهاء اللاعبين. البرنامج سيضيف: الأول +200، الثاني +150، الثالث +100، الرابع +50.</p>
    <div class="form-row">
      <div><label>المركز الأول</label><select class="trex-position" data-points="200">${playerOptions()}</select></div>
      <div><label>المركز الثاني</label><select class="trex-position" data-points="150">${playerOptions()}</select></div>
      <div><label>المركز الثالث</label><select class="trex-position" data-points="100">${playerOptions()}</select></div>
      <div><label>المركز الرابع</label><select class="trex-position" data-points="50">${playerOptions()}</select></div>
    </div>
  `;
}

function renderComplexForm() {
  const playerInputs = currentGame.players.map(player => `
    <div class="round-score-item">
      <h3>${escapeHtml(player.name)}</h3>
      <label>عدد البنات Q التي أكلها</label>
      <input type="number" min="0" max="4" value="0" class="complex-q" data-player-id="${player.id}" />
      <label>عدد الديناري</label>
      <input type="number" min="0" max="13" value="0" class="complex-diamond" data-player-id="${player.id}" />
      <label>عدد اللطشات</label>
      <input type="number" min="0" max="13" value="0" class="complex-tricks" data-player-id="${player.id}" />
    </div>
  `).join('');

  complexForm.innerHTML = `
    <h3>حساب Complex</h3>
    <p class="note">مهم: عدد البنات يجب أن يشمل كل البنات التي أكلها اللاعب، حتى لو كانت مدبلة. البرنامج سيضيف الخصم الإضافي تلقائياً للمدبل.</p>
    <div class="complex-grid">${playerInputs}</div>

    <hr />
    <h3>شيخ الكبة</h3>
    <div class="form-row">
      <div>
        <label>من أكل الشيخ؟</label>
        <select id="kingEater">
          <option value="">لا أحد / غير محسوب</option>
          ${playerOptions()}
        </select>
      </div>
      <div>
        <label>هل الشيخ مدبل؟</label>
        <select id="kingDoubled">
          <option value="no">لا</option>
          <option value="yes">نعم</option>
        </select>
      </div>
      <div id="kingDoublerBox" class="hidden">
        <label>مين دبل الشيخ؟</label>
        <select id="kingDoubler">${playerOptions()}</select>
      </div>
    </div>

    <hr />
    <h3>البنات المدبلة</h3>
    <p class="muted">اختر أي بنت كانت مدبلة، ومين دبلها، ومين أكلها.</p>
    <div class="doubled-grid">
      ${renderDoubledQueen('spades', 'Q♠')}
      ${renderDoubledQueen('hearts', 'Q♥')}
      ${renderDoubledQueen('diamonds', 'Q♦')}
      ${renderDoubledQueen('clubs', 'Q♣')}
    </div>
  `;

  $('#kingDoubled').addEventListener('change', () => {
    $('#kingDoublerBox').classList.toggle('hidden', $('#kingDoubled').value !== 'yes');
  });

  $$('.queen-doubled').forEach(check => {
    check.addEventListener('change', () => {
      const box = document.querySelector(`[data-queen-box="${check.dataset.queen}"]`);
      box.classList.toggle('hidden', !check.checked);
    });
  });
}

function renderDoubledQueen(id, label) {
  return `
    <div class="round-score-item">
      <div class="checkbox-row">
        <input type="checkbox" class="queen-doubled" data-queen="${id}" id="queen-${id}" />
        <label for="queen-${id}">${label} مدبلة؟</label>
      </div>
      <div class="hidden" data-queen-box="${id}">
        <label>مين دبلها؟</label>
        <select class="queen-doubler" data-queen="${id}">${playerOptions()}</select>
        <label>مين أكلها؟</label>
        <select class="queen-eater" data-queen="${id}">${playerOptions()}</select>
      </div>
    </div>
  `;
}

function toggleContractForm() {
  const contract = $('#contractSelect').value;
  trexForm.classList.toggle('hidden', contract !== 'trex');
  complexForm.classList.toggle('hidden', contract !== 'complex');
  preview.classList.add('hidden');
  lastPreview = null;
}

function calculateTrex() {
  const scoresByPlayer = new Map(currentGame.players.map(p => [Number(p.id), 0]));
  const detailsByPlayer = new Map();
  const selected = [];

  $$('.trex-position').forEach((select, index) => {
    const playerId = Number(select.value);
    const points = Number(select.dataset.points);
    selected.push(playerId);
    scoresByPlayer.set(playerId, points);
    detailsByPlayer.set(playerId, { position: index + 1, reason: `Trex المركز ${index + 1}` });
  });

  if (new Set(selected).size !== 4) {
    throw new Error('في Trex لازم تختار كل لاعب مرة واحدة فقط في الترتيب.');
  }

  return currentGame.players.map(player => ({
    player_id: Number(player.id),
    score: scoresByPlayer.get(Number(player.id)),
    details: detailsByPlayer.get(Number(player.id)) || {}
  }));
}

function getNumberInput(selector, playerId) {
  const input = document.querySelector(`${selector}[data-player-id="${playerId}"]`);
  const value = Number(input.value || 0);
  if (value < 0) throw new Error('الأرقام لا يمكن أن تكون سالبة.');
  return value;
}

function calculateComplex() {
  const scores = new Map(currentGame.players.map(p => [Number(p.id), 0]));
  const details = new Map(currentGame.players.map(p => [Number(p.id), {
    queens: 0,
    diamonds: 0,
    tricks: 0,
    king: false,
    doubledBonus: 0,
    doubledPenalty: 0
  }]));

  for (const player of currentGame.players) {
    const playerId = Number(player.id);
    const queens = getNumberInput('.complex-q', playerId);
    const diamonds = getNumberInput('.complex-diamond', playerId);
    const tricks = getNumberInput('.complex-tricks', playerId);

    if (queens > 4) throw new Error('عدد البنات لا يمكن أن يكون أكثر من 4.');
    if (diamonds > 13) throw new Error('عدد الديناري لا يمكن أن يكون أكثر من 13.');
    if (tricks > 13) throw new Error('عدد اللطشات لا يمكن أن يكون أكثر من 13.');

    const basePenalty = (queens * 25) + (diamonds * 10) + (tricks * 15);
    scores.set(playerId, scores.get(playerId) - basePenalty);
    details.get(playerId).queens = queens;
    details.get(playerId).diamonds = diamonds;
    details.get(playerId).tricks = tricks;
  }

  const kingEater = Number($('#kingEater').value || 0);
  const kingDoubled = $('#kingDoubled').value === 'yes';

  if (kingEater) {
    scores.set(kingEater, scores.get(kingEater) - 75);
    details.get(kingEater).king = true;
  }

  if (kingDoubled) {
    if (!kingEater) throw new Error('إذا الشيخ مدبل، لازم تختار مين أكل الشيخ.');
    const kingDoubler = Number($('#kingDoubler').value);
    scores.set(kingDoubler, scores.get(kingDoubler) + 75);
    scores.set(kingEater, scores.get(kingEater) - 75);
    details.get(kingDoubler).doubledBonus += 75;
    details.get(kingEater).doubledPenalty -= 75;
  }

  const doubledQueens = [];
  $$('.queen-doubled:checked').forEach(check => {
    const queen = check.dataset.queen;
    const doubler = Number(document.querySelector(`.queen-doubler[data-queen="${queen}"]`).value);
    const eater = Number(document.querySelector(`.queen-eater[data-queen="${queen}"]`).value);

    scores.set(doubler, scores.get(doubler) + 25);
    scores.set(eater, scores.get(eater) - 25);
    details.get(doubler).doubledBonus += 25;
    details.get(eater).doubledPenalty -= 25;
    doubledQueens.push({ queen, doubler, eater });
  });

  return currentGame.players.map(player => ({
    player_id: Number(player.id),
    score: scores.get(Number(player.id)),
    details: details.get(Number(player.id))
  }));
}

function calculateRound() {
  const kingdom = Number($('#kingdomSelect').value);
  const contract = $('#contractSelect').value;
  const scores = contract === 'trex' ? calculateTrex() : calculateComplex();

  return {
    kingdom,
    contract,
    scores,
    details: {
      note: contract === 'trex' ? 'Trex ranking calculation' : 'Complex penalties with optional doubled cards'
    }
  };
}

function showPreview(result) {
  const rows = result.scores.map(score => {
    const player = currentGame.players.find(p => Number(p.id) === Number(score.player_id));
    return `<div><strong>${escapeHtml(player.name)}</strong>: <span class="${scoreClass(score.score)}">${formatScore(score.score)}</span></div>`;
  }).join('');

  preview.innerHTML = `
    <strong>معاينة الجولة:</strong>
    <div class="round-scores">${rows}</div>
  `;
  preview.classList.remove('hidden');
}

async function saveRound() {
  const result = calculateRound();
  lastPreview = result;
  showPreview(result);

  await api(`/api/games/${currentGameId}/rounds`, {
    method: 'POST',
    body: JSON.stringify(result)
  });

  toast('تم حفظ الجولة');
  await loadGame();
}

function renderRoundsHistory() {
  if (currentGame.rounds.length === 0) {
    roundsHistory.innerHTML = '<p class="muted">لا يوجد جولات بعد.</p>';
    return;
  }

  roundsHistory.innerHTML = currentGame.rounds.map(round => `
    <div class="round-card">
      <strong>المملكة ${round.kingdom} — ${round.contract === 'trex' ? 'Trex' : 'Complex'}</strong>
      <div class="muted">${new Date(round.created_at).toLocaleString('ar-JO')}</div>
      <div class="round-scores">
        ${round.scores.map(item => `
          <div class="round-score-item">
            <div>${escapeHtml(item.player_name)}</div>
            <strong class="${scoreClass(item.score)}">${formatScore(item.score)}</strong>
          </div>
        `).join('')}
      </div>
    </div>
  `).join('');
}

$('#createGameBtn').addEventListener('click', async () => {
  try { await createGame(); } catch (err) { toast(err.message); }
});

$('#newGameBtn').addEventListener('click', () => {
  currentGameId = null;
  currentGame = null;
  gameScreen.classList.add('hidden');
  startScreen.classList.remove('hidden');
  loadGames().catch(err => toast(err.message));
});

$('#refreshBtn').addEventListener('click', async () => {
  try { await loadGame(); toast('تم التحديث'); } catch (err) { toast(err.message); }
});

$('#contractSelect').addEventListener('change', toggleContractForm);

$('#calculateBtn').addEventListener('click', () => {
  try {
    const result = calculateRound();
    lastPreview = result;
    showPreview(result);
  } catch (err) {
    toast(err.message);
  }
});

$('#saveRoundBtn').addEventListener('click', async () => {
  try { await saveRound(); } catch (err) { toast(err.message); }
});

loadGames().catch(err => toast(err.message));
