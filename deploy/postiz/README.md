# Соцсети: Postiz и раздел «Соцсети» в админке

Сети распределены так:

| Сеть | Где публикуется | Профиль | Статистика |
| --- | --- | --- | --- |
| Telegram | админка, вкладка «Соцсети» | название, описание, аватар | подписчики по дням |
| ВКонтакте | админка, вкладка «Соцсети» | название, описание, сайт, аватар | охват, посетители, вступления, посты |
| YouTube | Postiz | только в самом YouTube | в Postiz |
| TikTok | Postiz | только в приложении TikTok | в Postiz |
| Instagram | Postiz | только в приложении Instagram | в Postiz |

Telegram и VK подключены к админке напрямую: у них простые API, и они доступны с сервера в России. YouTube, TikTok и Instagram идут через [Postiz](https://github.com/gitroomhq/postiz-app). Это open source, AGPL-3.0; мы используем его отдельным сервисом без изменений.

## Ограничения платформ

- **TikTok.** Пока приложение не прошло аудит TikTok, посты публикуются только как приватные (видны только автору).
- **YouTube.** Видео из непроверенного Google-проекта загружаются только как приватные, пока проект не прошёл аудит. Форма аудита: <https://support.google.com/youtube/contact/yt_api_form>.
- **Instagram.** Нужен профессиональный аккаунт (бизнес или автор) и одобренное приложение Meta.
- **Профиль.** Сменить аватар и описание через API нельзя ни в TikTok, ни в Instagram.

## 1. Где ставить Postiz

Postiz тянет за собой Postgres, Redis, Temporal и Elasticsearch. Разработчики тестировали его на машине с 2 ГБ ОЗУ и 2 vCPU; комфортно — от 4 ГБ.

С сервера в России API Instagram (и, возможно, YouTube и TikTok) могут не открываться. Проверьте на сервере:

```bash
for u in https://graph.facebook.com https://www.googleapis.com https://open.tiktokapis.com https://api.telegram.org https://api.vk.com; do
  printf '%-32s ' "$u"; curl -s -o /dev/null -m 10 -w '%{http_code}\n' "$u" || echo blocked; done
```

Любой код ответа (200, 400, 404) значит, что адрес доступен. `000` или `blocked` значит, что нет.

- **Первые три доступны и памяти хватает:** Postiz можно ставить на этот же сервер.
- **Иначе:** нужен отдельный небольшой VPS за рубежом (от 2–4 ГБ) с поддоменом `postiz.checkblade.ru`, A-запись указывает на него. Остальное ниже — одинаково для обоих вариантов.

## 2. Установка

На сервере для Postiz (нужны Docker и плагин compose):

```bash
sudo mkdir -p /opt/postiz && sudo chown $USER /opt/postiz && cd /opt/postiz
# The official compose file (and its dynamicconfig folder for Temporal), as its docs ask
git clone https://github.com/gitroomhq/postiz-docker-compose.git .
# Our changes and settings, from this repository
curl -fsSLO https://raw.githubusercontent.com/univercee/chess-evaluate/master/deploy/postiz/compose.override.yml
curl -fsSL -o .env https://raw.githubusercontent.com/univercee/chess-evaluate/master/deploy/postiz/.env.example
nano .env      # POSTIZ_URL, and two random strings: openssl rand -hex 32
docker compose up -d
docker compose ps   # wait until postiz is "healthy" (about 2 minutes)
```

Если репозиторий приватный, скопируйте два файла с компьютера: `scp deploy/postiz/compose.override.yml deploy/postiz/.env.example сервер:/opt/postiz/`.

Затем подключите nginx и HTTPS по [deploy/nginx-postiz.conf](../nginx-postiz.conf). HTTPS обязателен: TikTok не принимает адреса возврата с `http://`.

После этого:

1. Откройте `https://postiz.checkblade.ru`, зарегистрируйте свой аккаунт.
2. Закройте регистрацию: в `.env` поставьте `POSTIZ_DISABLE_REGISTRATION=true`, затем `docker compose up -d`.
3. В `.env` админки (рядом с её `compose.yml`) добавьте `POSTIZ_URL=https://postiz.checkblade.ru` и перезапустите её: `docker compose up -d`. Во вкладке «Соцсети» появятся ссылки на Postiz.

**Обновление:**
```bash
cd /opt/postiz && git pull && docker compose pull && docker compose up -d
```
Перед обновлением прочитайте [заметки к выпускам](https://github.com/gitroomhq/postiz-app/releases): у Postiz бывают миграции.

## 3. Подключение сетей в Postiz

Адрес возврата (redirect URI) для каждой сети — `{POSTIZ_URL}/integrations/social/{сеть}`. После того как ключи вписаны в `.env`, выполните `docker compose up -d`, затем в Postiz: **Add channel** → сеть → вход в аккаунт.

### YouTube
1. [Google Cloud Console](https://console.cloud.google.com/): создайте проект и включите **YouTube Data API v3**, **YouTube Analytics API** и **YouTube Reporting API**.
2. **Экран согласия OAuth:** тип External, в тестовые пользователи добавьте свой Google-аккаунт.
3. **Credentials → OAuth client ID → Web application:** redirect URI `https://postiz.checkblade.ru/integrations/social/youtube`.
4. Client ID и Secret впишите в `.env` как `YOUTUBE_CLIENT_ID` и `YOUTUBE_CLIENT_SECRET`.
5. Чтобы видео не оставались приватными, подайте заявку на аудит: <https://support.google.com/youtube/contact/yt_api_form>.

### TikTok
1. [TikTok for Developers](https://developers.tiktok.com/): создайте приложение и добавьте продукты **Login Kit** и **Content Posting API**.
2. Права: `user.info.basic`, `user.info.profile`, `video.create`, `video.upload`, `video.publish`.
3. Redirect URI: `https://postiz.checkblade.ru/integrations/social/tiktok`. Подтвердите домен: TikTok забирает видео по ссылке с вашего домена.
4. Client Key и Secret впишите в `.env` как `TIKTOK_CLIENT_ID` и `TIKTOK_CLIENT_SECRET`.
5. Подайте приложение на проверку, затем на аудит Content Posting API. До аудита посты будут приватными.

### Instagram
Есть два способа, нужен один.

- **Через Facebook.**
  1. Переведите Instagram в профессиональный аккаунт и привяжите его к странице Facebook.
  2. В [Meta for Developers](https://developers.facebook.com/) создайте приложение (Business) и добавьте Instagram Graph API.
  3. Redirect URI: `…/integrations/social/instagram`.
  4. Ключи впишите в `.env` как `FACEBOOK_APP_ID` и `FACEBOOK_APP_SECRET`.
- **Без Facebook.**
  1. Профессиональный аккаунт и приложение с входом через Instagram.
  2. Redirect URI: `…/integrations/social/instagram-standalone`.
  3. Ключи впишите в `.env` как `INSTAGRAM_APP_ID` и `INSTAGRAM_APP_SECRET`.

Публикацию открывает проверка приложения Meta (`instagram_content_publish`).

## 4. Telegram и ВКонтакте в админке

Настройки вписываются в `.env` админки, рядом с её `compose.yml`, затем `docker compose up -d`.

### Telegram
1. В [@BotFather](https://t.me/BotFather) выполните `/newbot` и получите токен.
2. Добавьте бота в канал администратором с правами «Публикация сообщений» и «Изменение профиля канала».
3. Пропишите в `.env`:
   ```
   TELEGRAM_BOT_TOKEN=123456:ABC...
   TELEGRAM_CHANNEL=@checkblade
   ```
   Для закрытого канала вместо `@имени` указывается числовой id вида `-100…`.

Bot API отдаёт только число подписчиков, поэтому админка записывает его раз в сутки и рисует график. Просмотры постов смотрите в статистике канала в самом Telegram.

### ВКонтакте
Нужен токен **администратора сообщества**, то есть пользователя. Токен самого сообщества не умеет загружать фото на стену и читать статистику.

1. Создайте приложение в [VK ID](https://id.vk.com/about/business/go) и получите для своего аккаунта токен с правами `wall`, `photos`, `video`, `groups`, `stats`, `offline`. С `offline` токен бессрочный.
2. id сообщества — цифры из адреса `vk.com/club123456` или из «Управление → Основная информация».
3. Пропишите в `.env`:
   ```
   VK_TOKEN=vk1.a....
   VK_GROUP_ID=123456
   ```
4. Проверьте: во вкладке «Соцсети» карточка ВКонтакте должна показать «Подключён» и число участников. Если права не те, админка напишет, каких не хватает.

Токены хранятся только в `.env` на сервере и в браузер не попадают.
