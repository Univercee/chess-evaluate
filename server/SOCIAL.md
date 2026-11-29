# Соцсети в админке: настройка

Вкладка «Соцсети» публикует в пять сетей по типу контента:

| Тип | Куда | Что нужно |
| --- | --- | --- |
| **Видео** | YouTube, Telegram, ВКонтакте | видеофайл; для YouTube — название |
| **Короткое видео** | TikTok, Instagram (Reels), YouTube (Shorts), ВКонтакте, Telegram | вертикальное видео; для TikTok — кто увидит |
| **Пост** | Instagram, Telegram, ВКонтакте | текст и/или фото; для Instagram — фото (панель сама переводит его в JPEG) |

Публикация уходит сразу или в назначенное время. Статус показывается по каждой сети отдельно, ошибку можно повторить. TikTok и Instagram сначала обрабатывают файл у себя, поэтому их статус «Обрабатывается» сервер проверяет раз в минуту.

Ограничения сетей:
- **Telegram:** бот отправляет файлы до 50 МБ.
- **ВКонтакте:** у API нет загрузки клипов, поэтому короткое видео публикуется как обычная видеозапись на стене.
- **YouTube:** Shorts — до 3 минут.
- **Всё:** видео до 1 ГБ, фото до 20 МБ.

Всё настраивается в панели, кроме двух строк в `.env` (раздел 1). Ключи приложений сетей и прокси вводятся в разделе «Ключи и прокси» вкладки «Соцсети»: они хранятся в базе в зашифрованном виде, и панель показывает только, заданы ли они (последние символы), и журнал изменений.

Аккаунты привязываются в панели:
- YouTube, TikTok и Instagram — кнопкой «Подключить», через страницу входа сети;
- Telegram и ВКонтакте — токеном в форме.

Токены хранятся в базе в зашифрованном виде, как и ключи.

## 1. Общие настройки

В `.env` админки, рядом с её `compose.yml`:

```
ADMIN_PUBLIC_URL=https://admin.checkblade.ru
SOCIAL_SECRET=<openssl rand -hex 32>
```

- `ADMIN_PUBLIC_URL` — адрес админки:
  - на него сети возвращают после входа (`…/api/social/oauth/<сеть>/callback`);
  - с него Instagram скачивает файлы по временным подписанным ссылкам.
- `SOCIAL_SECRET` шифрует токены, ключи приложений и адрес прокси. Если его сменить, ключи придётся ввести, а аккаунты подключить заново.

После правки: `docker compose up -d`.

**nginx.** Видео загружаются большими файлами. В [deploy/nginx-admin.conf](../deploy/nginx-admin.conf) есть отдельные `location` для загрузки (1 ГБ, без буферизации) и для `/api/social/`. Перенесите их в конфиг сайта админки на сервере, затем `sudo nginx -t && sudo systemctl reload nginx`.

**Доступность из России.** В разделе «Ключи и прокси» кнопка «Проверить доступ к сетям» показывает для каждого нужного хоста, отвечает ли он с сервера напрямую и через прокси. Если напрямую нет — нужен прокси (ниже).

### Прокси

Это тот же прокси, что у EasyMusic: [telegram-api-proxy](https://github.com/Univercee/telegram-api-proxy) на сервере, откуда сети доступны (например, на сервере с VPN Amnezia). Он открывает туннели только к названным хостам на порт 443 и не видит токенов: запросы идут внутри TLS до самой сети.

Через прокси идут YouTube, TikTok, Instagram и Telegram. ВКонтакте всегда идёт напрямую.

**1. Хосты на сервере прокси.** В его `.env` (нужна версия с `PROXY_HOSTS`):

```
PROXY_HOSTS=api.telegram.org oauth2.googleapis.com www.googleapis.com *.tiktokapis.com graph.facebook.com
```

Затем `docker compose up -d`. В `docker compose logs proxy` должно появиться `tunnels to api.telegram.org, oauth2.googleapis.com, …`. Если тот же прокси уже обслуживает EasyMusic, ему это не мешает.

**2а. По ключу SSH (рекомендуется).** Путь до прокси зашифрован, и провайдер не видит, к каким API идут запросы. Туннель держит сервис `social-tunnel` рядом с админкой (в [deploy/compose.admin.yml](../deploy/compose.admin.yml)). Он поднимается вместе с ней и сам переподключается.

1. На сервере админки создайте ключ:
   ```bash
   ssh-keygen -t ed25519 -N '' -f ~/.ssh/social-proxy
   cat ~/.ssh/social-proxy.pub          # эту строку — в authorized_keys прокси
   ```
2. На сервере прокси добавьте строку в `authorized_keys`. Прокси должен работать с `PROXY_AUTH=key` (README прокси, «Вход по ключу»). Затем `docker compose restart proxy`.
3. На сервере админки возьмите ключ прокси и сверьте отпечаток с его логом (`ssh host key SHA256:…`):
   ```bash
   ssh-keyscan -p 8888 <адрес прокси> 2> /dev/null | grep ssh-ed25519 > /tmp/proxy-key
   ssh-keygen -lf /tmp/proxy-key
   cut -d' ' -f2- /tmp/proxy-key        # значение SOCIAL_TUNNEL_HOST_KEY
   ```
4. В `.env` админки (туннель — контейнер с ключом на сервере, поэтому он настраивается здесь, а не в панели):
   ```
   COMPOSE_PROFILES=tunnel
   SOCIAL_TUNNEL_HOST=<адрес прокси>
   SOCIAL_TUNNEL_PORT=8888
   SOCIAL_TUNNEL_HOST_KEY="ssh-ed25519 AAAA…"
   #SOCIAL_TUNNEL_KEY=~/.ssh/social-proxy    # если ключ лежит в другом месте
   ```
   Затем `docker compose up -d`. Проверка: `docker compose logs social-tunnel` пишет `forwarding :8888 to the proxy at …`.
5. В панели, «Ключи и прокси» → Прокси: адрес `http://social-tunnel:8888`, затем «Проверить доступ к сетям».

Если сервер админки — тот же, что у EasyMusic, можно взять его ключ `~/.ssh/telegram-proxy` (`SOCIAL_TUNNEL_KEY=~/.ssh/telegram-proxy`): на прокси уже ничего добавлять не нужно.

**2б. По паролю.** Проще, но запрос к прокси идёт открыто, и фильтр провайдера может увидеть в нём имя хоста. На прокси — `PROXY_AUTH=password`, в его `PROXY_ALLOW` — IP сервера админки. В панели, «Ключи и прокси» → Прокси:

```
http://<PROXY_USER>:<PROXY_PASSWORD>@<адрес прокси>:8888
```

Там же выбирается, какие сети идут через прокси (по умолчанию все, кроме ВКонтакте).

**Ошибки.**
- «сервер не отвечает через прокси …» — нажмите «Проверить доступ к сетям»: «прокси отказал» значит, что хоста нет в `PROXY_HOSTS` (или сервер не в `PROXY_ALLOW`), «прокси не принял пароль» — неверный пароль, «соединение отклонено» — прокси или туннель не работает.
- Адрес прокси принимается только вида `http://…` с портом.

## 2. Telegram

1. В [@BotFather](https://t.me/BotFather) выполните `/newbot` и получите токен.
2. Добавьте бота в канал администратором с правами «Публикация сообщений» и «Изменение профиля канала».
3. В админке: Telegram → «Подключить», введите токен и `@канал`. Для закрытого канала вместо имени — id вида `-100…`.

Админка проверит, что бот — администратор с правом публикации.

## 3. ВКонтакте

Подходит один из двух ключей, админка сама определит, какой введён:

| | Ключ сообщества | Токен администратора |
|---|---|---|
| Посты | только текст (фото к посту не загрузится, в статусе будет предупреждение) | текст, фото |
| Видео и короткие видео | нет | да |
| Статистика | участники по дням, просмотры и лайки последних постов | плюс охват, посетители, вступления и выходы |
| Профиль (название, описание, аватар) | нет | да |

**Ключ сообщества** (проще): сообщество → «Управление → Работа с API → Ключи доступа → Создать ключ» → право **«Доступ к стене сообщества»**. VK не даёт такому ключу загружать фото и видео и читать `stats.get`, отсюда ограничения.

**Токен администратора** — пользовательский токен с правами `wall`, `photos`, `video`, `groups`, `stats`, `offline`. Через VK ID эти права выдаются только как «расширенные доступы» по заявке в devsupport@corp.vk.com, поэтому получить такой токен сейчас трудно. Если получится старым способом: приложение VK ID (базовый домен `checkblade.ru` и `admin.checkblade.ru`, доверенный redirect URL `https://admin.checkblade.ru/api/social/oauth/vk/callback`), затем ссылка `https://oauth.vk.com/authorize?client_id=<ID>&display=page&redirect_uri=https://admin.checkblade.ru/api/social/oauth/vk/callback&scope=wall,photos,video,groups,stats,offline&response_type=token&v=5.199` — токен будет в адресной строке после `#access_token=`.

В админке: ВКонтакте → «Подключить» → ключ и id сообщества (цифры из `vk.com/club123456` или «Управление → Основная информация»). С ключом сообщества админка проверит, что он от этого сообщества, с токеном — что его владелец администратор.

## 4. YouTube

1. В [Google Cloud Console](https://console.cloud.google.com/) создайте проект и включите **YouTube Data API v3**.
2. **OAuth consent screen** (Google Auth Platform):
   - тип **External**;
   - scopes `…/auth/youtube.upload` и `…/auth/youtube.readonly`;
   - затем **Publish app**: статус «In production».
   - В статусе «Testing» доступ слетает через 7 дней. Проверка Google для своего аккаунта не нужна: при входе будет предупреждение «приложение не проверено», нажмите «Дополнительно → Перейти».
3. **Credentials → Create credentials → OAuth client ID → Web application**, Authorized redirect URI: `https://admin.checkblade.ru/api/social/oauth/youtube/callback`.
4. В панели, «Ключи и прокси» → YouTube: Client ID и Client secret. Там же показан redirect URI для шага 3.
5. В админке: YouTube → «Подключить», выберите аккаунт с каналом.
6. Пока проект не прошёл аудит YouTube API, загруженные видео остаются ограниченными (private). Заявка: <https://support.google.com/youtube/contact/yt_api_form>.

Свою обложку YouTube ставит только подтверждённым каналам (подтверждение по телефону в настройках канала). Без этого видео публикуется, а в статусе будет предупреждение. Квота API по умолчанию — около 6 загрузок в сутки (10 000 единиц, загрузка стоит 1600).

## 5. TikTok

1. На [TikTok for Developers](https://developers.tiktok.com/) создайте приложение и добавьте продукты:
   - **Login Kit** — Redirect URI `https://admin.checkblade.ru/api/social/oauth/tiktok/callback`;
   - **Content Posting API** — включите **Direct Post**.
2. Права (scopes): `user.info.basic`, `user.info.profile`, `user.info.stats`, `video.publish`, `video.list`.
3. В панели, «Ключи и прокси» → TikTok: Client key и Client secret.
4. Отправьте приложение на проверку. Пока оно не одобрено, войти могут только аккаунты из списка тестировщиков в настройках приложения (Sandbox).
5. В админке: TikTok → «Подключить».
6. Пока Content Posting API не прошёл аудит, видео публикуются только приватно («Только я»). Панель показывает доступные варианты, как требуют правила TikTok.

## 6. Instagram

Новым приложениям Meta даёт только **Instagram API with Unified login**: вход через Facebook Login for Business, где можно войти и через Instagram, и через Facebook. Нужен **профессиональный аккаунт** Instagram (автор или бизнес); Facebook-страница не нужна. Кабинет разработчика Meta открывается только аккаунтом Facebook — это владелец приложения, а аккаунт Instagram Checkblade подключается как тестировщик.

1. На [Meta for Developers](https://developers.facebook.com/) → **Create app** → сценарий **Manage messaging & content on Instagram**. Понадобится бизнес-портфолио (Business portfolio): Meta создаёт его прямо в мастере, проверка бизнеса не нужна.
2. **Use cases → Instagram API → Customize → Permissions and features**: права `instagram_basic` и `instagram_content_publish` (и при желании `instagram_manage_insights`).
3. **API setup with Unified login → 1. Configure your app**: создайте конфигурацию Facebook Login for Business:
   - актив — Instagram-аккаунт Checkblade;
   - права — `instagram_basic` и `instagram_content_publish`;
   - срок токена — **Never** (такой токен нельзя продлить, только выдать заново);
   - redirect URI: `https://admin.checkblade.ru/api/social/oauth/instagram/callback`.
   Запишите **Configuration ID**.
4. **2. Generate access tokens**: добавьте Instagram-аккаунт Checkblade в Instagram Testers и примите приглашение (instagram.com → Настройки → Приложения и сайты → Приглашения тестировщиков).
5. В панели, «Ключи и прокси» → Instagram: **App ID** и **App secret** приложения Meta (App settings → Basic) и **Configuration ID**.
6. В админке: Instagram → «Подключить» → войти (через Instagram или Facebook) и отметить аккаунт Checkblade. Из России страница входа открывается только через VPN.

Для своего аккаунта-тестировщика хватает стандартного доступа, App Review не нужен; он понадобится, только чтобы подключать аккаунты без роли в приложении. API идёт через `graph.facebook.com`: если с сервера он недоступен, он должен быть в `PROXY_HOSTS` прокси. Если срок токена в конфигурации не «Never», после его истечения админка попросит подключить аккаунт заново.
