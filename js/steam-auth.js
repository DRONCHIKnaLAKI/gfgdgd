// Steam Authentication JavaScript
class SteamAuth {
    constructor() {
        this.steamApiKey = '';
        this.returnUrl = window.location.origin + '/auth/steam/callback';
        this.init();
    }

    init() {
        this.loadSteamSettings();
    }

    async loadSteamSettings() {
        try {
            const response = await fetch('/api/settings/steam');
            const data = await response.json();
            if (data.success) {
                this.steamApiKey = data.settings.steam_api_key;
                this.returnUrl = data.settings.steam_return_url || this.returnUrl;
            }
        } catch (error) {
            console.error('Error loading Steam settings:', error);
        }
    }

    // Инициировать вход через Steam
    loginWithSteam() {
        const steamLoginUrl = this.buildSteamLoginUrl();
        window.location.href = steamLoginUrl;
    }

    // Построить URL для входа через Steam
    buildSteamLoginUrl() {
        const params = new URLSearchParams({
            'openid.ns': 'http://specs.openid.net/auth/2.0',
            'openid.mode': 'checkid_setup',
            'openid.return_to': this.returnUrl,
            'openid.realm': window.location.origin,
            'openid.identity': 'http://specs.openid.net/auth/2.0/identifier_select',
            'openid.claimed_id': 'http://specs.openid.net/auth/2.0/identifier_select'
        });

        return `https://steamcommunity.com/openid/login?${params.toString()}`;
    }

    // Обработать ответ от Steam
    async handleSteamCallback() {
        const urlParams = new URLSearchParams(window.location.search);
        
        if (urlParams.get('openid.mode') === 'id_res') {
            try {
                const response = await this.verifySteamResponse(urlParams);
                if (response.success) {
                    this.handleSuccessfulLogin(response.user);
                } else {
                    this.handleLoginError(response.error);
                }
            } catch (error) {
                console.error('Steam callback error:', error);
                this.handleLoginError('Ошибка аутентификации Steam');
            }
        }
    }

    // Проверить ответ от Steam
    async verifySteamResponse(urlParams) {
        const params = new URLSearchParams();
        
        // Добавляем все параметры из URL
        for (const [key, value] of urlParams.entries()) {
            params.append(key, value);
        }
        
        // Добавляем параметры для проверки
        params.append('openid.mode', 'check_authentication');

        try {
            const response = await fetch('/api/auth/steam/verify', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/x-www-form-urlencoded',
                },
                body: params.toString()
            });

            return await response.json();
        } catch (error) {
            throw new Error('Ошибка проверки Steam аутентификации');
        }
    }

    // Обработать успешный вход
    handleSuccessfulLogin(user) {
        // Сохранить данные пользователя
        localStorage.setItem('user_data', JSON.stringify(user));
        localStorage.setItem('steam_id', user.steam_id);
        
        // Обновить интерфейс
        this.updateUserInterface(user);
        
        // Показать уведомление
        this.showNotification('Успешный вход через Steam!', 'success');
        
        // Перенаправить на главную страницу
        setTimeout(() => {
            window.location.href = '/';
        }, 1500);
    }

    // Обработать ошибку входа
    handleLoginError(error) {
        console.error('Steam login error:', error);
        this.showNotification(error || 'Ошибка входа через Steam', 'error');
        
        // Перенаправить на страницу входа
        setTimeout(() => {
            window.location.href = '/login.html';
        }, 2000);
    }

    // Обновить интерфейс пользователя
    updateUserInterface(user) {
        // Обновить кнопку входа
        const loginButton = document.querySelector('.user-menu .btn');
        if (loginButton) {
            loginButton.innerHTML = `
                <img src="${user.avatar || 'https://via.placeholder.com/20x20'}" alt="${user.name}" style="width: 20px; height: 20px; border-radius: 50%; margin-right: 0.5rem;">
                ${user.name}
            `;
            loginButton.onclick = () => this.logout();
        }

        // Обновить навигацию
        const navLinks = document.querySelectorAll('.nav-link');
        navLinks.forEach(link => {
            if (link.textContent.includes('Профиль')) {
                link.style.display = 'block';
            }
        });
    }

    // Выйти из системы
    logout() {
        localStorage.removeItem('user_data');
        localStorage.removeItem('steam_id');
        
        // Обновить интерфейс
        this.resetUserInterface();
        
        // Показать уведомление
        this.showNotification('Вы вышли из системы', 'info');
        
        // Перезагрузить страницу
        setTimeout(() => {
            window.location.reload();
        }, 1000);
    }

    // Сбросить интерфейс пользователя
    resetUserInterface() {
        const loginButton = document.querySelector('.user-menu .btn');
        if (loginButton) {
            loginButton.innerHTML = `
                <i class="fab fa-steam"></i>
                Войти через Steam
            `;
            loginButton.onclick = () => this.loginWithSteam();
        }

        // Скрыть навигацию профиля
        const navLinks = document.querySelectorAll('.nav-link');
        navLinks.forEach(link => {
            if (link.textContent.includes('Профиль')) {
                link.style.display = 'none';
            }
        });
    }

    // Проверить, авторизован ли пользователь
    isLoggedIn() {
        return localStorage.getItem('steam_id') !== null;
    }

    // Получить данные текущего пользователя
    getCurrentUser() {
        const userData = localStorage.getItem('user_data');
        return userData ? JSON.parse(userData) : null;
    }

    // Получить Steam ID текущего пользователя
    getCurrentSteamId() {
        return localStorage.getItem('steam_id');
    }

    // Проверить Steam ID
    isValidSteamId(steamId) {
        return /^7656119[0-9]{10}$/.test(steamId);
    }

    // Получить Steam ID из URL профиля
    getSteamIdFromUrl(profileUrl) {
        const match = profileUrl.match(/\/id\/([^\/]+)/);
        if (match) {
            return this.resolveVanityUrl(match[1]);
        }
        return null;
    }

    // Разрешить vanity URL в Steam ID
    async resolveVanityUrl(vanityUrl) {
        if (!this.steamApiKey) {
            throw new Error('Steam API ключ не настроен');
        }

        try {
            const response = await fetch(
                `https://api.steampowered.com/ISteamUser/ResolveVanityURL/v0001/?key=${this.steamApiKey}&vanityurl=${vanityUrl}`
            );
            const data = await response.json();
            
            if (data.response.success === 1) {
                return data.response.steamid;
            }
            return null;
        } catch (error) {
            console.error('Error resolving vanity URL:', error);
            return null;
        }
    }

    // Получить информацию о пользователе Steam
    async getSteamUserInfo(steamId) {
        if (!this.steamApiKey) {
            throw new Error('Steam API ключ не настроен');
        }

        try {
            const response = await fetch(
                `https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v0002/?key=${this.steamApiKey}&steamids=${steamId}`
            );
            const data = await response.json();
            
            if (data.response.players && data.response.players.length > 0) {
                const player = data.response.players[0];
                return {
                    steam_id: player.steamid,
                    name: player.personaname,
                    avatar: player.avatar,
                    avatar_medium: player.avatarmedium,
                    avatar_full: player.avatarfull,
                    profile_url: player.profileurl,
                    country_code: player.loccountrycode,
                    state_code: player.locstatecode,
                    city_id: player.loccityid,
                    real_name: player.realname,
                    time_created: player.timecreated,
                    last_logoff: player.lastlogoff,
                    community_visibility_state: player.communityvisibilitystate,
                    profile_state: player.profilestate,
                    comment_permission: player.commentpermission
                };
            }
            return null;
        } catch (error) {
            console.error('Error getting Steam user info:', error);
            return null;
        }
    }

    // Проверить, является ли профиль публичным
    isPublicProfile(userInfo) {
        return userInfo.community_visibility_state === 3;
    }

    // Получить уровень Steam
    async getSteamLevel(steamId) {
        if (!this.steamApiKey) {
            throw new Error('Steam API ключ не настроен');
        }

        try {
            const response = await fetch(
                `https://api.steampowered.com/IPlayerService/GetSteamLevel/v1/?key=${this.steamApiKey}&steamid=${steamId}`
            );
            const data = await response.json();
            
            return data.response.player_level || 0;
        } catch (error) {
            console.error('Error getting Steam level:', error);
            return 0;
        }
    }

    // Получить список игр пользователя
    async getSteamGames(steamId) {
        if (!this.steamApiKey) {
            throw new Error('Steam API ключ не настроен');
        }

        try {
            const response = await fetch(
                `https://api.steampowered.com/IPlayerService/GetOwnedGames/v0001/?key=${this.steamApiKey}&steamid=${steamId}&format=json&include_appinfo=true`
            );
            const data = await response.json();
            
            return data.response.games || [];
        } catch (error) {
            console.error('Error getting Steam games:', error);
            return [];
        }
    }

    // Проверить, есть ли у пользователя Rust
    async hasRust(steamId) {
        const games = await this.getSteamGames(steamId);
        const rustAppId = 252490; // Rust App ID
        return games.some(game => game.appid === rustAppId);
    }

    // Получить время игры в Rust
    async getRustPlaytime(steamId) {
        const games = await this.getSteamGames(steamId);
        const rustAppId = 252490;
        const rustGame = games.find(game => game.appid === rustAppId);
        return rustGame ? rustGame.playtime_forever : 0; // в минутах
    }

    // Показать уведомление
    showNotification(message, type = 'info') {
        // Создать элемент уведомления
        const notification = document.createElement('div');
        notification.className = `notification notification-${type}`;
        notification.innerHTML = `
            <i class="fas fa-${type === 'success' ? 'check' : type === 'error' ? 'times' : 'info'}"></i>
            <span>${message}</span>
        `;

        // Добавить на страницу
        document.body.appendChild(notification);

        // Показать уведомление
        setTimeout(() => notification.classList.add('show'), 100);

        // Скрыть уведомление
        setTimeout(() => {
            notification.classList.remove('show');
            setTimeout(() => notification.remove(), 300);
        }, 3000);
    }

    // Инициализировать автопроверку входа
    initAutoCheck() {
        // Проверить, есть ли параметры Steam в URL
        const urlParams = new URLSearchParams(window.location.search);
        if (urlParams.get('openid.mode') === 'id_res') {
            this.handleSteamCallback();
        }

        // Проверить, авторизован ли пользователь
        if (this.isLoggedIn()) {
            const user = this.getCurrentUser();
            if (user) {
                this.updateUserInterface(user);
            }
        }
    }
}

// Глобальные функции для HTML
function loginWithSteam() {
    if (window.steamAuth) {
        window.steamAuth.loginWithSteam();
    }
}

function logout() {
    if (window.steamAuth) {
        window.steamAuth.logout();
    }
}

// Инициализация при загрузке страницы
document.addEventListener('DOMContentLoaded', () => {
    window.steamAuth = new SteamAuth();
    window.steamAuth.initAutoCheck();
});
