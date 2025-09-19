<?php
// Admin API для управления магазином
require_once 'config.php';
require_once 'database.php';
require_once 'auth.php';
require_once 'payment.php';

// Установка заголовков
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization, X-API-Key');

// Обработка preflight запросов
if ($_SERVER['REQUEST_METHOD'] == 'OPTIONS') {
    http_response_code(200);
    exit();
}

// Проверка авторизации админа
$auth = new Auth();
$currentUser = $auth->getCurrentUser();

if (!$currentUser || !$auth->isAdmin($currentUser['steam_id'])) {
    sendResponse(['error' => 'Access denied'], 403);
    exit();
}

// Получение пути запроса
$request_uri = $_SERVER['REQUEST_URI'];
$path = parse_url($request_uri, PHP_URL_PATH);
$path = str_replace('/api/admin/', '', $path);
$path = trim($path, '/');

// Получение метода запроса
$method = $_SERVER['REQUEST_METHOD'];

try {
    $db = new Database();
    
    // Маршрутизация запросов
    switch ($path) {
        case 'verify':
            handleAdminVerify($method);
            break;
        case 'dashboard':
            handleDashboard($method, $db);
            break;
        case 'servers':
            handleServers($method, $db);
            break;
        case 'items':
            handleItems($method, $db);
            break;
        case 'categories':
            handleCategories($method, $db);
            break;
        case 'orders':
            handleOrders($method, $db);
            break;
        case 'players':
            handlePlayers($method, $db);
            break;
        case 'vip':
            handleVip($method, $db);
            break;
        case 'payments':
            handlePayments($method, $db);
            break;
        case 'settings':
            handleSettings($method, $db);
            break;
        default:
            sendResponse(['error' => 'Endpoint not found'], 404);
    }
} catch (Exception $e) {
    error_log("Admin API Error: " . $e->getMessage());
    sendResponse(['error' => 'Internal server error'], 500);
}

// Функция отправки ответа
function sendResponse($data, $statusCode = 200) {
    http_response_code($statusCode);
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit();
}

// Проверка админских прав
function handleAdminVerify($method) {
    if ($method !== 'GET') {
        sendResponse(['error' => 'Method not allowed'], 405);
    }
    
    $auth = new Auth();
    $user = $auth->getCurrentUser();
    
    if ($user && $auth->isAdmin($user['steam_id'])) {
        sendResponse([
            'success' => true,
            'user' => $user
        ]);
    } else {
        sendResponse(['error' => 'Access denied'], 403);
    }
}

// Панель управления
function handleDashboard($method, $db) {
    if ($method !== 'GET') {
        sendResponse(['error' => 'Method not allowed'], 405);
    }
    
    $stats = $db->getServerStats();
    $recentOrders = $db->getRecentOrders(10);
    $popularItems = $db->getPopularItems(10);
    
    sendResponse([
        'success' => true,
        'data' => [
            'total_players' => $stats['total_players'],
            'total_orders' => $stats['total_orders'],
            'total_revenue' => $stats['total_revenue'],
            'active_vip' => $stats['active_vip'],
            'recent_orders' => $recentOrders,
            'popular_items' => $popularItems
        ]
    ]);
}

// Управление серверами
function handleServers($method, $db) {
    switch ($method) {
        case 'GET':
            $servers = $db->getServers();
            sendResponse([
                'success' => true,
                'data' => $servers
            ]);
            break;
            
        case 'POST':
            $data = json_decode(file_get_contents('php://input'), true);
            $serverId = $db->createServer($data);
            sendResponse([
                'success' => true,
                'id' => $serverId,
                'message' => 'Server created successfully'
            ]);
            break;
            
        case 'PUT':
            $data = json_decode(file_get_contents('php://input'), true);
            $db->updateServer($data['id'], $data);
            sendResponse([
                'success' => true,
                'message' => 'Server updated successfully'
            ]);
            break;
            
        case 'DELETE':
            $data = json_decode(file_get_contents('php://input'), true);
            $db->deleteServer($data['id']);
            sendResponse([
                'success' => true,
                'message' => 'Server deleted successfully'
            ]);
            break;
            
        default:
            sendResponse(['error' => 'Method not allowed'], 405);
    }
}

// Управление товарами
function handleItems($method, $db) {
    switch ($method) {
        case 'GET':
            $items = $db->getItems();
            $categories = $db->getCategories();
            sendResponse([
                'success' => true,
                'data' => [
                    'items' => $items,
                    'categories' => $categories
                ]
            ]);
            break;
            
        case 'POST':
            $data = json_decode(file_get_contents('php://input'), true);
            $itemId = $db->createItem($data);
            sendResponse([
                'success' => true,
                'id' => $itemId,
                'message' => 'Item created successfully'
            ]);
            break;
            
        case 'PUT':
            $data = json_decode(file_get_contents('php://input'), true);
            $db->updateItem($data['id'], $data);
            sendResponse([
                'success' => true,
                'message' => 'Item updated successfully'
            ]);
            break;
            
        case 'DELETE':
            $data = json_decode(file_get_contents('php://input'), true);
            $db->deleteItem($data['id']);
            sendResponse([
                'success' => true,
                'message' => 'Item deleted successfully'
            ]);
            break;
            
        default:
            sendResponse(['error' => 'Method not allowed'], 405);
    }
}

// Управление категориями
function handleCategories($method, $db) {
    switch ($method) {
        case 'GET':
            $categories = $db->getCategories();
            sendResponse([
                'success' => true,
                'data' => $categories
            ]);
            break;
            
        case 'POST':
            $data = json_decode(file_get_contents('php://input'), true);
            $categoryId = $db->createCategory($data);
            sendResponse([
                'success' => true,
                'id' => $categoryId,
                'message' => 'Category created successfully'
            ]);
            break;
            
        case 'PUT':
            $data = json_decode(file_get_contents('php://input'), true);
            $db->updateCategory($data['id'], $data);
            sendResponse([
                'success' => true,
                'message' => 'Category updated successfully'
            ]);
            break;
            
        case 'DELETE':
            $data = json_decode(file_get_contents('php://input'), true);
            $db->deleteCategory($data['id']);
            sendResponse([
                'success' => true,
                'message' => 'Category deleted successfully'
            ]);
            break;
            
        default:
            sendResponse(['error' => 'Method not allowed'], 405);
    }
}

// Управление заказами
function handleOrders($method, $db) {
    switch ($method) {
        case 'GET':
            $orders = $db->getOrders();
            sendResponse([
                'success' => true,
                'data' => $orders
            ]);
            break;
            
        case 'PUT':
            $data = json_decode(file_get_contents('php://input'), true);
            $db->updateOrderStatus($data['order_id'], $data['status']);
            sendResponse([
                'success' => true,
                'message' => 'Order status updated successfully'
            ]);
            break;
            
        default:
            sendResponse(['error' => 'Method not allowed'], 405);
    }
}

// Управление игроками
function handlePlayers($method, $db) {
    switch ($method) {
        case 'GET':
            $players = $db->getPlayers();
            sendResponse([
                'success' => true,
                'data' => $players
            ]);
            break;
            
        case 'PUT':
            $data = json_decode(file_get_contents('php://input'), true);
            $db->updatePlayer($data['steam_id'], $data);
            sendResponse([
                'success' => true,
                'message' => 'Player updated successfully'
            ]);
            break;
            
        default:
            sendResponse(['error' => 'Method not allowed'], 405);
    }
}

// Управление VIP
function handleVip($method, $db) {
    switch ($method) {
        case 'GET':
            $vip = $db->getVipStatuses();
            sendResponse([
                'success' => true,
                'data' => $vip
            ]);
            break;
            
        case 'POST':
            $data = json_decode(file_get_contents('php://input'), true);
            $db->setVipStatus($data);
            sendResponse([
                'success' => true,
                'message' => 'VIP status set successfully'
            ]);
            break;
            
        case 'DELETE':
            $data = json_decode(file_get_contents('php://input'), true);
            $db->removeVipStatus($data['steam_id']);
            sendResponse([
                'success' => true,
                'message' => 'VIP status removed successfully'
            ]);
            break;
            
        default:
            sendResponse(['error' => 'Method not allowed'], 405);
    }
}

// Управление платежами
function handlePayments($method, $db) {
    switch ($method) {
        case 'GET':
            $payments = $db->getPayments();
            sendResponse([
                'success' => true,
                'data' => $payments
            ]);
            break;
            
        case 'POST':
            $data = json_decode(file_get_contents('php://input'), true);
            if ($data['action'] === 'refund') {
                $payment = new Payment();
                $result = $payment->refundPayment($data['payment_id'], $data['amount']);
                sendResponse($result);
            } else {
                sendResponse(['error' => 'Invalid action'], 400);
            }
            break;
            
        default:
            sendResponse(['error' => 'Method not allowed'], 405);
    }
}

// Управление настройками
function handleSettings($method, $db) {
    switch ($method) {
        case 'GET':
            $settings = $db->getSettings();
            sendResponse([
                'success' => true,
                'data' => $settings
            ]);
            break;
            
        case 'POST':
            $data = json_decode(file_get_contents('php://input'), true);
            $db->updateSettings($data['type'], $data['data']);
            sendResponse([
                'success' => true,
                'message' => 'Settings updated successfully'
            ]);
            break;
            
        default:
            sendResponse(['error' => 'Method not allowed'], 405);
    }
}
?>
