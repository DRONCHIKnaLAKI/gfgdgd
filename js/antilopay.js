// Antilopay Payment Integration
class Antilopay {
    constructor() {
        this.apiKey = '';
        this.secretKey = '';
        this.shopId = '';
        this.testMode = false;
        this.baseUrl = 'https://api.antilopay.com';
        this.testBaseUrl = 'https://test-api.antilopay.com';
        this.init();
    }

    init() {
        this.loadSettings();
    }

    async loadSettings() {
        try {
            const response = await fetch('/api/settings/antilopay');
            const data = await response.json();
            if (data.success) {
                this.apiKey = data.settings.antilopay_api_key;
                this.secretKey = data.settings.antilopay_secret_key;
                this.shopId = data.settings.antilopay_shop_id;
                this.testMode = data.settings.antilopay_test_mode;
            }
        } catch (error) {
            console.error('Error loading Antilopay settings:', error);
        }
    }

    // Создать платеж
    async createPayment(paymentData) {
        try {
            const payment = {
                shop_id: this.shopId,
                amount: paymentData.amount,
                currency: paymentData.currency || 'RUB',
                description: paymentData.description,
                order_id: paymentData.order_id,
                customer_email: paymentData.customer_email,
                customer_phone: paymentData.customer_phone,
                success_url: paymentData.success_url || `${window.location.origin}/payment/success`,
                fail_url: paymentData.fail_url || `${window.location.origin}/payment/fail`,
                callback_url: paymentData.callback_url || `${window.location.origin}/api/payment/antilopay/callback`,
                payment_methods: paymentData.payment_methods || ['card', 'qiwi', 'yandex', 'webmoney'],
                test_mode: this.testMode
            };

            const response = await this.makeRequest('/v1/payments', 'POST', payment);
            
            if (response.success) {
                return {
                    success: true,
                    payment_id: response.data.payment_id,
                    payment_url: response.data.payment_url,
                    qr_code: response.data.qr_code
                };
            } else {
                return {
                    success: false,
                    error: response.error || 'Ошибка создания платежа'
                };
            }
        } catch (error) {
            console.error('Antilopay payment creation error:', error);
            return {
                success: false,
                error: 'Ошибка создания платежа'
            };
        }
    }

    // Получить статус платежа
    async getPaymentStatus(paymentId) {
        try {
            const response = await this.makeRequest(`/v1/payments/${paymentId}`, 'GET');
            
            if (response.success) {
                return {
                    success: true,
                    status: response.data.status,
                    amount: response.data.amount,
                    currency: response.data.currency,
                    order_id: response.data.order_id,
                    created_at: response.data.created_at,
                    paid_at: response.data.paid_at
                };
            } else {
                return {
                    success: false,
                    error: response.error || 'Ошибка получения статуса платежа'
                };
            }
        } catch (error) {
            console.error('Antilopay status check error:', error);
            return {
                success: false,
                error: 'Ошибка получения статуса платежа'
            };
        }
    }

    // Отменить платеж
    async cancelPayment(paymentId) {
        try {
            const response = await this.makeRequest(`/v1/payments/${paymentId}/cancel`, 'POST');
            
            if (response.success) {
                return {
                    success: true,
                    message: 'Платеж отменен'
                };
            } else {
                return {
                    success: false,
                    error: response.error || 'Ошибка отмены платежа'
                };
            }
        } catch (error) {
            console.error('Antilopay cancel error:', error);
            return {
                success: false,
                error: 'Ошибка отмены платежа'
            };
        }
    }

    // Возврат платежа
    async refundPayment(paymentId, amount = null) {
        try {
            const refundData = {
                payment_id: paymentId,
                amount: amount // Если не указано, возвращается полная сумма
            };

            const response = await this.makeRequest('/v1/refunds', 'POST', refundData);
            
            if (response.success) {
                return {
                    success: true,
                    refund_id: response.data.refund_id,
                    amount: response.data.amount,
                    status: response.data.status
                };
            } else {
                return {
                    success: false,
                    error: response.error || 'Ошибка возврата платежа'
                };
            }
        } catch (error) {
            console.error('Antilopay refund error:', error);
            return {
                success: false,
                error: 'Ошибка возврата платежа'
            };
        }
    }

    // Получить список платежей
    async getPayments(filters = {}) {
        try {
            const params = new URLSearchParams();
            
            if (filters.status) params.append('status', filters.status);
            if (filters.payment_method) params.append('payment_method', filters.payment_method);
            if (filters.date_from) params.append('date_from', filters.date_from);
            if (filters.date_to) params.append('date_to', filters.date_to);
            if (filters.limit) params.append('limit', filters.limit);
            if (filters.offset) params.append('offset', filters.offset);

            const response = await this.makeRequest(`/v1/payments?${params.toString()}`, 'GET');
            
            if (response.success) {
                return {
                    success: true,
                    payments: response.data.payments,
                    total: response.data.total,
                    limit: response.data.limit,
                    offset: response.data.offset
                };
            } else {
                return {
                    success: false,
                    error: response.error || 'Ошибка получения списка платежей'
                };
            }
        } catch (error) {
            console.error('Antilopay payments list error:', error);
            return {
                success: false,
                error: 'Ошибка получения списка платежей'
            };
        }
    }

    // Получить статистику
    async getStatistics(period = 'today') {
        try {
            const response = await this.makeRequest(`/v1/statistics?period=${period}`, 'GET');
            
            if (response.success) {
                return {
                    success: true,
                    statistics: response.data
                };
            } else {
                return {
                    success: false,
                    error: response.error || 'Ошибка получения статистики'
                };
            }
        } catch (error) {
            console.error('Antilopay statistics error:', error);
            return {
                success: false,
                error: 'Ошибка получения статистики'
            };
        }
    }

    // Проверить webhook подпись
    verifyWebhookSignature(payload, signature) {
        const expectedSignature = this.generateSignature(payload);
        return signature === expectedSignature;
    }

    // Сгенерировать подпись
    generateSignature(data) {
        const crypto = require('crypto');
        const stringToSign = JSON.stringify(data) + this.secretKey;
        return crypto.createHash('sha256').update(stringToSign).digest('hex');
    }

    // Выполнить запрос к API
    async makeRequest(endpoint, method = 'GET', data = null) {
        const url = `${this.testMode ? this.testBaseUrl : this.baseUrl}${endpoint}`;
        
        const options = {
            method,
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${this.apiKey}`,
                'X-Shop-ID': this.shopId
            }
        };

        if (data) {
            options.body = JSON.stringify(data);
        }

        try {
            const response = await fetch(url, options);
            const result = await response.json();
            
            if (!response.ok) {
                throw new Error(result.error || `HTTP ${response.status}`);
            }
            
            return result;
        } catch (error) {
            console.error('Antilopay API request error:', error);
            throw error;
        }
    }

    // Обработать callback от Antilopay
    async handleCallback(callbackData) {
        try {
            // Проверить подпись
            const signature = callbackData.signature;
            delete callbackData.signature;
            
            if (!this.verifyWebhookSignature(callbackData, signature)) {
                throw new Error('Invalid signature');
            }

            // Обработать данные callback
            const paymentId = callbackData.payment_id;
            const status = callbackData.status;
            const orderId = callbackData.order_id;

            // Обновить статус платежа в базе данных
            const updateResult = await this.updatePaymentStatus(paymentId, status, orderId);
            
            if (updateResult.success) {
                // Если платеж успешен, доставить товары
                if (status === 'paid') {
                    await this.deliverOrder(orderId);
                }
                
                return {
                    success: true,
                    message: 'Callback processed successfully'
                };
            } else {
                return {
                    success: false,
                    error: 'Failed to update payment status'
                };
            }
        } catch (error) {
            console.error('Antilopay callback error:', error);
            return {
                success: false,
                error: error.message
            };
        }
    }

    // Обновить статус платежа в базе данных
    async updatePaymentStatus(paymentId, status, orderId) {
        try {
            const response = await fetch('/api/payments/update', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    payment_id: paymentId,
                    status: status,
                    order_id: orderId
                })
            });

            const result = await response.json();
            return result;
        } catch (error) {
            console.error('Error updating payment status:', error);
            return {
                success: false,
                error: 'Failed to update payment status'
            };
        }
    }

    // Доставить заказ
    async deliverOrder(orderId) {
        try {
            const response = await fetch('/api/orders/deliver', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    order_id: orderId
                })
            });

            const result = await response.json();
            return result;
        } catch (error) {
            console.error('Error delivering order:', error);
            return {
                success: false,
                error: 'Failed to deliver order'
            };
        }
    }

    // Получить доступные методы оплаты
    getAvailablePaymentMethods() {
        return [
            {
                id: 'card',
                name: 'Банковская карта',
                icon: 'fas fa-credit-card',
                description: 'Visa, MasterCard, МИР'
            },
            {
                id: 'qiwi',
                name: 'QIWI',
                icon: 'fab fa-qiwi',
                description: 'QIWI кошелек'
            },
            {
                id: 'yandex',
                name: 'Яндекс.Деньги',
                icon: 'fas fa-wallet',
                description: 'Яндекс.Деньги'
            },
            {
                id: 'webmoney',
                name: 'WebMoney',
                icon: 'fas fa-money-bill-wave',
                description: 'WebMoney кошелек'
            }
        ];
    }

    // Создать QR код для оплаты
    generateQRCode(paymentUrl) {
        // Используем QR.js или другую библиотеку для генерации QR кода
        const qrContainer = document.createElement('div');
        qrContainer.className = 'qr-code-container';
        
        // Здесь можно использовать библиотеку qrcode.js
        // QRCode.toCanvas(qrContainer, paymentUrl, function (error) {
        //     if (error) console.error(error);
        // });
        
        return qrContainer;
    }

    // Показать модальное окно оплаты
    showPaymentModal(paymentData) {
        const modal = document.createElement('div');
        modal.className = 'modal payment-modal';
        modal.innerHTML = `
            <div class="modal-content">
                <div class="modal-header">
                    <h3>Оплата заказа</h3>
                    <span class="close" onclick="this.closest('.modal').remove()">&times;</span>
                </div>
                <div class="modal-body">
                    <div class="payment-info">
                        <p><strong>Сумма:</strong> ${paymentData.amount} ${paymentData.currency}</p>
                        <p><strong>Описание:</strong> ${paymentData.description}</p>
                    </div>
                    <div class="payment-methods">
                        <h4>Выберите способ оплаты:</h4>
                        <div class="payment-methods-grid">
                            ${this.getAvailablePaymentMethods().map(method => `
                                <div class="payment-method" onclick="antilopay.selectPaymentMethod('${method.id}')">
                                    <i class="${method.icon}"></i>
                                    <span>${method.name}</span>
                                </div>
                            `).join('')}
                        </div>
                    </div>
                    <div class="payment-actions">
                        <button class="btn btn-secondary" onclick="this.closest('.modal').remove()">Отмена</button>
                        <button class="btn btn-primary" onclick="antilopay.processPayment()">Оплатить</button>
                    </div>
                </div>
            </div>
        `;
        
        document.body.appendChild(modal);
        this.currentPaymentData = paymentData;
    }

    // Выбрать метод оплаты
    selectPaymentMethod(methodId) {
        this.selectedPaymentMethod = methodId;
        
        // Обновить UI
        document.querySelectorAll('.payment-method').forEach(method => {
            method.classList.remove('selected');
        });
        
        document.querySelector(`[onclick="antilopay.selectPaymentMethod('${methodId}')"]`).classList.add('selected');
    }

    // Обработать платеж
    async processPayment() {
        if (!this.selectedPaymentMethod) {
            this.showNotification('Выберите способ оплаты', 'error');
            return;
        }

        try {
            this.showLoading('Создание платежа...');
            
            const paymentData = {
                ...this.currentPaymentData,
                payment_methods: [this.selectedPaymentMethod]
            };

            const result = await this.createPayment(paymentData);
            
            if (result.success) {
                // Перенаправить на страницу оплаты
                window.location.href = result.payment_url;
            } else {
                this.showNotification(result.error, 'error');
            }
        } catch (error) {
            this.showNotification('Ошибка создания платежа', 'error');
        } finally {
            this.hideLoading();
        }
    }

    // Показать загрузку
    showLoading(message = 'Загрузка...') {
        const loading = document.createElement('div');
        loading.className = 'loading-overlay';
        loading.innerHTML = `
            <div class="loading-spinner">
                <i class="fas fa-spinner fa-spin"></i>
                <span>${message}</span>
            </div>
        `;
        document.body.appendChild(loading);
    }

    // Скрыть загрузку
    hideLoading() {
        const loading = document.querySelector('.loading-overlay');
        if (loading) {
            loading.remove();
        }
    }

    // Показать уведомление
    showNotification(message, type = 'info') {
        const notification = document.createElement('div');
        notification.className = `notification notification-${type}`;
        notification.innerHTML = `
            <i class="fas fa-${type === 'success' ? 'check' : type === 'error' ? 'times' : 'info'}"></i>
            <span>${message}</span>
        `;

        document.body.appendChild(notification);

        setTimeout(() => notification.classList.add('show'), 100);

        setTimeout(() => {
            notification.classList.remove('show');
            setTimeout(() => notification.remove(), 300);
        }, 3000);
    }
}

// Глобальные функции
function showPaymentModal(paymentData) {
    if (window.antilopay) {
        window.antilopay.showPaymentModal(paymentData);
    }
}

// Инициализация
document.addEventListener('DOMContentLoaded', () => {
    window.antilopay = new Antilopay();
});
