// Admin Panel JavaScript
class AdminPanel {
    constructor() {
        this.currentUser = null;
        this.currentSection = 'dashboard';
        this.data = {
            servers: [],
            items: [],
            categories: [],
            orders: [],
            players: [],
            vip: [],
            payments: []
        };
        
        this.init();
    }

    init() {
        this.checkAuth();
        this.setupEventListeners();
        this.loadDashboardData();
    }

    setupEventListeners() {
        // Form submissions
        document.getElementById('addServerForm')?.addEventListener('submit', (e) => this.handleAddServer(e));
        document.getElementById('addItemForm')?.addEventListener('submit', (e) => this.handleAddItem(e));
        document.getElementById('addCategoryForm')?.addEventListener('submit', (e) => this.handleAddCategory(e));
        document.getElementById('addVipForm')?.addEventListener('submit', (e) => this.handleAddVip(e));
        
        // Settings forms
        document.getElementById('generalSettingsForm')?.addEventListener('submit', (e) => this.handleSaveSettings(e, 'general'));
        document.getElementById('antilopaySettingsForm')?.addEventListener('submit', (e) => this.handleSaveSettings(e, 'antilopay'));
        document.getElementById('steamSettingsForm')?.addEventListener('submit', (e) => this.handleSaveSettings(e, 'steam'));
        document.getElementById('notificationSettingsForm')?.addEventListener('submit', (e) => this.handleSaveSettings(e, 'notifications'));

        // Modal close on outside click
        window.addEventListener('click', (e) => {
            if (e.target.classList.contains('modal')) {
                this.closeAllModals();
            }
        });
    }

    async checkAuth() {
        try {
            const token = localStorage.getItem('admin_token');
            if (!token) {
                this.redirectToLogin();
                return;
            }

            const response = await this.apiRequest('/admin/verify', 'GET');
            if (response.success) {
                this.currentUser = response.user;
                this.updateUserInterface();
            } else {
                this.redirectToLogin();
            }
        } catch (error) {
            console.error('Auth check failed:', error);
            this.redirectToLogin();
        }
    }

    redirectToLogin() {
        window.location.href = '/admin/login.html';
    }

    updateUserInterface() {
        if (this.currentUser) {
            document.getElementById('adminName').textContent = this.currentUser.display_name || 'Администратор';
            document.getElementById('adminAvatar').src = this.currentUser.avatar || 'https://via.placeholder.com/40x40/2c3e50/ffffff?text=A';
        }
    }

    showSection(sectionName) {
        // Hide all sections
        document.querySelectorAll('.admin-section').forEach(section => {
            section.classList.remove('active');
        });

        // Remove active class from all nav links
        document.querySelectorAll('.admin-nav-link').forEach(link => {
            link.classList.remove('active');
        });

        // Show selected section
        document.getElementById(sectionName).classList.add('active');
        
        // Add active class to nav link
        document.querySelector(`[onclick="showSection('${sectionName}')"]`).classList.add('active');

        this.currentSection = sectionName;

        // Load section data
        this.loadSectionData(sectionName);
    }

    async loadSectionData(sectionName) {
        this.showLoading();

        try {
            switch (sectionName) {
                case 'dashboard':
                    await this.loadDashboardData();
                    break;
                case 'servers':
                    await this.loadServers();
                    break;
                case 'items':
                    await this.loadItems();
                    break;
                case 'categories':
                    await this.loadCategories();
                    break;
                case 'orders':
                    await this.loadOrders();
                    break;
                case 'players':
                    await this.loadPlayers();
                    break;
                case 'vip':
                    await this.loadVip();
                    break;
                case 'payments':
                    await this.loadPayments();
                    break;
                case 'settings':
                    await this.loadSettings();
                    break;
            }
        } catch (error) {
            console.error(`Error loading ${sectionName}:`, error);
            this.showNotification('Ошибка загрузки данных', 'error');
        } finally {
            this.hideLoading();
        }
    }

    async loadDashboardData() {
        try {
            const response = await this.apiRequest('/admin/dashboard', 'GET');
            if (response.success) {
                this.updateDashboardStats(response.data);
                this.updateRecentOrders(response.data.recent_orders);
                this.updatePopularItems(response.data.popular_items);
            }
        } catch (error) {
            console.error('Error loading dashboard:', error);
        }
    }

    updateDashboardStats(data) {
        document.getElementById('totalPlayers').textContent = data.total_players || 0;
        document.getElementById('totalOrders').textContent = data.total_orders || 0;
        document.getElementById('totalRevenue').textContent = `${data.total_revenue || 0} ₽`;
        document.getElementById('activeVip').textContent = data.active_vip || 0;
    }

    updateRecentOrders(orders) {
        const container = document.getElementById('recentOrders');
        if (!container) return;

        if (!orders || orders.length === 0) {
            container.innerHTML = '<p class="text-center text-muted">Нет заказов</p>';
            return;
        }

        container.innerHTML = orders.map(order => `
            <div class="recent-order-item">
                <div class="recent-order-info">
                    <div class="recent-order-id">#${order.order_id}</div>
                    <div class="recent-order-steam">${order.steam_id}</div>
                </div>
                <div class="recent-order-amount">${order.total_amount} ₽</div>
            </div>
        `).join('');
    }

    updatePopularItems(items) {
        const container = document.getElementById('popularItems');
        if (!container) return;

        if (!items || items.length === 0) {
            container.innerHTML = '<p class="text-center text-muted">Нет товаров</p>';
            return;
        }

        container.innerHTML = items.map(item => `
            <div class="popular-item">
                <div class="popular-item-image">
                    <img src="${item.image_url || 'https://via.placeholder.com/40x40'}" alt="${item.name}">
                </div>
                <div class="popular-item-info">
                    <div class="popular-item-name">${item.name}</div>
                    <div class="popular-item-price">${item.price} ₽</div>
                </div>
            </div>
        `).join('');
    }

    async loadServers() {
        try {
            const response = await this.apiRequest('/admin/servers', 'GET');
            if (response.success) {
                this.data.servers = response.data;
                this.renderServersTable();
            }
        } catch (error) {
            console.error('Error loading servers:', error);
        }
    }

    renderServersTable() {
        const tbody = document.getElementById('serversTable');
        if (!tbody) return;

        if (this.data.servers.length === 0) {
            tbody.innerHTML = '<tr><td colspan="6" class="text-center">Нет серверов</td></tr>';
            return;
        }

        tbody.innerHTML = this.data.servers.map(server => `
            <tr>
                <td>${server.id}</td>
                <td>${server.name}</td>
                <td>${server.ip}</td>
                <td>${server.online || 0}/${server.max_players}</td>
                <td><span class="status-badge ${server.is_active ? 'active' : 'inactive'}">${server.is_active ? 'Активен' : 'Неактивен'}</span></td>
                <td>
                    <div class="action-buttons">
                        <button class="btn-action btn-edit" onclick="adminPanel.editServer(${server.id})">
                            <i class="fas fa-edit"></i>
                        </button>
                        <button class="btn-action btn-delete" onclick="adminPanel.deleteServer(${server.id})">
                            <i class="fas fa-trash"></i>
                        </button>
                    </div>
                </td>
            </tr>
        `).join('');
    }

    async loadItems() {
        try {
            const response = await this.apiRequest('/admin/items', 'GET');
            if (response.success) {
                this.data.items = response.data.items;
                this.data.categories = response.data.categories;
                this.renderItemsTable();
                this.updateCategoryFilter();
            }
        } catch (error) {
            console.error('Error loading items:', error);
        }
    }

    renderItemsTable() {
        const tbody = document.getElementById('itemsTable');
        if (!tbody) return;

        if (this.data.items.length === 0) {
            tbody.innerHTML = '<tr><td colspan="8" class="text-center">Нет товаров</td></tr>';
            return;
        }

        tbody.innerHTML = this.data.items.map(item => `
            <tr>
                <td>${item.id}</td>
                <td>
                    <img src="${item.image_url || 'https://via.placeholder.com/40x40'}" 
                         alt="${item.name}" style="width: 40px; height: 40px; object-fit: cover; border-radius: 5px;">
                </td>
                <td>${item.name}</td>
                <td>${this.getCategoryName(item.category_id)}</td>
                <td>${item.price} ₽</td>
                <td>${item.item_type}</td>
                <td><span class="status-badge ${item.is_active ? 'active' : 'inactive'}">${item.is_active ? 'Активен' : 'Неактивен'}</span></td>
                <td>
                    <div class="action-buttons">
                        <button class="btn-action btn-edit" onclick="adminPanel.editItem(${item.id})">
                            <i class="fas fa-edit"></i>
                        </button>
                        <button class="btn-action btn-delete" onclick="adminPanel.deleteItem(${item.id})">
                            <i class="fas fa-trash"></i>
                        </button>
                    </div>
                </td>
            </tr>
        `).join('');
    }

    getCategoryName(categoryId) {
        const category = this.data.categories.find(cat => cat.id === categoryId);
        return category ? category.name : 'Неизвестно';
    }

    updateCategoryFilter() {
        const select = document.getElementById('itemCategoryFilter');
        if (!select) return;

        select.innerHTML = '<option value="">Все категории</option>' +
            this.data.categories.map(cat => 
                `<option value="${cat.id}">${cat.name}</option>`
            ).join('');
    }

    async loadCategories() {
        try {
            const response = await this.apiRequest('/admin/categories', 'GET');
            if (response.success) {
                this.data.categories = response.data;
                this.renderCategoriesTable();
            }
        } catch (error) {
            console.error('Error loading categories:', error);
        }
    }

    renderCategoriesTable() {
        const tbody = document.getElementById('categoriesTable');
        if (!tbody) return;

        if (this.data.categories.length === 0) {
            tbody.innerHTML = '<tr><td colspan="7" class="text-center">Нет категорий</td></tr>';
            return;
        }

        tbody.innerHTML = this.data.categories.map(category => `
            <tr>
                <td>${category.id}</td>
                <td>${category.name}</td>
                <td>${category.slug}</td>
                <td><i class="${category.icon}"></i></td>
                <td>${category.sort_order}</td>
                <td><span class="status-badge ${category.is_active ? 'active' : 'inactive'}">${category.is_active ? 'Активна' : 'Неактивна'}</span></td>
                <td>
                    <div class="action-buttons">
                        <button class="btn-action btn-edit" onclick="adminPanel.editCategory(${category.id})">
                            <i class="fas fa-edit"></i>
                        </button>
                        <button class="btn-action btn-delete" onclick="adminPanel.deleteCategory(${category.id})">
                            <i class="fas fa-trash"></i>
                        </button>
                    </div>
                </td>
            </tr>
        `).join('');
    }

    async loadOrders() {
        try {
            const response = await this.apiRequest('/admin/orders', 'GET');
            if (response.success) {
                this.data.orders = response.data;
                this.renderOrdersTable();
            }
        } catch (error) {
            console.error('Error loading orders:', error);
        }
    }

    renderOrdersTable() {
        const tbody = document.getElementById('ordersTable');
        if (!tbody) return;

        if (this.data.orders.length === 0) {
            tbody.innerHTML = '<tr><td colspan="7" class="text-center">Нет заказов</td></tr>';
            return;
        }

        tbody.innerHTML = this.data.orders.map(order => `
            <tr>
                <td>#${order.order_id}</td>
                <td>${order.steam_id}</td>
                <td>${order.total_amount} ₽</td>
                <td><span class="status-badge ${order.status}">${this.getStatusText(order.status)}</span></td>
                <td><span class="status-badge ${order.payment_status}">${this.getStatusText(order.payment_status)}</span></td>
                <td>${new Date(order.created_at).toLocaleDateString()}</td>
                <td>
                    <div class="action-buttons">
                        <button class="btn-action btn-view" onclick="adminPanel.viewOrder('${order.order_id}')">
                            <i class="fas fa-eye"></i>
                        </button>
                        <button class="btn-action btn-edit" onclick="adminPanel.updateOrderStatus('${order.order_id}')">
                            <i class="fas fa-edit"></i>
                        </button>
                    </div>
                </td>
            </tr>
        `).join('');
    }

    getStatusText(status) {
        const statusTexts = {
            'pending': 'Ожидает',
            'processing': 'Обрабатывается',
            'delivered': 'Доставлен',
            'failed': 'Ошибка',
            'paid': 'Оплачен',
            'refunded': 'Возврат',
            'active': 'Активен',
            'inactive': 'Неактивен'
        };
        return statusTexts[status] || status;
    }

    async loadPlayers() {
        try {
            const response = await this.apiRequest('/admin/players', 'GET');
            if (response.success) {
                this.data.players = response.data;
                this.renderPlayersTable();
            }
        } catch (error) {
            console.error('Error loading players:', error);
        }
    }

    renderPlayersTable() {
        const tbody = document.getElementById('playersTable');
        if (!tbody) return;

        if (this.data.players.length === 0) {
            tbody.innerHTML = '<tr><td colspan="8" class="text-center">Нет игроков</td></tr>';
            return;
        }

        tbody.innerHTML = this.data.players.map(player => `
            <tr>
                <td>${player.steam_id}</td>
                <td>${player.display_name}</td>
                <td>${player.email || '-'}</td>
                <td>${player.total_orders || 0}</td>
                <td>${player.total_spent || 0} ₽</td>
                <td>${player.vip_type || '-'}</td>
                <td>${player.last_seen ? new Date(player.last_seen).toLocaleDateString() : '-'}</td>
                <td>
                    <div class="action-buttons">
                        <button class="btn-action btn-view" onclick="adminPanel.viewPlayer('${player.steam_id}')">
                            <i class="fas fa-eye"></i>
                        </button>
                        <button class="btn-action btn-edit" onclick="adminPanel.editPlayer('${player.steam_id}')">
                            <i class="fas fa-edit"></i>
                        </button>
                    </div>
                </td>
            </tr>
        `).join('');
    }

    async loadVip() {
        try {
            const response = await this.apiRequest('/admin/vip', 'GET');
            if (response.success) {
                this.data.vip = response.data;
                this.renderVipTable();
            }
        } catch (error) {
            console.error('Error loading VIP:', error);
        }
    }

    renderVipTable() {
        const tbody = document.getElementById('vipTable');
        if (!tbody) return;

        if (this.data.vip.length === 0) {
            tbody.innerHTML = '<tr><td colspan="7" class="text-center">Нет VIP статусов</td></tr>';
            return;
        }

        tbody.innerHTML = this.data.vip.map(vip => `
            <tr>
                <td>${vip.steam_id}</td>
                <td>${vip.display_name}</td>
                <td>${vip.vip_type}</td>
                <td>${new Date(vip.start_date).toLocaleDateString()}</td>
                <td>${new Date(vip.end_date).toLocaleDateString()}</td>
                <td><span class="status-badge ${vip.is_active ? 'active' : 'inactive'}">${vip.is_active ? 'Активен' : 'Неактивен'}</span></td>
                <td>
                    <div class="action-buttons">
                        <button class="btn-action btn-edit" onclick="adminPanel.editVip('${vip.steam_id}')">
                            <i class="fas fa-edit"></i>
                        </button>
                        <button class="btn-action btn-delete" onclick="adminPanel.removeVip('${vip.steam_id}')">
                            <i class="fas fa-trash"></i>
                        </button>
                    </div>
                </td>
            </tr>
        `).join('');
    }

    async loadPayments() {
        try {
            const response = await this.apiRequest('/admin/payments', 'GET');
            if (response.success) {
                this.data.payments = response.data;
                this.renderPaymentsTable();
            }
        } catch (error) {
            console.error('Error loading payments:', error);
        }
    }

    renderPaymentsTable() {
        const tbody = document.getElementById('paymentsTable');
        if (!tbody) return;

        if (this.data.payments.length === 0) {
            tbody.innerHTML = '<tr><td colspan="8" class="text-center">Нет платежей</td></tr>';
            return;
        }

        tbody.innerHTML = this.data.payments.map(payment => `
            <tr>
                <td>#${payment.payment_id}</td>
                <td>#${payment.order_id}</td>
                <td>${payment.steam_id}</td>
                <td>${payment.amount} ${payment.currency}</td>
                <td>${payment.payment_method}</td>
                <td><span class="status-badge ${payment.status}">${this.getStatusText(payment.status)}</span></td>
                <td>${new Date(payment.created_at).toLocaleDateString()}</td>
                <td>
                    <div class="action-buttons">
                        <button class="btn-action btn-view" onclick="adminPanel.viewPayment('${payment.payment_id}')">
                            <i class="fas fa-eye"></i>
                        </button>
                        ${payment.status === 'paid' ? 
                            `<button class="btn-action btn-delete" onclick="adminPanel.refundPayment('${payment.payment_id}')">
                                <i class="fas fa-undo"></i>
                            </button>` : ''
                        }
                    </div>
                </td>
            </tr>
        `).join('');
    }

    async loadSettings() {
        try {
            const response = await this.apiRequest('/admin/settings', 'GET');
            if (response.success) {
                this.populateSettingsForms(response.data);
            }
        } catch (error) {
            console.error('Error loading settings:', error);
        }
    }

    populateSettingsForms(settings) {
        // General settings
        document.getElementById('shopName').value = settings.shop_name || '';
        document.getElementById('shopUrl').value = settings.shop_url || '';
        document.getElementById('shopEmail').value = settings.shop_email || '';
        document.getElementById('shopCurrency').value = settings.shop_currency || 'RUB';

        // Antilopay settings
        document.getElementById('antilopayApiKey').value = settings.antilopay_api_key || '';
        document.getElementById('antilopaySecretKey').value = settings.antilopay_secret_key || '';
        document.getElementById('antilopayShopId').value = settings.antilopay_shop_id || '';
        document.getElementById('antilopayTestMode').checked = settings.antilopay_test_mode || false;

        // Steam settings
        document.getElementById('steamApiKey').value = settings.steam_api_key || '';
        document.getElementById('steamReturnUrl').value = settings.steam_return_url || '';

        // Notification settings
        document.getElementById('discordWebhook').value = settings.discord_webhook || '';
        document.getElementById('emailNotifications').checked = settings.email_notifications || false;
        document.getElementById('discordNotifications').checked = settings.discord_notifications || false;
    }

    // Form handlers
    async handleAddServer(e) {
        e.preventDefault();
        const formData = new FormData(e.target);
        const data = Object.fromEntries(formData.entries());
        data.is_active = formData.has('is_active');

        try {
            const response = await this.apiRequest('/admin/servers', 'POST', data);
            if (response.success) {
                this.showNotification('Сервер успешно добавлен', 'success');
                this.closeModal('addServerModal');
                this.loadServers();
            }
        } catch (error) {
            this.showNotification('Ошибка добавления сервера', 'error');
        }
    }

    async handleAddItem(e) {
        e.preventDefault();
        const formData = new FormData(e.target);
        const data = Object.fromEntries(formData.entries());
        data.is_popular = formData.has('is_popular');
        data.is_featured = formData.has('is_featured');
        data.is_active = formData.has('is_active');

        try {
            const response = await this.apiRequest('/admin/items', 'POST', data);
            if (response.success) {
                this.showNotification('Товар успешно добавлен', 'success');
                this.closeModal('addItemModal');
                this.loadItems();
            }
        } catch (error) {
            this.showNotification('Ошибка добавления товара', 'error');
        }
    }

    async handleAddCategory(e) {
        e.preventDefault();
        const formData = new FormData(e.target);
        const data = Object.fromEntries(formData.entries());
        data.is_active = formData.has('is_active');

        try {
            const response = await this.apiRequest('/admin/categories', 'POST', data);
            if (response.success) {
                this.showNotification('Категория успешно добавлена', 'success');
                this.closeModal('addCategoryModal');
                this.loadCategories();
            }
        } catch (error) {
            this.showNotification('Ошибка добавления категории', 'error');
        }
    }

    async handleAddVip(e) {
        e.preventDefault();
        const formData = new FormData(e.target);
        const data = Object.fromEntries(formData.entries());

        try {
            const response = await this.apiRequest('/admin/vip', 'POST', data);
            if (response.success) {
                this.showNotification('VIP статус успешно выдан', 'success');
                this.closeModal('addVipModal');
                this.loadVip();
            }
        } catch (error) {
            this.showNotification('Ошибка выдачи VIP статуса', 'error');
        }
    }

    async handleSaveSettings(e, type) {
        e.preventDefault();
        const formData = new FormData(e.target);
        const data = Object.fromEntries(formData.entries());

        try {
            const response = await this.apiRequest('/admin/settings', 'POST', { type, data });
            if (response.success) {
                this.showNotification('Настройки успешно сохранены', 'success');
            }
        } catch (error) {
            this.showNotification('Ошибка сохранения настроек', 'error');
        }
    }

    // Modal functions
    showModal(modalId) {
        document.getElementById(modalId).style.display = 'block';
    }

    closeModal(modalId) {
        document.getElementById(modalId).style.display = 'none';
    }

    closeAllModals() {
        document.querySelectorAll('.modal').forEach(modal => {
            modal.style.display = 'none';
        });
    }

    // Utility functions
    showLoading() {
        document.getElementById('loadingOverlay').style.display = 'block';
    }

    hideLoading() {
        document.getElementById('loadingOverlay').style.display = 'none';
    }

    showNotification(message, type = 'info') {
        // Create notification element
        const notification = document.createElement('div');
        notification.className = `notification notification-${type}`;
        notification.innerHTML = `
            <i class="fas fa-${type === 'success' ? 'check' : type === 'error' ? 'times' : 'info'}"></i>
            <span>${message}</span>
        `;

        // Add to page
        document.body.appendChild(notification);

        // Show notification
        setTimeout(() => notification.classList.add('show'), 100);

        // Hide notification
        setTimeout(() => {
            notification.classList.remove('show');
            setTimeout(() => notification.remove(), 300);
        }, 3000);
    }

    async apiRequest(endpoint, method = 'GET', data = null) {
        const token = localStorage.getItem('admin_token');
        const options = {
            method,
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${token}`
            }
        };

        if (data) {
            options.body = JSON.stringify(data);
        }

        const response = await fetch(`/api${endpoint}`, options);
        return await response.json();
    }

    logout() {
        localStorage.removeItem('admin_token');
        this.redirectToLogin();
    }
}

// Global functions for HTML onclick handlers
function showSection(sectionName) {
    adminPanel.showSection(sectionName);
}

function showAddServerModal() {
    adminPanel.showModal('addServerModal');
}

function showAddItemModal() {
    adminPanel.showModal('addItemModal');
}

function showAddCategoryModal() {
    adminPanel.showModal('addCategoryModal');
}

function showAddVipModal() {
    adminPanel.showModal('addVipModal');
}

function closeModal(modalId) {
    adminPanel.closeModal(modalId);
}

function logout() {
    adminPanel.logout();
}

function toggleItemFields() {
    const itemType = document.querySelector('select[name="item_type"]').value;
    const itemIdGroup = document.getElementById('itemIdGroup');
    
    if (itemType === 'item') {
        itemIdGroup.style.display = 'block';
        itemIdGroup.querySelector('input').placeholder = 'rifle.ak';
    } else if (itemType === 'vip') {
        itemIdGroup.style.display = 'block';
        itemIdGroup.querySelector('input').placeholder = 'vip, vip+, vip++';
    } else if (itemType === 'kit') {
        itemIdGroup.style.display = 'block';
        itemIdGroup.querySelector('input').placeholder = 'starter_kit';
    } else if (itemType === 'command') {
        itemIdGroup.style.display = 'block';
        itemIdGroup.querySelector('input').placeholder = 'kit starter';
    } else {
        itemIdGroup.style.display = 'none';
    }
}

function filterItems() {
    // Implement filtering logic
}

function filterOrders() {
    // Implement filtering logic
}

function filterPlayers() {
    // Implement filtering logic
}

function filterPayments() {
    // Implement filtering logic
}

// Initialize admin panel when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    window.adminPanel = new AdminPanel();
});
