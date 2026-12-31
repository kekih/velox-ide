# Velox IDE Server (VPS / VDS / Self-Hosted Browser Edition)

`velox-ide-server` — это автономный бинарный файл Linux (без X11/GTK/WebKit), позволяющий развернуть полную браузерную версию **Velox IDE** на VPS/VDS-сервере или домашнем хостинге.

## Безопасность по умолчанию
1. **Только локальная сеть (LAN / Loopback) и Tailscale:**
   - В режиме по умолчанию (`--bind auto`) сервер слушает **только** `127.0.0.1`, локальные интерфейсы (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`) и интерфейс Tailscale (`100.64.0.0/10`, `fd7a:115c:a1e0::/48`) — **публичный IP VPS не открывается вовсе**.
   - Дополнительно каждый HTTP/WebSocket-запрос проходит проверку peer IP: любой внешний интернет-IP получает `403 Forbidden`.
2. **Обязательная авторизация + SSO:**
   - При первом запуске автоматически генерируется стойкий пароль администратора и 32-байтный ключ HMAC-SHA256 для подписанных `HttpOnly`-сессий (`velox_session`).
   - Поддерживается вход через:
     - **Tailscale SSO** (`tailscale whois` / `tailscale serve` — 1 клик при подключении по Tailscale)
     - **OIDC / OAuth2 SSO** (Authentik, Keycloak, Authelia, Pocket ID, Zitadel, Google, GitHub OAuth2 с PKCE `S256`)
     - **Trusted Proxy Forward-Auth SSO** (`Remote-User` / `X-Auth-Request-Email` за доверенным локальным прокси)
     - **Пароль сервера** (солёный SHA-256 25 000 итераций)

---

## Быстрая установка на Ubuntu / Debian VPS

```bash
curl -fsSL https://raw.githubusercontent.com/kekih/velox-ide/main/deploy/server/install.sh | sudo bash
```

Узнать сгенерированный при первом запуске пароль:
```bash
sudo journalctl -u velox-ide -n 30 --no-pager
```

Сменить пароль вручную:
```bash
sudo velox-ide-server --config /etc/velox-ide/server.json --set-password "МойНовыйСложныйПароль"
sudo systemctl restart velox-ide
```

---

## Настройка SSO

### 1. Tailscale SSO (включено по умолчанию)
При заходе по Tailscale IP (`http://100.x.y.z:8484/`) или через `tailscale serve` появится кнопка **«Войти через Tailscale SSO»**.
Ограничить доступ конкретными аккаунтами Tailnet:
```bash
sudo velox-ide-server --config /etc/velox-ide/server.json \
  --tailscale-sso true \
  --tailscale-allowed "you@gmail.com,teammate@company.com"
```

### 2. OIDC / OAuth2 SSO (Authentik, Keycloak, Authelia, Pocket ID)
Укажите Callback URL в вашем провайдере:
`http://<ваш-tailscale-или-lan-ip>:8484/api/velox/sso/callback`

Настройка на сервере:
```bash
sudo velox-ide-server --config /etc/velox-ide/server.json \
  --oidc-provider "Authentik" \
  --oidc-issuer "https://auth.my-tailnet.ts.net/application/o/velox-ide/" \
  --oidc-client-id "YOUR_CLIENT_ID" \
  --oidc-client-secret "YOUR_CLIENT_SECRET" \
  --oidc-allowed-emails "you@example.com"
```

### 3. Proxy SSO (Authelia / Caddy / Nginx на 127.0.0.1)
Включите `--proxy-sso true --proxy-sso-header Remote-User` при работе за доверенным локальным прокси.
