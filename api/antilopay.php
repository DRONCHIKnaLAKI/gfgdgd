<?php
// Antilopay Payment API
require_once 'config.php';
require_once 'database.php';
require_once 'auth.php';

// Установка заголовков
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization, X-API-Key');

// Обработка preflight запросов
if ($_SERVER['REQUEST_METHOD'] == 'OPTIONS') {
    http_response_code(200);
    exit();
}

// Получение пути запроса
$request_uri = $_SERVER['REQUEST_URI'];
$path = parse_url($request_uri, PHP_URL_PATH);
$path = str_replace('/api/antilopay/', '', $path);
$path = trim($path, '/');

// Получение метода запроса
$method = $_SERVER['REQUEST_METHOD'];

try {
    $db = new Database();
    $auth = new Auth();
    
    // Маршрутизация запросов
    switch ($path) {
        case 'create':
            handleCreatePayment($method, $db, $auth);
            break;
        case 'status':
            handlePaymentStatus($method, $db, $auth);
            break;
        case 'callback':
            handlePaymentCallback($method, $db, $auth);
            break;
        case 'refund':
            handlePaymentRefund($method, $db, $auth);
            break;
        case 'methods':
            handlePaymentMethods($method, $db, $auth);
            break;
        default:
            sendResponse(['error' => 'Endpoint not found'], 404);
    }
} catch (Exception $e) {
    error_log("Antilopay API Error: " . $e->getMessage());
    sendResponse(['error' => 'Internal server error'], 500);
}

// Функция отправки ответа
function sendResponse($data, $statusCode = 200) {
    http_response_code($statusCode);
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit();
}

// Создание платежа
function handleCreatePayment($method, $db, $auth) {
    if ($method !== 'POST') {
        sendResponse(['error' => 'Method not allowed'], 405);
    }
    
    $data = json_decode(file_get_contents('php://input'), true);
    
    // Проверяем обязательные поля
    if (!isset($data['amount']) || !isset($data['order_id']) || !isset($data['steam_id'])) {
        sendResponse(['error' => 'Missing required fields'], 400);
    }
    
    // Проверяем авторизацию
    $currentUser = $auth->getCurrentUser();
    if (!$currentUser || $currentUser['steam_id'] !== $data['steam_id']) {
        sendResponse(['error' => 'Unauthorized'], 401);
    }
    
    // Создаем платеж в Antilopay
    $paymentData = [
        'shop_id' => ANTILOPAY_SHOP_ID,
        'amount' => $data['amount'],
        'currency' => $data['currency'] ?? 'RUB',
        'description' => $data['description'] ?? 'Оплата заказа #' . $data['order_id'],
        'order_id' => $data['order_id'],
        'customer_email' => $data['customer_email'] ?? null,
        'customer_phone' => $data['customer_phone'] ?? null,
        'success_url' => $data['success_url'] ?? SHOP_URL . '/payment/success',
        'fail_url' => $data['fail_url'] ?? SHOP_URL . '/payment/fail',
        'callback_url' => SHOP_URL . '/api/antilopay/callback',
        'payment_methods' => $data['payment_methods'] ?? ['card', 'qiwi', 'yandex', 'webmoney'],
        'test_mode' => ANTILOPAY_TEST_MODE
    ];
    
    $antilopayResponse = createAntilopayPayment($paymentData);
    
    if ($antilopayResponse['success']) {
        // Сохраняем платеж в базе данных
        $db->createPayment([
            'payment_id' => $antilopayResponse['payment_id'],
            'order_id' => $data['order_id'],
            'player_id' => $currentUser['id'],
            'steam_id' => $data['steam_id'],
            'amount' => $data['amount'],
            'currency' => $data['currency'] ?? 'RUB',
            'payment_method' => 'antilopay',
            'status' => 'pending'
        ]);
        
        // Логируем создание платежа
        $db->log('info', 'Payment created', [
            'payment_id' => $antilopayResponse['payment_id'],
            'order_id' => $data['order_id'],
            'amount' => $data['amount']
        ], $data['steam_id']);
        
        sendResponse([
            'success' => true,
            'payment_id' => $antilopayResponse['payment_id'],
            'payment_url' => $antilopayResponse['payment_url'],
            'qr_code' => $antilopayResponse['qr_code'] ?? null
        ]);
    } else {
        sendResponse([
            'success' => false,
            'error' => $antilopayResponse['error']
        ], 400);
    }
}

// Получение статуса платежа
function handlePaymentStatus($method, $db, $auth) {
    if ($method !== 'GET') {
        sendResponse(['error' => 'Method not allowed'], 405);
    }
    
    $paymentId = $_GET['payment_id'] ?? '';
    if (!$paymentId) {
        sendResponse(['error' => 'Payment ID required'], 400);
    }
    
    // Проверяем авторизацию
    $currentUser = $auth->getCurrentUser();
    if (!$currentUser) {
        sendResponse(['error' => 'Unauthorized'], 401);
    }
    
    // Получаем статус из Antilopay
    $antilopayResponse = getAntilopayPaymentStatus($paymentId);
    
    if ($antilopayResponse['success']) {
        // Обновляем статус в базе данных
        $db->updatePaymentStatus($paymentId, $antilopayResponse['status']);
        
        sendResponse([
            'success' => true,
            'status' => $antilopayResponse['status'],
            'amount' => $antilopayResponse['amount'],
            'currency' => $antilopayResponse['currency'],
            'order_id' => $antilopayResponse['order_id'],
            'created_at' => $antilopayResponse['created_at'],
            'paid_at' => $antilopayResponse['paid_at']
        ]);
    } else {
        sendResponse([
            'success' => false,
            'error' => $antilopayResponse['error']
        ], 400);
    }
}

// Обработка callback от Antilopay
function handlePaymentCallback($method, $db, $auth) {
    if ($method !== 'POST') {
        sendResponse(['error' => 'Method not allowed'], 405);
    }
    
    $data = json_decode(file_get_contents('php://input'), true);
    
    // Проверяем подпись
    if (!verifyAntilopaySignature($data)) {
        sendResponse(['error' => 'Invalid signature'], 400);
    }
    
    $paymentId = $data['payment_id'];
    $status = $data['status'];
    $orderId = $data['order_id'];
    
    // Обновляем статус платежа
    $db->updatePaymentStatus($paymentId, $status, $orderId);
    
    // Если платеж успешен, доставляем заказ
    if ($status === 'paid') {
        $db->updateOrderStatus($orderId, 'delivered');
        
        // Логируем успешную доставку
        $db->log('info', 'Order delivered', [
            'order_id' => $orderId,
            'payment_id' => $paymentId
        ]);
        
        // Отправляем уведомления
        sendDeliveryNotifications($orderId, $db);
    }
    
    // Логируем callback
    $db->log('info', 'Payment callback received', [
        'payment_id' => $paymentId,
        'status' => $status,
        'order_id' => $orderId
    ]);
    
    sendResponse(['success' => true]);
}

// Возврат платежа
function handlePaymentRefund($method, $db, $auth) {
    if ($method !== 'POST') {
        sendResponse(['error' => 'Method not allowed'], 405);
    }
    
    $data = json_decode(file_get_contents('php://input'), true);
    
    // Проверяем авторизацию админа
    $currentUser = $auth->getCurrentUser();
    if (!$currentUser || !$auth->isAdmin($currentUser['steam_id'])) {
        sendResponse(['error' => 'Access denied'], 403);
    }
    
    $paymentId = $data['payment_id'] ?? '';
    $amount = $data['amount'] ?? null;
    
    if (!$paymentId) {
        sendResponse(['error' => 'Payment ID required'], 400);
    }
    
    // Выполняем возврат в Antilopay
    $antilopayResponse = refundAntilopayPayment($paymentId, $amount);
    
    if ($antilopayResponse['success']) {
        // Обновляем статус в базе данных
        $db->updatePaymentStatus($paymentId, 'refunded');
        
        // Логируем возврат
        $db->log('info', 'Payment refunded', [
            'payment_id' => $paymentId,
            'amount' => $antilopayResponse['amount']
        ], $currentUser['steam_id']);
        
        sendResponse([
            'success' => true,
            'refund_id' => $antilopayResponse['refund_id'],
            'amount' => $antilopayResponse['amount'],
            'status' => $antilopayResponse['status']
        ]);
    } else {
        sendResponse([
            'success' => false,
            'error' => $antilopayResponse['error']
        ], 400);
    }
}

// Получение доступных методов оплаты
function handlePaymentMethods($method, $db, $auth) {
    if ($method !== 'GET') {
        sendResponse(['error' => 'Method not allowed'], 405);
    }
    
    $methods = [
        [
            'id' => 'card',
            'name' => 'Банковская карта',
            'icon' => 'fas fa-credit-card',
            'description' => 'Visa, MasterCard, МИР',
            'enabled' => true
        ],
        [
            'id' => 'qiwi',
            'name' => 'QIWI',
            'icon' => 'fab fa-qiwi',
            'description' => 'QIWI кошелек',
            'enabled' => true
        ],
        [
            'id' => 'yandex',
            'name' => 'Яндекс.Деньги',
            'icon' => 'fas fa-wallet',
            'description' => 'Яндекс.Деньги',
            'enabled' => true
        ],
        [
            'id' => 'webmoney',
            'name' => 'WebMoney',
            'icon' => 'fas fa-money-bill-wave',
            'description' => 'WebMoney кошелек',
            'enabled' => true
        ]
    ];
    
    sendResponse([
        'success' => true,
        'methods' => $methods
    ]);
}

// Создание платежа в Antilopay
function createAntilopayPayment($data) {
    $url = (ANTILOPAY_TEST_MODE ? 'https://test-api.antilopay.com' : 'https://api.antilopay.com') . '/v1/payments';
    
    $ch = curl_init();
    curl_setopt($ch, CURLOPT_URL, $url);
    curl_setopt($ch, CURLOPT_POST, true);
    curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($data));
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_HTTPHEADER, [
        'Content-Type: application/json',
        'Authorization: Bearer ' . ANTILOPAY_API_KEY,
        'X-Shop-ID: ' . ANTILOPAY_SHOP_ID
    ]);
    curl_setopt($ch, CURLOPT_TIMEOUT, 30);
    curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, false);
    
    $response = curl_exec($ch);
    $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    
    if ($httpCode === 200) {
        $result = json_decode($response, true);
        return [
            'success' => true,
            'payment_id' => $result['data']['payment_id'],
            'payment_url' => $result['data']['payment_url'],
            'qr_code' => $result['data']['qr_code'] ?? null
        ];
    } else {
        $result = json_decode($response, true);
        return [
            'success' => false,
            'error' => $result['error'] ?? 'Payment creation failed'
        ];
    }
}

// Получение статуса платежа из Antilopay
function getAntilopayPaymentStatus($paymentId) {
    $url = (ANTILOPAY_TEST_MODE ? 'https://test-api.antilopay.com' : 'https://api.antilopay.com') . '/v1/payments/' . $paymentId;
    
    $ch = curl_init();
    curl_setopt($ch, CURLOPT_URL, $url);
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_HTTPHEADER, [
        'Authorization: Bearer ' . ANTILOPAY_API_KEY,
        'X-Shop-ID: ' . ANTILOPAY_SHOP_ID
    ]);
    curl_setopt($ch, CURLOPT_TIMEOUT, 30);
    curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, false);
    
    $response = curl_exec($ch);
    $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    
    if ($httpCode === 200) {
        $result = json_decode($response, true);
        return [
            'success' => true,
            'status' => $result['data']['status'],
            'amount' => $result['data']['amount'],
            'currency' => $result['data']['currency'],
            'order_id' => $result['data']['order_id'],
            'created_at' => $result['data']['created_at'],
            'paid_at' => $result['data']['paid_at']
        ];
    } else {
        $result = json_decode($response, true);
        return [
            'success' => false,
            'error' => $result['error'] ?? 'Failed to get payment status'
        ];
    }
}

// Возврат платежа в Antilopay
function refundAntilopayPayment($paymentId, $amount = null) {
    $url = (ANTILOPAY_TEST_MODE ? 'https://test-api.antilopay.com' : 'https://api.antilopay.com') . '/v1/refunds';
    
    $data = [
        'payment_id' => $paymentId,
        'amount' => $amount
    ];
    
    $ch = curl_init();
    curl_setopt($ch, CURLOPT_URL, $url);
    curl_setopt($ch, CURLOPT_POST, true);
    curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($data));
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_HTTPHEADER, [
        'Content-Type: application/json',
        'Authorization: Bearer ' . ANTILOPAY_API_KEY,
        'X-Shop-ID: ' . ANTILOPAY_SHOP_ID
    ]);
    curl_setopt($ch, CURLOPT_TIMEOUT, 30);
    curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, false);
    
    $response = curl_exec($ch);
    $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    
    if ($httpCode === 200) {
        $result = json_decode($response, true);
        return [
            'success' => true,
            'refund_id' => $result['data']['refund_id'],
            'amount' => $result['data']['amount'],
            'status' => $result['data']['status']
        ];
    } else {
        $result = json_decode($response, true);
        return [
            'success' => false,
            'error' => $result['error'] ?? 'Refund failed'
        ];
    }
}

// Проверка подписи Antilopay
function verifyAntilopaySignature($data) {
    $signature = $data['signature'] ?? '';
    unset($data['signature']);
    
    $expectedSignature = hash_hmac('sha256', json_encode($data), ANTILOPAY_SECRET_KEY);
    
    return hash_equals($expectedSignature, $signature);
}

// Отправка уведомлений о доставке
function sendDeliveryNotifications($orderId, $db) {
    $order = $db->getOrder($orderId);
    if (!$order) {
        return;
    }
    
    // Email уведомление
    if (SEND_EMAIL_NOTIFICATIONS && $order['email']) {
        sendEmailNotification($order);
    }
    
    // Discord уведомление
    if (SEND_DISCORD_NOTIFICATIONS && DISCORD_WEBHOOK_URL) {
        sendDiscordNotification($order);
    }
}

// Отправка email уведомления
function sendEmailNotification($order) {
    $subject = 'Заказ доставлен - ' . SHOP_NAME;
    $message = "Ваш заказ #{$order['order_id']} успешно доставлен в игру!";
    
    $headers = [
        'From: ' . SHOP_EMAIL,
        'Content-Type: text/html; charset=UTF-8'
    ];
    
    mail($order['email'], $subject, $message, implode("\r\n", $headers));
}

// Отправка Discord уведомления
function sendDiscordNotification($order) {
    $data = [
        'content' => "🎉 Заказ #{$order['order_id']} доставлен игроку {$order['steam_id']}",
        'embeds' => [
            [
                'title' => 'Заказ доставлен',
                'color' => 0x00ff00,
                'fields' => [
                    ['name' => 'ID заказа', 'value' => $order['order_id'], 'inline' => true],
                    ['name' => 'Steam ID', 'value' => $order['steam_id'], 'inline' => true],
                    ['name' => 'Сумма', 'value' => $order['total_amount'] . ' ' . $order['currency'], 'inline' => true]
                ],
                'timestamp' => date('c')
            ]
        ]
    ];
    
    $ch = curl_init();
    curl_setopt($ch, CURLOPT_URL, DISCORD_WEBHOOK_URL);
    curl_setopt($ch, CURLOPT_POST, true);
    curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($data));
    curl_setopt($ch, CURLOPT_HTTPHEADER, ['Content-Type: application/json']);
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_TIMEOUT, 10);
    curl_exec($ch);
    curl_close($ch);
}
?>
