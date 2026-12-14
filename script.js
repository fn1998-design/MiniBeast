const tg = window.Telegram?.WebApp;
if (tg) {
    tg.ready();
    tg.expand();
}

const PET_CATALOG = [
    {
        id: 'cat',
        name: 'Ночной мурлык',
        emoji: '🐱',
        image: 'images/black_cat.png',
        foodEmoji: '🐟',
        playEmoji: '🧶',
        sprites: {
            idle: 'images/black_cat.png',
            sleep: 'images/black_cat_sleep.png',
            eat: 'images/black_cat_eat.png',
            play: 'images/black_cat_play.png',
            sad: 'images/black_cat_sad.png'
        }
    },
    {
        id: 'dog',
        name: 'Снежный лай',
        emoji: '🐶',
        image: 'images/husky.png',
        foodEmoji: '🦴',
        playEmoji: '⚽',
        sprites: {
            idle: 'images/husky.png',
            sleep: 'images/husky_sleep.png',
            eat: 'images/husky_eat.png',
            play: 'images/husky_play.png',
            sad: 'images/husky_sad.png'
        }
    },
    {
        id: 'dragon',
        name: 'Искорка',
        emoji: '🐲',
        image: 'images/dragon.png',
        foodEmoji: '🍪',
        playEmoji: '🔥',
        sprites: {
            idle: 'images/dragon.png',
            sleep: 'images/dragon_sleep.png',
            eat: 'images/dragon_eat.png',
            play: 'images/dragon_play.png',
            sad: 'images/dragon_sad.png'
        }
    }
];

const POOP_SPOTS = [
    { bottom: '12%', left: '14%' },
    { bottom: '10%', right: '15%' },
    { bottom: '24%', left: '8%' },
    { bottom: '22%', right: '10%' }
];

const MAX_ABSENCE_MS = 24 * 60 * 60 * 1000;

let selectedPet = PET_CATALOG[0];
let state = null;
let gameLoop = null;
let ambientHeartsLoop = null;
let animTimeout = null;
let currentAction = null;

function haptic(type = 'light') {
    if (tg?.HapticFeedback) tg.HapticFeedback.impactOccurred(type);
}

function getDeadNames() {
    try {
        return JSON.parse(localStorage.getItem('tamagotchi_dead_names') || '[]');
    } catch {
        return [];
    }
}

function addDeadName(name) {
    const list = getDeadNames();
    const normalized = name.trim().toLowerCase();
    if (!list.includes(normalized)) {
        list.push(normalized);
        localStorage.setItem('tamagotchi_dead_names', JSON.stringify(list));
    }
}

function updateDayNightTheme() {
    const hour = new Date().getHours();
    const isDay = hour >= 6 && hour < 21;
    document.body.classList.toggle('theme-day', isDay);
    document.body.classList.toggle('theme-night', !isDay);
}

function formatPetAge(bornAt, endAt = Date.now()) {
    const totalMinutes = Math.max(0, Math.floor((endAt - bornAt) / 60000));
    const days = Math.floor(totalMinutes / (60 * 24));
    const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
    const minutes = totalMinutes % 60;

    if (days > 0) return `${days} д. ${hours} ч.`;
    if (hours > 0) return `${hours} ч. ${minutes} мин.`;
    return `${minutes} мин.`;
}

// Проверка: есть ли красная шкала (<= 25%) или болезнь
function isPetInDistress() {
    if (!state || state.isDead) return false;
    return state.isSick ||
        state.health <= 25 ||
        state.hunger <= 25 ||
        state.happiness <= 25 ||
        state.energy <= 25 ||
        state.cleanliness <= 25;
}

// Проверка: всё ли у питомца отлично (все шкалы > 50%, здоров и не спит)
function isPetHappyAndWell() {
    if (!state || state.isDead || state.isSleeping || state.isSick || state.poops > 0) return false;
    return state.health > 50 &&
        state.hunger > 50 &&
        state.happiness > 50 &&
        state.energy > 50 &&
        state.cleanliness > 50;
}

function triggerAction(actionType, animClass, particleEmoji) {
    if (state.isDead) return;
    currentAction = actionType;
    updatePetVisual();

    const avatar = document.getElementById('pet-avatar');
    avatar.classList.remove('anim-jump', 'anim-eat', 'anim-pet');
    void avatar.offsetWidth;
    avatar.classList.add(animClass);

    clearTimeout(animTimeout);
    animTimeout = setTimeout(() => {
        avatar.classList.remove(animClass);
        currentAction = null;
        updatePetVisual();
    }, 1800);

    if (particleEmoji) spawnParticle(particleEmoji);
}

function spawnParticle(emoji) {
    const area = document.getElementById('pet-area');
    const el = document.createElement('div');
    el.className = 'particle';
    el.textContent = emoji;

    const offsetX = Math.floor(Math.random() * 140) - 70;
    const offsetY = Math.floor(Math.random() * 20) + 25;
    el.style.left = `calc(50% + ${offsetX}px)`;
    el.style.top = `${offsetY}%`;

    area.appendChild(el);
    setTimeout(() => el.remove(), 1100);
}

function showNameError(text) {
    const nameInput = document.getElementById('name-input');
    const errorMsg = document.getElementById('name-error-msg');
    haptic('medium');
    nameInput.classList.remove('error');
    void nameInput.offsetWidth;
    nameInput.classList.add('error');
    errorMsg.textContent = text;
    errorMsg.classList.remove('hidden');
    nameInput.focus();
}

function renderChoices() {
    const container = document.getElementById('pet-choices');
    container.innerHTML = '';

    PET_CATALOG.forEach((pet) => {
        const card = document.createElement('div');
        card.className = `choice-card ${selectedPet.id === pet.id ? 'selected' : ''}`;
        
        const visual = pet.image ? `<img src="${pet.image}" alt="${pet.name}" onerror="this.replaceWith('${pet.emoji}')">` : pet.emoji;
        card.innerHTML = `
            <div class="choice-preview">${visual}</div>
            <span class="choice-title">${pet.name}</span>
        `;

        card.addEventListener('click', () => {
            haptic('light');
            selectedPet = pet;
            renderChoices();
        });

        container.appendChild(card);
    });
}

document.getElementById('btn-start').addEventListener('click', () => {
    const nameInput = document.getElementById('name-input');
    const petName = nameInput.value.trim();

    if (!petName) {
        showNameError('Пожалуйста, введи имя питомца');
        return;
    }

    if (getDeadNames().includes(petName.toLowerCase())) {
        showNameError(`Имя «${petName}» уже в истории. Ушедшего питомца нельзя вернуть — придумай новое имя!`);
        return;
    }

    state = {
        name: petName,
        petId: selectedPet.id,
        emoji: selectedPet.emoji,
        image: selectedPet.image,
        sprites: selectedPet.sprites || null,
        foodEmoji: selectedPet.foodEmoji || '🍖',
        playEmoji: selectedPet.playEmoji || '🎾',
        health: 100,
        hunger: 85,
        happiness: 85,
        energy: 85,
        cleanliness: 100,
        poops: 0,
        isSick: false,
        isSleeping: false,
        isDead: false,
        deathReason: '',
        diedAt: null,
        bornAt: Date.now(),
        lastUpdate: Date.now()
    };

    haptic('medium');
    saveGame();
    showGameScreen();
});

document.getElementById('name-input').addEventListener('input', (e) => {
    e.target.classList.remove('error');
    document.getElementById('name-error-msg').classList.add('hidden');
});

function performReset() {
    localStorage.removeItem('tamagotchi_save');
    clearInterval(gameLoop);
    clearInterval(ambientHeartsLoop);
    currentAction = null;
    document.getElementById('name-input').value = '';
    document.getElementById('name-error-msg').classList.add('hidden');
    showSetupScreen();
}

document.getElementById('btn-reset').addEventListener('click', () => {
    haptic('light');
    if (state?.isDead) {
        performReset();
        return;
    }
    const message = 'Завести нового питомца? Текущий прогресс сбросится.';
    if (tg?.showConfirm) {
        tg.showConfirm(message, (ok) => {
            if (ok) performReset();
        });
    } else if (confirm(message)) {
        performReset();
    }
});

document.getElementById('btn-new-after-death').addEventListener('click', () => {
    haptic('medium');
    performReset();
});

function killPet(reason, diedTimestamp = Date.now()) {
    if (state.isDead) return;
    state.isDead = true;
    state.health = 0;
    state.isSleeping = false;
    state.deathReason = reason;
    state.diedAt = diedTimestamp;
    currentAction = null;
    clearInterval(gameLoop);
    clearInterval(ambientHeartsLoop);
    addDeadName(state.name);
    saveGame();
    updateUI();
}

function showSetupScreen() {
    updateDayNightTheme();
    document.getElementById('game-screen').classList.add('hidden');
    document.getElementById('setup-screen').classList.remove('hidden');
    renderChoices();
}

function showGameScreen() {
    document.getElementById('setup-screen').classList.add('hidden');
    document.getElementById('game-screen').classList.remove('hidden');
    document.getElementById('pet-name').textContent = state.name;

    const avatar = document.getElementById('pet-avatar');
    avatar.dataset.currentSrc = '';
    updateUI();
    if (!state.isDead) startLoop();
}

function updatePetVisual() {
    const avatar = document.getElementById('pet-avatar');
    let targetSrc = state.image;

    if (state.sprites && !state.isDead) {
        if (state.isSleeping && state.sprites.sleep) {
            targetSrc = state.sprites.sleep;
        } else if (currentAction === 'eat' && state.sprites.eat) {
            targetSrc = state.sprites.eat;
        } else if (currentAction === 'play' && state.sprites.play) {
            targetSrc = state.sprites.play;
        } else if (isPetInDistress() && state.sprites.sad) {
            targetSrc = state.sprites.sad;
        } else {
            targetSrc = state.sprites.idle;
        }
    }

    if (targetSrc) {
        if (avatar.dataset.currentSrc !== targetSrc) {
            avatar.dataset.currentSrc = targetSrc;
            avatar.innerHTML = `<img src="${targetSrc}" alt="${state.name}" onerror="this.src='${state.image}'">`;
        }
    } else {
        avatar.textContent = state.emoji;
    }
}

function renderPoops() {
const container = document.getElementById('poop-container');
const targetCount = state.isDead ? 0 : state.poops;
if (container.childElementCount === targetCount) return;
container.innerHTML = '';
for (let i = 0; i < targetCount; i++) {
const spot = POOP_SPOTS[i % POOP_SPOTS.length];
const el = document.createElement('div');
el.className = 'poop-item';
el.textContent = '💩';
Object.assign(el.style, spot);
container.appendChild(el);
}
}
function loadGame() {
const saved = localStorage.getItem('tamagotchi_save');
if (!saved) return false;
state = JSON.parse(saved);
if (!state.bornAt) state.bornAt = Date.now();
if (state.health === undefined) state.health = 100;
if (state.cleanliness === undefined) state.cleanliness = 100;
if (state.poops === undefined) state.poops = 0;
if (state.isSick === undefined) state.isSick = false;
if (state.isDead === undefined) state.isDead = false;
// Подхватываем спрайт sad из каталога даже для уже созданного питомца
const catalogEntry = PET_CATALOG.find(p => p.id === state.petId || p.image === state.image);
if (catalogEntry?.sprites) {
state.sprites = catalogEntry.sprites;
}
if (state.isDead) return true;
const elapsedMs = Date.now() - state.lastUpdate;
if (elapsedMs >= MAX_ABSENCE_MS) {
killPet('Ты не заходил больше 24 часов...', state.lastUpdate + MAX_ABSENCE_MS);
return true;
}
const decay = Math.floor(elapsedMs / (10 * 60 * 1000));
state.hunger = Math.max(0, state.hunger - decay);
state.happiness = Math.max(0, state.happiness - decay);
state.cleanliness = Math.max(0, state.cleanliness - Math.floor(decay / 2));
state.energy = state.isSleeping
? Math.min(100, state.energy + decay * 3)
: Math.max(0, state.energy - decay);
if (elapsedMs > 4 * 60 * 60 * 1000 && state.poops < 2) {
state.poops = Math.min(4, state.poops + 1);
}
if (elapsedMs > 8 * 60 * 60 * 1000 && (state.hunger < 15 || state.cleanliness < 25)) {
state.isSick = true;
}
const absenceRatio = elapsedMs / MAX_ABSENCE_MS;
if (state.hunger < 20 || state.isSick) {
const targetMinHealth = Math.max(5, Math.round(100 * (1 - absenceRatio)));
state.health = Math.min(state.health, targetMinHealth);
}
return true;
}
function saveGame() {
state.lastUpdate = Date.now();
localStorage.setItem('tamagotchi_save', JSON.stringify(state));
}
function updateUI() {
updateDayNightTheme();
setBar('health-bar', state.health);
setBar('hunger-bar', state.hunger);
setBar('happiness-bar', state.happiness);
setBar('energy-bar', state.energy);
setBar('clean-bar', state.cleanliness);
updatePetVisual();
renderPoops();
const avatar = document.getElementById('pet-avatar');
const status = document.getElementById('pet-status');
const sleepBtn = document.getElementById('btn-sleep');
const cleanBtn = document.getElementById('btn-clean');
const healBtn = document.getElementById('btn-heal');
const sickBadge = document.getElementById('sick-badge');
const deathCard = document.getElementById('death-card');
const gameControls = document.getElementById('game-controls');
const deadControls = document.getElementById('dead-controls');
if (state.isDead) {
avatar.className = 'pet-avatar dead';
sickBadge.classList.add('hidden');
deathCard.classList.remove('hidden');
gameControls.classList.add('hidden');
deadControls.classList.remove('hidden');
const lived = formatPetAge(state.bornAt, state.diedAt || Date.now());
document.getElementById('pet-age').textContent = `🕯 Прожил: ${lived}`;
document.getElementById('death-title').textContent = `${state.name} погиб...`;
document.getElementById('death-reason').textContent = state.deathReason || 'Ты не заходил больше 24 часов';
document.getElementById('death-age').textContent = `Итоговый возраст: ${lived}`;
status.textContent = 'Невозможно вернуть к жизни';
return;
}

deathCard.classList.add('hidden');
gameControls.classList.remove('hidden');
deadControls.classList.add('hidden');
document.getElementById('pet-age').textContent = `⏳ Возраст: ${formatPetAge(state.bornAt)}`;

const isSad = !state.isSleeping && !state.isSick && isPetInDistress();
avatar.classList.toggle('sleeping', state.isSleeping);
avatar.classList.toggle('sick', state.isSick);
avatar.classList.toggle('sad', isSad);

sickBadge.classList.toggle('hidden', !state.isSick);
healBtn.classList.toggle('urgent', state.isSick);
cleanBtn.classList.toggle('urgent', state.poops > 0 || state.cleanliness <= 25);

if (state.isSick) {
status.textContent = `${state.name} заболел! Дай лекарство 💊`;
sleepBtn.textContent = state.isSleeping ? '☀️ Подъём' : '💤 Сон';
} else if (state.isSleeping) {
status.textContent = `${state.name} спит и копит силы... 💤`;
sleepBtn.textContent = '☀️ Подъём';
} else if (state.poops > 0 || state.cleanliness <= 25) {
status.textContent = `${state.name} плачет — нужно убраться! 🧹`;
sleepBtn.textContent = '💤 Сон';
} else if (state.hunger <= 25) {
status.textContent = `${state.name} очень проголодался 🍖`;
sleepBtn.textContent = '💤 Сон';
} else if (state.happiness <= 25) {
status.textContent = `${state.name} грустит, поиграй с ним 🎾`;
sleepBtn.textContent = '💤 Сон';
} else if (state.energy <= 25) {
status.textContent = `${state.name} устал, пора спать 🥱`;
sleepBtn.textContent = '💤 Сон';
} else {
status.textContent = 'Отличное настроение ✨';
sleepBtn.textContent = '💤 Сон';
}
}

function setBar(id, value) {
    const el = document.getElementById(id);
    el.style.width = value + '%';
    el.style.backgroundColor = value > 50 ? '#34c759' : value > 25 ? '#ff9f0a' : '#ff3b30';
}
document.getElementById('btn-feed').addEventListener('click', () => {
if (state.isSleeping || state.isDead) return;
haptic('medium');
state.hunger = Math.min(100, state.hunger + 20);
triggerAction('eat', 'anim-eat', state.foodEmoji || '🍖');
if (Math.random() < 0.15 && state.poops < 4) {
setTimeout(() => {
if (state.isDead) return;
state.poops += 1;
state.cleanliness = Math.max(0, state.cleanliness - 25);
saveGame();
updateUI();
}, 1200);
}
saveGame();
updateUI();
});
document.getElementById('btn-play').addEventListener('click', () => {
if (state.isSleeping || state.isDead || state.energy < 10) return;
if (state.isSick) {
haptic('heavy');
spawnParticle('🤒');
return;
}
haptic('medium');
state.happiness = Math.min(100, state.happiness + 20);
state.energy = Math.max(0, state.energy - 10);
triggerAction('play', 'anim-jump', state.playEmoji || '🎾');
saveGame();
updateUI();
});
document.getElementById('btn-sleep').addEventListener('click', () => {
if (state.isDead) return;
haptic('light');
currentAction = null;
state.isSleeping = !state.isSleeping;
if (state.isSleeping) spawnParticle('💤');
saveGame();
updateUI();
});
document.getElementById('btn-clean').addEventListener('click', () => {
if (state.isDead || (state.poops === 0 && state.cleanliness >= 95)) return;
haptic('medium');
state.poops = 0;
state.cleanliness = 100;
state.happiness = Math.min(100, state.happiness + 10);
spawnParticle('✨');
saveGame();
updateUI();
});
document.getElementById('btn-heal').addEventListener('click', () => {
if (state.isDead) return;
if (!state.isSick) {
haptic('light');
spawnParticle('💚');
return;
}
haptic('medium');
state.isSick = false;
state.health = Math.min(100, state.health + 25);
state.happiness = Math.min(100, state.happiness + 15);
triggerAction(null, 'anim-pet', '💖');
saveGame();
updateUI();
});
document.getElementById('pet-avatar').addEventListener('click', () => {
if (state.isSleeping || state.isDead) return;
haptic('light');
state.happiness = Math.min(100, state.happiness + 5);
triggerAction(null, 'anim-pet', state.isSick ? '🤒' : '❤️');
saveGame();
updateUI();
});
function startLoop() {
clearInterval(gameLoop);
clearInterval(ambientHeartsLoop);
// Фоновые сердечки каждые 2.5 секунды, когда все показатели питомца в порядке
ambientHeartsLoop = setInterval(() => {
if (isPetHappyAndWell() && !document.hidden) {
const hearts = ['💕', '❤️', '💖', '💗'];
const randomHeart = hearts[Math.floor(Math.random() * hearts.length)];
spawnParticle(randomHeart);
}
}, 2500);
gameLoop = setInterval(() => {
if (state.isDead) {
clearInterval(gameLoop);
clearInterval(ambientHeartsLoop);
return;
}
if (state.isSleeping) {
state.energy = Math.min(100, state.energy + 2);
spawnParticle('💤');
if (state.energy >= 100) state.isSleeping = false;
} else {
state.hunger = Math.max(0, state.hunger - 1);
const moodPenalty = 1 + (state.poops > 0 ? 1 : 0);
state.happiness = Math.max(0, state.happiness - moodPenalty);
state.energy = Math.max(0, state.energy - 1);
if (state.poops > 0) {
state.cleanliness = Math.max(0, state.cleanliness - 1);
}
if (Math.random() < 0.02 && state.poops < 4) {
state.poops += 1;
state.cleanliness = Math.max(0, state.cleanliness - 25);
}
if (!state.isSick && (state.hunger < 10 || state.cleanliness < 20)) {
if (Math.random() < 0.03) {
state.isSick = true;
}
}
}
if (state.isSick || state.hunger === 0) {
state.health = Math.max(1, state.health - 1);
} else if (state.hunger > 40 && state.cleanliness > 40 && state.health < 100) {
state.health = Math.min(100, state.health + 2);
}
saveGame();
updateUI();
}, 30000);
}
if (loadGame() && state.name) {
showGameScreen();
} else {
showSetupScreen();
}