<?php
// Steam Authentication API
require_once 'config.php';
require_once 'database.php';
require_once 'auth.php';

// Установка заголовков
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization');

// Обработка preflight запросов
if ($_SERVER['REQUEST_METHOD'] == 'OPTIONS') {
    http_response_code(200);
    exit();
}

// Получение пути запроса
$request_uri = $_SERVER['REQUEST_URI'];
$path = parse_url($request_uri, PHP_URL_PATH);
$path = str_replace('/api/auth/steam/', '', $path);
$path = trim($path, '/');

// Получение метода запроса
$method = $_SERVER['REQUEST_METHOD'];

try {
    $db = new Database();
    $auth = new Auth();
    
    // Маршрутизация запросов
    switch ($path) {
        case 'verify':
            handleSteamVerify($method, $db, $auth);
            break;
        case 'callback':
            handleSteamCallback($method, $db, $auth);
            break;
        case 'userinfo':
            handleSteamUserInfo($method, $db, $auth);
            break;
        default:
            sendResponse(['error' => 'Endpoint not found'], 404);
    }
} catch (Exception $e) {
    error_log("Steam Auth API Error: " . $e->getMessage());
    sendResponse(['error' => 'Internal server error'], 500);
}

// Функция отправки ответа
function sendResponse($data, $statusCode = 200) {
    http_response_code($statusCode);
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit();
}

// Проверка Steam аутентификации
function handleSteamVerify($method, $db, $auth) {
    if ($method !== 'POST') {
        sendResponse(['error' => 'Method not allowed'], 405);
    }
    
    // Получаем данные из POST запроса
    $openidParams = $_POST;
    
    // Проверяем, что это ответ от Steam
    if (!isset($openidParams['openid.mode']) || $openidParams['openid.mode'] !== 'check_authentication') {
        sendResponse(['error' => 'Invalid OpenID response'], 400);
    }
    
    // Проверяем подпись
    if (!verifySteamSignature($openidParams)) {
        sendResponse(['error' => 'Invalid signature'], 400);
    }
    
    // Извлекаем Steam ID из claimed_id
    $steamId = extractSteamId($openidParams['openid.claimed_id']);
    if (!$steamId) {
        sendResponse(['error' => 'Invalid Steam ID'], 400);
    }
    
    // Получаем информацию о пользователе
    $userInfo = getSteamUserInfo($steamId);
    if (!$userInfo) {
        sendResponse(['error' => 'Failed to get user info'], 400);
    }
    
    // Создаем или обновляем пользователя в базе данных
    $user = $db->getPlayer($steamId);
    if (!$user) {
        $userId = $db->createPlayer([
            'steam_id' => $steamId,
            'display_name' => $userInfo['personaname'],
            'email' => null
        ]);
    } else {
        $db->updatePlayer($steamId, [
            'display_name' => $userInfo['personaname'],
            'last_seen' => date('Y-m-d H:i:s')
        ]);
    }
    
    // Создаем JWT токен
    $token = $auth->createToken($steamId, 86400); // 24 часа
    
    // Логируем успешный вход
    $db->log('info', 'Steam login successful', ['steam_id' => $steamId], $steamId);
    
    sendResponse([
        'success' => true,
        'user' => [
            'steam_id' => $steamId,
            'name' => $userInfo['personaname'],
            'avatar' => $userInfo['avatar'],
            'avatar_medium' => $userInfo['avatarmedium'],
            'avatar_full' => $userInfo['avatarfull'],
            'profile_url' => $userInfo['profileurl']
        ],
        'token' => $token
    ]);
}

// Обработка callback от Steam
function handleSteamCallback($method, $db, $auth) {
    if ($method !== 'GET') {
        sendResponse(['error' => 'Method not allowed'], 405);
    }
    
    // Проверяем параметры OpenID
    if (!isset($_GET['openid.mode']) || $_GET['openid.mode'] !== 'id_res') {
        sendResponse(['error' => 'Invalid OpenID response'], 400);
    }
    
    // Проверяем подпись
    if (!verifySteamSignature($_GET)) {
        sendResponse(['error' => 'Invalid signature'], 400);
    }
    
    // Извлекаем Steam ID
    $steamId = extractSteamId($_GET['openid.claimed_id']);
    if (!$steamId) {
        sendResponse(['error' => 'Invalid Steam ID'], 400);
    }
    
    // Получаем информацию о пользователе
    $userInfo = getSteamUserInfo($steamId);
    if (!$userInfo) {
        sendResponse(['error' => 'Failed to get user info'], 400);
    }
    
    // Создаем или обновляем пользователя
    $user = $db->getPlayer($steamId);
    if (!$user) {
        $userId = $db->createPlayer([
            'steam_id' => $steamId,
            'display_name' => $userInfo['personaname'],
            'email' => null
        ]);
    } else {
        $db->updatePlayer($steamId, [
            'display_name' => $userInfo['personaname'],
            'last_seen' => date('Y-m-d H:i:s')
        ]);
    }
    
    // Создаем JWT токен
    $token = $auth->createToken($steamId, 86400);
    
    // Логируем успешный вход
    $db->log('info', 'Steam callback successful', ['steam_id' => $steamId], $steamId);
    
    // Перенаправляем на главную страницу с токеном
    $redirectUrl = SHOP_URL . '/?token=' . $token;
    header('Location: ' . $redirectUrl);
    exit();
}

// Получение информации о пользователе Steam
function handleSteamUserInfo($method, $db, $auth) {
    if ($method !== 'GET') {
        sendResponse(['error' => 'Method not allowed'], 405);
    }
    
    $steamId = $_GET['steam_id'] ?? '';
    if (!$steamId) {
        sendResponse(['error' => 'Steam ID required'], 400);
    }
    
    $userInfo = getSteamUserInfo($steamId);
    if (!$userInfo) {
        sendResponse(['error' => 'Failed to get user info'], 400);
    }
    
    sendResponse([
        'success' => true,
        'user' => $userInfo
    ]);
}

// Проверка подписи Steam
function verifySteamSignature($params) {
    // Добавляем параметр для проверки
    $params['openid.mode'] = 'check_authentication';
    
    // Создаем POST запрос к Steam
    $postData = http_build_query($params);
    
    $context = stream_context_create([
        'http' => [
            'method' => 'POST',
            'header' => 'Content-Type: application/x-www-form-urlencoded',
            'content' => $postData
        ]
    ]);
    
    $response = file_get_contents('https://steamcommunity.com/openid/login', false, $context);
    
    return strpos($response, 'is_valid:true') !== false;
}

// Извлечение Steam ID из claimed_id
function extractSteamId($claimedId) {
    if (preg_match('/^https?:\/\/steamcommunity\.com\/openid\/id\/(\d+)$/', $claimedId, $matches)) {
        return $matches[1];
    }
    return null;
}

// Получение информации о пользователе Steam
function getSteamUserInfo($steamId) {
    if (!STEAM_API_KEY) {
        return null;
    }
    
    $url = "https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v0002/?key=" . STEAM_API_KEY . "&steamids=" . $steamId;
    
    $ch = curl_init();
    curl_setopt($ch, CURLOPT_URL, $url);
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_TIMEOUT, 10);
    curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, false);
    
    $response = curl_exec($ch);
    $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    
    if ($httpCode === 200) {
        $data = json_decode($response, true);
        if (!empty($data['response']['players'])) {
            return $data['response']['players'][0];
        }
    }
    
    return null;
}

// Проверка, является ли профиль публичным
function isPublicProfile($userInfo) {
    return isset($userInfo['communityvisibilitystate']) && $userInfo['communityvisibilitystate'] === 3;
}

// Получение уровня Steam
function getSteamLevel($steamId) {
    if (!STEAM_API_KEY) {
        return 0;
    }
    
    $url = "https://api.steampowered.com/IPlayerService/GetSteamLevel/v1/?key=" . STEAM_API_KEY . "&steamid=" . $steamId;
    
    $ch = curl_init();
    curl_setopt($ch, CURLOPT_URL, $url);
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_TIMEOUT, 10);
    curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, false);
    
    $response = curl_exec($ch);
    $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    
    if ($httpCode === 200) {
        $data = json_decode($response, true);
        return $data['response']['player_level'] ?? 0;
    }
    
    return 0;
}

// Получение списка игр пользователя
function getSteamGames($steamId) {
    if (!STEAM_API_KEY) {
        return [];
    }
    
    $url = "https://api.steampowered.com/IPlayerService/GetOwnedGames/v0001/?key=" . STEAM_API_KEY . "&steamid=" . $steamId . "&format=json&include_appinfo=true";
    
    $ch = curl_init();
    curl_setopt($ch, CURLOPT_URL, $url);
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_TIMEOUT, 10);
    curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, false);
    
    $response = curl_exec($ch);
    $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    curl_close($ch);
    
    if ($httpCode === 200) {
        $data = json_decode($response, true);
        return $data['response']['games'] ?? [];
    }
    
    return [];
}

// Проверка, есть ли у пользователя Rust
function hasRust($steamId) {
    $games = getSteamGames($steamId);
    $rustAppId = 252490; // Rust App ID
    return array_filter($games, function($game) use ($rustAppId) {
        return $game['appid'] === $rustAppId;
    }) !== [];
}

// Получение времени игры в Rust
function getRustPlaytime($steamId) {
    $games = getSteamGames($steamId);
    $rustAppId = 252490;
    
    foreach ($games as $game) {
        if ($game['appid'] === $rustAppId) {
            return $game['playtime_forever']; // в минутах
        }
    }
    
    return 0;
}
?>
