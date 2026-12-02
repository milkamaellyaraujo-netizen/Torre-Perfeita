(() => {
    'use strict';

    const CONFIG = {
        canvasWidth: 480,
        canvasHeight: 620,
        floorY: 535,
        storage: {
            profile: 'torrePerfeita.profile.v2',
            progress: 'torrePerfeita.progress.v2',
            daily: 'torrePerfeita.daily.v2'
        }
    };

    const COLORS = [
        '#18d2bf',
        '#78a8ff',
        '#a78bfa',
        '#ff8b76',
        '#f5c451',
        '#79d69b'
    ];

    const ui = {
        canvas: document.querySelector('#game'),
        score: document.querySelector('#score'),
        best: document.querySelector('#best'),
        phase: document.querySelector('#phase'),
        level: document.querySelector('#level'),
        xp: document.querySelector('#xp'),
        xpBar: document.querySelector('#xpBar'),
        coins: document.querySelector('#coins'),
        streak: document.querySelector('#streak'),
        overlay: document.querySelector('#overlay'),
        overlayTitle: document.querySelector('#overlayTitle'),
        overlayText: document.querySelector('#overlayText'),
        overlayButton: document.querySelector('#overlayButton'),
        gameMessage: document.querySelector('#gameMessage'),
        loginForm: document.querySelector('#loginForm'),
        nickname: document.querySelector('#nickname'),
        loginButton: document.querySelector('#loginButton'),
        accountMessage: document.querySelector('#accountMessage'),
        profileTitle: document.querySelector('#profileTitle'),
        modeControls: document.querySelector('#modeControls'),
        signedInName: document.querySelector('#signedInName'),
        soloButton: document.querySelector('#soloButton'),
        teamButton: document.querySelector('#teamButton'),
        teamSetup: document.querySelector('#teamSetup'),
        teamNames: document.querySelector('#teamNames'),
        startTeamButton: document.querySelector('#startTeamButton'),
        teamError: document.querySelector('#teamError'),
        turnBadge: document.querySelector('#turnBadge'),
        missionsList: document.querySelector('#missionsList'),
        rankingPanel: document.querySelector('#rankingPanel'),
        rankingTitle: document.querySelector('#rankingTitle'),
        scoreSequence: document.querySelector('#scoreSequence')
    };

    const ctx = ui.canvas.getContext('2d');
    const W = CONFIG.canvasWidth;
    const H = CONFIG.canvasHeight;

    let nickname = '';
    let mode = null;
    let players = [];
    let currentPlayerIndex = 0;
    let records = [];
    let running = false;
    let raf = 0;
    let camera = 0;
    let score = 0;
    let stack = [];
    let moving = null;

    const progress = loadProgress();
    let daily = loadDaily();

    function safeRead(key, fallback) {
        try {
            const value = localStorage.getItem(key);
            return value ? JSON.parse(value) : fallback;
        } catch {
            return fallback;
        }
    }

    function saveJson(key, value) {
        localStorage.setItem(key, JSON.stringify(value));
    }

    function localDateKey(date = new Date()) {
        const year = date.getFullYear();
        const month = String(date.getMonth() + 1).padStart(2, '0');
        const day = String(date.getDate()).padStart(2, '0');
        return `${year}-${month}-${day}`;
    }

    function getDayOfYear(date = new Date()) {
        const start = new Date(date.getFullYear(), 0, 0);
        return Math.floor((date - start) / 86400000);
    }

    function loadProgress() {
        return safeRead(CONFIG.storage.progress, {
            best: 0,
            totalBlocks: 0,
            xp: 0,
            coins: 0,
            streak: 0,
            lastActive: ''
        });
    }

    function buildDailyMissions(dateKey) {
        const date = new Date(`${dateKey}T12:00:00`);
        const day = getDayOfYear(date);
        const year = date.getFullYear();
        const blockTarget = (day + year) % 2 === 0 ? 5 : 8;
        const perfectTarget = (day + year) % 2 === 0 ? 2 : 4;
        const towerTarget = (day + year) % 2 === 0 ? 8 : 12;

        return [
            {
                id: `blocks-${blockTarget}`,
                type: 'blocks',
                title: `Empilhe ${blockTarget} blocos hoje`,
                target: blockTarget,
                reward: blockTarget === 5 ? 10 : 16
            },
            {
                id: `perfect-${perfectTarget}`,
                type: 'perfect',
                title: `Faça ${perfectTarget} encaixes perfeitos`,
                target: perfectTarget,
                reward: perfectTarget === 2 ? 12 : 22
            },
            {
                id: `tower-${towerTarget}`,
                type: 'tower',
                title: `Alcance ${towerTarget} andares em uma partida`,
                target: towerTarget,
                reward: towerTarget === 8 ? 18 : 28
            }
        ];
    }

    function newDailyData(dateKey) {
        return {
            date: dateKey,
            blocks: 0,
            perfect: 0,
            bestRun: 0,
            claimed: [],
            missions: buildDailyMissions(dateKey)
        };
    }

    function loadDaily() {
        const today = localDateKey();
        const saved = safeRead(CONFIG.storage.daily, null);

        if (saved && saved.date === today && Array.isArray(saved.missions)) {
            return saved;
        }

        const fresh = newDailyData(today);
        saveJson(CONFIG.storage.daily, fresh);
        return fresh;
    }

    function saveProgress() {
        saveJson(CONFIG.storage.progress, progress);
    }

    function saveDaily() {
        saveJson(CONFIG.storage.daily, daily);
    }

    function refreshForNewDay() {
        const today = localDateKey();

        if (daily.date !== today) {
            daily = newDailyData(today);
            saveDaily();
            setMessage('Novas missões disponíveis. Boa construção!');
            renderMissions();
        }
    }

    function setMessage(message) {
        ui.gameMessage.textContent = message;
    }

    function updateProgressUI() {
        const level = Math.floor(progress.xp / 100) + 1;
        const phase = Math.floor(progress.totalBlocks / 10) + 1;

        ui.best.textContent = progress.best;
        ui.level.textContent = level;
        ui.phase.textContent = phase;
        ui.xp.textContent = progress.xp;
        ui.coins.textContent = progress.coins;
        ui.streak.textContent = progress.streak;
        ui.xpBar.style.width = `${progress.xp % 100}%`;
    }

    function missionProgress(mission) {
        if (mission.type === 'blocks') return daily.blocks;
        if (mission.type === 'perfect') return daily.perfect;
        return daily.bestRun;
    }

    function renderMissions() {
        ui.missionsList.replaceChildren();

        daily.missions.forEach(mission => {
            const current = Math.min(missionProgress(mission), mission.target);
            const complete = daily.claimed.includes(mission.id);
            const item = document.createElement('article');
            item.className = `mission${complete ? ' completed' : ''}`;

            const top = document.createElement('div');
            top.className = 'mission-top';

            const name = document.createElement('span');
            name.className = 'mission-name';
            name.textContent = mission.title;

            const reward = document.createElement('span');
            reward.className = 'mission-reward';
            reward.textContent = complete ? 'Concluída' : `+${mission.reward} 🪙`;
            top.append(name, reward);

            const label = document.createElement('div');
            label.className = 'mission-progress-label';

            const progressText = document.createElement('span');
            progressText.textContent = `${current} / ${mission.target}`;

            const percentText = document.createElement('span');
            percentText.textContent =
                `${Math.round((current / mission.target) * 100)}%`;

            label.append(progressText, percentText);

            const track = document.createElement('div');
            track.className = 'mission-track';

            const bar = document.createElement('span');
            bar.style.width = `${(current / mission.target) * 100}%`;
            track.appendChild(bar);

            item.append(top, label, track);
            ui.missionsList.appendChild(item);
        });
    }

    function markActivityToday() {
        refreshForNewDay();
        const today = localDateKey();

        if (progress.lastActive !== today) {
            if (!progress.lastActive) {
                progress.streak = 1;
            } else {
                const yesterday = new Date();
                yesterday.setDate(yesterday.getDate() - 1);

                progress.streak =
                    progress.lastActive === localDateKey(yesterday)
                        ? progress.streak + 1
                        : 1;
            }

            progress.lastActive = today;

            if (progress.streak === 3) {
                progress.coins += 10;
                setMessage('Sequência de 3 dias! Você ganhou 10 moedas.');
            } else if (progress.streak === 7) {
                progress.coins += 30;
                setMessage('Sequência de 7 dias! Você ganhou 30 moedas.');
            } else {
                setMessage('Missões diárias atualizadas. Boa sorte!');
            }

            saveProgress();
        }

        updateProgressUI();
    }

    function checkMissionRewards() {
        let rewardMessage = '';

        daily.missions.forEach(mission => {
            const completed = missionProgress(mission) >= mission.target;

            if (completed && !daily.claimed.includes(mission.id)) {
                daily.claimed.push(mission.id);
                progress.coins += mission.reward;
                rewardMessage = `Missão concluída: +${mission.reward} moedas!`;
            }
        });

        saveDaily();
        saveProgress();
        renderMissions();
        updateProgressUI();

        if (rewardMessage) {
            setMessage(rewardMessage);
        }
    }

    function login() {
        const value = ui.nickname.value.trim();

        if (value.length < 3 || value.length > 16) {
            ui.accountMessage.textContent =
                'Escolha um apelido com 3 a 16 caracteres.';
            ui.accountMessage.classList.add('error-text');
            return;
        }

        nickname = value;
        saveJson(CONFIG.storage.profile, { nickname });

        ui.profileTitle.textContent = `Olá, ${nickname}`;
        ui.signedInName.textContent = nickname;
        ui.loginForm.hidden = true;
        ui.modeControls.hidden = false;
        ui.overlayTitle.textContent = 'Escolha seu modo';
        ui.overlayText.textContent =
            'Solo começa na hora. Em equipe, adicione os apelidos dos participantes.';
        setMessage('Escolha Solo ou Equipe para começar.');
    }

    function showOverlay(title, message, buttonText = '', showButton = false) {
        ui.overlayTitle.textContent = title;
        ui.overlayText.textContent = message;
        ui.overlayButton.textContent = buttonText;
        ui.overlayButton.hidden = !showButton;
        ui.overlay.hidden = false;
    }

    function setModeButtonsDisabled(disabled) {
        ui.soloButton.disabled = disabled;
        ui.teamButton.disabled = disabled;
    }

    function selectSoloMode() {
        if (running) return;

        mode = 'solo';
        players = [nickname];
        currentPlayerIndex = 0;
        records = [];

        ui.teamSetup.hidden = true;
        ui.rankingPanel.hidden = false;
        ui.rankingTitle.textContent = 'Seu resultado';
        ui.turnBadge.hidden = false;

        renderSequence();
        startRound();
    }

    function selectTeamMode() {
        if (running) return;

        ui.teamSetup.hidden = false;
        ui.teamError.textContent = '';
        ui.teamNames.focus();
    }

    function startTeamMode() {
        const typedNames = ui.teamNames.value
            .split(/\r?\n/)
            .map(name => name.trim().slice(0, 16))
            .filter(Boolean);

        const allNames = [nickname, ...typedNames];
        const unique = [];

        allNames.forEach(name => {
            const alreadyAdded = unique.some(
                saved => saved.toLowerCase() === name.toLowerCase()
            );

            if (!alreadyAdded) {
                unique.push(name);
            }
        });

        if (unique.length < 2) {
            ui.teamError.textContent = 'Inclua pelo menos mais um apelido.';
            return;
        }

        if (unique.length > 8) {
            ui.teamError.textContent = 'A equipe pode ter no máximo 8 jogadores.';
            return;
        }

        mode = 'team';
        players = unique;
        currentPlayerIndex = 0;
        records = [];

        ui.teamSetup.hidden = true;
        ui.rankingPanel.hidden = false;
        ui.rankingTitle.textContent = 'Classificação da equipe';
        ui.turnBadge.hidden = false;

        renderSequence();
        startRound();
    }

    function renderSequence() {
        ui.scoreSequence.replaceChildren();

        const ordered = players
            .map((name, originalIndex) => {
                const record = records.find(
                    item => item.name.toLowerCase() === name.toLowerCase()
                );

                return {
                    name,
                    score: record ? record.score : null,
                    originalIndex
                };
            })
            .sort((a, b) => {
                if (a.score === null && b.score === null) {
                    return a.originalIndex - b.originalIndex;
                }
                if (a.score === null) return 1;
                if (b.score === null) return -1;
                return b.score - a.score || a.originalIndex - b.originalIndex;
            });

        ordered.forEach(player => {
            const item = document.createElement('li');

            const name = document.createElement('span');
            name.className = 'rank-name';
            name.textContent = player.name;

            const result = document.createElement('span');
            result.className = 'rank-score';
            result.textContent =
                player.score === null ? 'Aguardando' : `${player.score} and.`;

            item.append(name, result);
            ui.scoreSequence.appendChild(item);
        });
    }

    function recordCurrentScore() {
        const name = players[currentPlayerIndex];
        const existing = records.find(
            item => item.name.toLowerCase() === name.toLowerCase()
        );

        if (existing) {
            existing.score = Math.max(existing.score, score);
        } else {
            records.push({ name, score });
        }

        renderSequence();
    }

    function updateTurnBadge() {
        ui.turnBadge.textContent = mode === 'team'
            ? `${players[currentPlayerIndex]} · ${currentPlayerIndex + 1}/${players.length}`
            : `SOLO · ${nickname}`;
    }

    function startRound() {
        refreshForNewDay();
        resetGame();
        markActivityToday();
        updateTurnBadge();

        running = true;
        ui.overlay.hidden = true;
        setModeButtonsDisabled(true);

        newMovingBlock();
        frame();
    }

    function handleOverlayButton() {
        if (mode === 'team' && currentPlayerIndex < players.length - 1) {
            currentPlayerIndex++;
            startRound();
            return;
        }

        if (mode === 'team') {
            currentPlayerIndex = 0;
            records = [];
            renderSequence();
            startRound();
            return;
        }

        startRound();
    }

    function roundedBlock(x, y, w, h, color) {
        const radius = Math.min(7, h / 3, w / 4);

        ctx.save();
        ctx.shadowColor = `${color}55`;
        ctx.shadowBlur = 13;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, radius);
        ctx.fill();
        ctx.restore();

        const shine = ctx.createLinearGradient(0, y, 0, y + h);
        shine.addColorStop(0, 'rgba(255,255,255,.36)');
        shine.addColorStop(.22, 'rgba(255,255,255,0)');
        shine.addColorStop(1, 'rgba(0,0,0,.11)');

        ctx.fillStyle = shine;
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, radius);
        ctx.fill();

        ctx.strokeStyle = 'rgba(255,255,255,.55)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect(x + .5, y + .5, w - 1, h - 1, radius);
        ctx.stroke();
    }

    function drawBackground() {
        const gradient = ctx.createLinearGradient(0, 0, 0, H);
        gradient.addColorStop(0, '#182944');
        gradient.addColorStop(.58, '#101e34');
        gradient.addColorStop(1, '#0d182b');
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, W, H);

        const glow = ctx.createRadialGradient(W * .5, 120, 8, W * .5, 120, 340);
        glow.addColorStop(0, 'rgba(29, 193, 178, .13)');
        glow.addColorStop(1, 'rgba(29, 193, 178, 0)');
        ctx.fillStyle = glow;
        ctx.fillRect(0, 0, W, H);

        ctx.strokeStyle = 'rgba(176, 207, 231, .035)';
        ctx.lineWidth = 1;

        for (let x = 24; x < W; x += 48) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, H);
            ctx.stroke();
        }

        for (let i = 0; i < 24; i++) {
            const x = (i * 89 + 31) % W;
            const y = (i * 61 + 27) % 255;

            ctx.fillStyle = i % 4 === 0
                ? 'rgba(200,243,107,.65)'
                : 'rgba(255,255,255,.35)';

            ctx.beginPath();
            ctx.arc(x, y, i % 4 === 0 ? 1.8 : 1.2, 0, Math.PI * 2);
            ctx.fill();
        }
    }

    function drawFloor() {
        const floorScreenY = CONFIG.floorY + camera;
        const floorGradient = ctx.createLinearGradient(0, floorScreenY, 0, H);
        floorGradient.addColorStop(0, '#1e334e');
        floorGradient.addColorStop(1, '#14263d');
        ctx.fillStyle = floorGradient;
        ctx.fillRect(0, floorScreenY, W, H - floorScreenY);

        ctx.fillStyle = 'rgba(117, 242, 219, .58)';
        ctx.fillRect(0, floorScreenY, W, 2);

        ctx.fillStyle = 'rgba(255,255,255,.05)';
        ctx.fillRect(0, floorScreenY + 8, W, 1);
    }

    function draw() {
        ctx.clearRect(0, 0, W, H);
        drawBackground();

        stack.forEach(item => {
            const screenY = item.y + camera;

            if (screenY > -50 && screenY < H + 20) {
                roundedBlock(item.x, screenY, item.w, item.h, item.color);
            }
        });

        if (moving) {
            roundedBlock(
                moving.x,
                moving.y + camera,
                moving.w,
                moving.h,
                moving.color
            );
        }

        drawFloor();

        if (running) {
            ctx.save();
            ctx.font = '700 12px system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillStyle = 'rgba(240, 250, 255, .72)';
            ctx.letterSpacing = '2px';
            ctx.fillText('TOQUE OU ESPAÇO PARA SOLTAR', W / 2, 36);
            ctx.restore();
        }
    }

    function newMovingBlock() {
        const previous = stack[stack.length - 1];
        const direction = Math.random() < .5 ? 1 : -1;
        const phase = Math.floor(progress.totalBlocks / 10) + 1;

        moving = {
            x: direction === 1 ? -previous.w : W,
            y: previous.y - previous.h,
            w: previous.w,
            h: previous.h,
            color: COLORS[score % COLORS.length],
            direction,
            speed:
                2.3 +
                Math.min(score * .13, 5.8) +
                Math.min((phase - 1) * .18, 2.2)
        };
    }

    function frame() {
        if (!running) return;

        moving.x += moving.direction * moving.speed;

        if (moving.x + moving.w >= W) {
            moving.x = W - moving.w;
            moving.direction = -1;
        } else if (moving.x <= 0) {
            moving.x = 0;
            moving.direction = 1;
        }

        draw();
        raf = requestAnimationFrame(frame);
    }

    function resetGame() {
        cancelAnimationFrame(raf);

        stack = [{
            x: 120,
            y: 500,
            w: 240,
            h: 28,
            color: '#c7f36b'
        }];

        moving = null;
        score = 0;
        camera = 0;
        running = false;
        ui.score.textContent = '0';
        draw();
    }

    function updateScoreProgress(perfect) {
        progress.totalBlocks++;
        progress.xp += perfect ? 15 : 10;
        daily.blocks++;

        if (perfect) {
            daily.perfect++;
        }

        daily.bestRun = Math.max(daily.bestRun, score);

        if (score > progress.best) {
            progress.best = score;
        }

        saveProgress();
        saveDaily();
        updateProgressUI();
        checkMissionRewards();
    }

    function dropBlock() {
        if (!running || !moving) return;

        const previous = stack[stack.length - 1];
        const left = Math.max(previous.x, moving.x);
        const right = Math.min(previous.x + previous.w, moving.x + moving.w);
        const overlap = right - left;

        if (overlap < 10) {
            finishRound();
            return;
        }

        const perfect = Math.abs(moving.x - previous.x) < 8;

        const placed = {
            x: perfect ? previous.x : left,
            y: moving.y,
            w: perfect ? previous.w : overlap,
            h: moving.h,
            color: moving.color
        };

        stack.push(placed);
        score++;
        ui.score.textContent = score;
        updateScoreProgress(perfect);

        if (stack.length > 8) {
            camera += placed.h;
        }

        setMessage(perfect ? 'Encaixe perfeito! +15 XP' : 'Bom encaixe! +10 XP');

        moving = null;
        newMovingBlock();
        draw();
    }

    function finishRound() {
        running = false;
        cancelAnimationFrame(raf);
        recordCurrentScore();
        setModeButtonsDisabled(false);
        draw();

        const player = players[currentPlayerIndex];
        let buttonText;
        let message =
            `${player} construiu ${score} ${score === 1 ? 'andar' : 'andares'}.`;

        if (mode === 'team' && currentPlayerIndex < players.length - 1) {
            buttonText = `Próximo: ${players[currentPlayerIndex + 1]}`;
            message += ' A classificação foi atualizada.';
        } else if (mode === 'team') {
            buttonText = 'Nova partida da equipe';
            message += ' Veja a classificação final ao lado.';
        } else {
            buttonText = 'Jogar novamente';
        }

        showOverlay('Fim de jogo', message, buttonText, true);
        setMessage('Seu recorde foi adicionado à classificação da partida.');
    }

    function renderInitialState() {
        const savedProfile = safeRead(CONFIG.storage.profile, null);

        if (savedProfile?.nickname) {
            ui.nickname.value = savedProfile.nickname;
        }

        updateProgressUI();
        renderMissions();
        draw();
    }

    ui.loginButton.addEventListener('click', login);

    ui.nickname.addEventListener('keydown', event => {
        if (event.key === 'Enter') {
            login();
        }
    });

    ui.soloButton.addEventListener('click', selectSoloMode);
    ui.teamButton.addEventListener('click', selectTeamMode);
    ui.startTeamButton.addEventListener('click', startTeamMode);
    ui.overlayButton.addEventListener('click', handleOverlayButton);

    ui.canvas.addEventListener('pointerdown', event => {
        event.preventDefault();
        dropBlock();
    });

    window.addEventListener('keydown', event => {
        if (event.code === 'Space' && running) {
            event.preventDefault();
            dropBlock();
        }
    });

    renderInitialState();
})();