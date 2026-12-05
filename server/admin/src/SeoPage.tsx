import { ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import type { SeoSettings } from '../../src/seo';
import type { DeployRun } from '../../src/github';
import { api, ApiError, Me } from './api';

const PAGES = [
  { id: 'home', label: 'Главная', path: '' },
  { id: 'analysis', label: 'Анализ', path: 'analysis' },
  { id: 'play', label: 'Играть', path: 'play' },
  { id: 'profile', label: 'Профиль', path: 'profile' },
  { id: 'animations', label: 'Анимации', path: 'animations' },
  { id: 'privacy', label: 'Конфиденциальность', path: 'privacy' },
  { id: 'terms', label: 'Условия', path: 'terms' },
] as const;
const LANGUAGES = [
  { id: 'en', label: 'EN' },
  { id: 'ru', label: 'RU' },
  { id: 'zh', label: '中文' },
] as const;
/** The support pages (SeoSettings.support): the site's "Support the project" links */
const SUPPORT_PORTALS = [
  { id: 'boosty', label: 'Boosty', example: 'https://boosty.to/checkblade', hint: 'Для русской версии сайта' },
  { id: 'patreon', label: 'Patreon', example: 'https://www.patreon.com/checkblade', hint: 'Для английской и китайской версий' },
] as const;
type PageId = (typeof PAGES)[number]['id'];
type LangId = (typeof LANGUAGES)[number]['id'];

/** Lengths search engines show in full (as the server's TITLE_LIMIT / DESCRIPTION_LIMIT) */
const TITLE_LIMIT = 60;
const DESCRIPTION_LIMIT = 160;

const field = 'w-full px-3 py-2 bg-gray-900 border border-gray-700 rounded-md text-white outline-none focus:border-gray-500';

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="bg-gray-800 rounded-lg p-4 flex flex-col gap-3">
      <h2 className="text-base font-semibold text-white">{title}</h2>
      {children}
    </section>
  );
}

function Field({ label, hint, error, children }: { label: string; hint?: ReactNode; error?: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-sm text-gray-300">
      <span>{label}</span>
      {children}
      {hint && <span className="text-xs text-gray-500">{hint}</span>}
      {error && <span className="text-xs text-red-400">{error}</span>}
    </label>
  );
}

/** "42 / 60", red past the limit */
function Counter({ text, limit }: { text: string; limit: number }) {
  const length = [...text].length;
  return (
    <span className={length > limit ? 'text-amber-400' : 'text-gray-500'}>
      {length} / {limit}
      {length > limit && ' — поисковик обрежет'}
    </span>
  );
}

const statusLabel = (run: DeployRun) =>
  run.status !== 'completed'
    ? { text: 'идёт', className: 'text-sky-300' }
    : run.conclusion === 'success'
      ? { text: 'успешно', className: 'text-green-400' }
      : { text: run.conclusion ?? 'ошибка', className: 'text-red-400' };

export function SeoPage({ me }: { me: Me }) {
  const [saved, setSaved] = useState<SeoSettings | null>(null);
  const [draft, setDraft] = useState<SeoSettings | null>(null);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [page, setPage] = useState<PageId>('home');
  const [lang, setLang] = useState<LangId>('en');
  const [issues, setIssues] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [runs, setRuns] = useState<DeployRun[] | null>(null);
  const [runsError, setRunsError] = useState<string | null>(null);

  useEffect(() => {
    api<{ settings: SeoSettings; updatedAt: number | null }>('/api/admin/seo').then((data) => {
      setSaved(data.settings);
      setDraft(data.settings);
      setUpdatedAt(data.updatedAt);
    });
  }, []);

  const loadRuns = useCallback(() => {
    if (!me.publishing) return;
    api<DeployRun[]>('/api/admin/deploys')
      .then((list) => {
        setRuns(list);
        setRunsError(null);
      })
      .catch((err) => setRunsError(err instanceof Error ? err.message : String(err)));
  }, [me.publishing]);
  useEffect(loadRuns, [loadRuns]);
  // While a build runs, refresh its status every 10 s
  const isDeploying = !!runs?.some((run) => run.status !== 'completed');
  useEffect(() => {
    if (!isDeploying) return;
    const timer = setInterval(loadRuns, 10_000);
    return () => clearInterval(timer);
  }, [isDeploying, loadRuns]);

  const isDirty = useMemo(() => JSON.stringify(saved) !== JSON.stringify(draft), [saved, draft]);

  if (!draft) return <p className="text-gray-400">Загрузка…</p>;

  const update = (change: (copy: SeoSettings) => void) => {
    const copy = structuredClone(draft);
    change(copy);
    setDraft(copy);
  };
  const texts = draft.pages[page][lang];
  const pagePath = PAGES.find((p) => p.id === page)!.path;
  const pageUrl = `${me.siteUrl || 'https://example.com'}/${pagePath}${lang === 'en' ? '' : `?lang=${lang}`}`;
  const issue = (path: string) => issues[path];

  const save = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const data = await api<{ settings: SeoSettings; updatedAt: number }>('/api/admin/seo', { method: 'PUT', body: draft });
      setSaved(data.settings);
      setDraft(data.settings);
      setUpdatedAt(data.updatedAt);
      setIssues({});
      setMessage({ text: 'Сохранено. Опубликуйте, чтобы изменения попали на сайт.' });
    } catch (err) {
      if (err instanceof ApiError && err.issues.length) {
        setIssues(Object.fromEntries(err.issues.map((i) => [i.path, i.message])));
        setMessage({ text: 'Исправьте ошибки в полях.', error: true });
      } else setMessage({ text: err instanceof Error ? err.message : String(err), error: true });
    } finally {
      setBusy(false);
    }
  };

  const publish = async () => {
    setBusy(true);
    setMessage(null);
    try {
      await api('/api/admin/publish', { method: 'POST' });
      setMessage({ text: 'Сборка сайта запущена. Обычно она занимает 2–3 минуты.' });
      // The new run shows up in the list after a moment
      setTimeout(loadRuns, 4000);
    } catch (err) {
      setMessage({ text: err instanceof Error ? err.message : String(err), error: true });
    } finally {
      setBusy(false);
    }
  };

  // Validation messages for the fields of the current page and language
  const pageIssue = (key: 'title' | 'description' | 'heading' | 'intro' | 'text') => issue(`pages.${page}.${lang}.${key}`);
  const hasHiddenIssues = Object.keys(issues).some((path) => path.startsWith('pages.') && !path.startsWith(`pages.${page}.${lang}.`));

  return (
    <div className="flex flex-col gap-4 pb-28">
      <Card title="Общие настройки">
        <div className="grid md:grid-cols-2 gap-3">
          <Field label="Название сайта" error={issue('siteName')}>
            <input className={field} value={draft.siteName} onChange={(e) => update((d) => void (d.siteName = e.target.value))} />
          </Field>
          {/* One per language, like the images (og-image.png, og-image.ru.png, og-image.zh.png) */}
          {LANGUAGES.map((l) => (
            <Field key={l.id} label={`Подпись картинки для соцсетей (og:image:alt), ${l.label}`} error={issue(`ogImageAlt.${l.id}`)}>
              <input
                className={field}
                value={draft.ogImageAlt[l.id]}
                onChange={(e) => update((d) => void (d.ogImageAlt[l.id] = e.target.value))}
              />
            </Field>
          ))}
          <Field
            label="Код подтверждения Google Search Console"
            hint="Только значение content из мета-тега google-site-verification"
            error={issue('verification.google')}
          >
            <input
              className={field}
              value={draft.verification.google}
              onChange={(e) => update((d) => void (d.verification.google = e.target.value))}
            />
          </Field>
          <Field
            label="Код подтверждения Яндекс.Вебмастера"
            hint="Только значение content из мета-тега yandex-verification"
            error={issue('verification.yandex')}
          >
            <input
              className={field}
              value={draft.verification.yandex}
              onChange={(e) => update((d) => void (d.verification.yandex = e.target.value))}
            />
          </Field>
          <Field
            label="Номер счётчика Яндекс.Метрики"
            hint="Пусто — счётчика и баннера согласия на сайте нет"
            error={issue('metrika')}
          >
            <input
              className={field}
              inputMode="numeric"
              value={draft.metrika}
              onChange={(e) => update((d) => void (d.metrika = e.target.value))}
            />
          </Field>
          <label className="flex items-center gap-2 text-sm text-gray-300 md:mt-6">
            <input type="checkbox" checked={draft.indexing} onChange={(e) => update((d) => void (d.indexing = e.target.checked))} />
            Разрешить индексацию поисковиками
            {!draft.indexing && <span className="text-amber-400">— сайт будет скрыт из поиска</span>}
          </label>
        </div>
      </Card>

      <Card title="Поддержка проекта">
        <p className="text-sm text-gray-400">
          Куда ведут «Поддержать проект» в футере и карточка на главной: на русском — Boosty, на английском и китайском — Patreon. Если одной
          ссылки нет, везде будет другая; если нет обеих, ссылки на сайте не будет.
        </p>
        <div className="grid md:grid-cols-2 gap-3">
          {SUPPORT_PORTALS.map((portal) => {
            const url = draft.support[portal.id].trim();
            return (
              <Field key={portal.id} label={portal.label} hint={portal.hint} error={issue(`support.${portal.id}`)}>
                <div className="flex gap-2">
                  <input
                    className={field}
                    type="url"
                    placeholder={portal.example}
                    value={draft.support[portal.id]}
                    onChange={(e) => update((d) => void (d.support[portal.id] = e.target.value))}
                  />
                  {url && (
                    <a
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="shrink-0 px-3 py-2 rounded-md bg-gray-700 hover:bg-gray-600 text-white text-sm"
                      title={`Открыть ${url}`}
                    >
                      Открыть ↗
                    </a>
                  )}
                </div>
              </Field>
            );
          })}
        </div>
      </Card>

      <Card title="Тексты страниц">
        <div className="flex flex-wrap gap-2">
          <div className="flex gap-1 p-1 bg-gray-900 rounded-md">
            {PAGES.map((p) => (
              <button
                key={p.id}
                onClick={() => setPage(p.id)}
                className={`px-3 py-1 rounded text-sm ${page === p.id ? 'bg-gray-700 text-white' : 'text-gray-400 hover:text-white'}`}
              >
                {p.label}
              </button>
            ))}
          </div>
          <div className="flex gap-1 p-1 bg-gray-900 rounded-md">
            {LANGUAGES.map((l) => (
              <button
                key={l.id}
                onClick={() => setLang(l.id)}
                className={`px-3 py-1 rounded text-sm ${lang === l.id ? 'bg-gray-700 text-white' : 'text-gray-400 hover:text-white'}`}
              >
                {l.label}
              </button>
            ))}
          </div>
          {hasHiddenIssues && <span className="self-center text-sm text-red-400">Есть ошибки на других вкладках</span>}
        </div>

        <div className="grid lg:grid-cols-2 gap-4">
          <div className="flex flex-col gap-3">
            <Field label="Заголовок (title)" hint={<Counter text={texts.title} limit={TITLE_LIMIT} />} error={pageIssue('title')}>
              <input className={field} value={texts.title} onChange={(e) => update((d) => void (d.pages[page][lang].title = e.target.value))} />
            </Field>
            <Field
              label="Описание (description)"
              hint={<Counter text={texts.description} limit={DESCRIPTION_LIMIT} />}
              error={pageIssue('description')}
            >
              <textarea
                className={`${field} resize-y`}
                rows={3}
                value={texts.description}
                onChange={(e) => update((d) => void (d.pages[page][lang].description = e.target.value))}
              />
            </Field>
            <Field label="Заголовок на странице (h1)" hint={<Counter text={texts.heading} limit={TITLE_LIMIT} />} error={pageIssue('heading')}>
              <input className={field} value={texts.heading} onChange={(e) => update((d) => void (d.pages[page][lang].heading = e.target.value))} />
            </Field>
            <Field label="Вступление: первый абзац текста внизу страницы" error={pageIssue('intro')}>
              <textarea
                className={`${field} resize-y`}
                rows={4}
                value={texts.intro}
                onChange={(e) => update((d) => void (d.pages[page][lang].intro = e.target.value))}
              />
            </Field>
            <Field
              label="Текст внизу страницы"
              hint="«## » — подзаголовок, «- » или «1. » — пункт списка, пустая строка между абзацами"
              error={pageIssue('text')}
            >
              <textarea
                className={`${field} resize-y font-mono text-xs`}
                rows={12}
                value={texts.text}
                onChange={(e) => update((d) => void (d.pages[page][lang].text = e.target.value))}
              />
            </Field>
            <p className="text-xs text-gray-500">
              Заголовок, вступление и текст видны на странице на выбранном языке. Поисковики без JavaScript видят английскую версию: статический HTML один на все языки.
            </p>
          </div>

          <div className="flex flex-col gap-4">
            <div>
              <p className="text-xs text-gray-500 mb-1">Так страница выглядит в поиске</p>
              <div className="bg-white rounded-md p-4 font-[arial,sans-serif]">
                <div className="text-xs text-[#202124] truncate">{pageUrl}</div>
                <div className="text-xl text-[#1a0dab] leading-snug truncate">{texts.title}</div>
                <div className="text-sm text-[#4d5156] line-clamp-2">{texts.description}</div>
              </div>
            </div>
            <div>
              <p className="text-xs text-gray-500 mb-1">Так ссылка выглядит в соцсетях и мессенджерах</p>
              <div className="bg-gray-900 border border-gray-700 rounded-md overflow-hidden max-w-md">
                {me.siteUrl ? (
                  <img src={`${me.siteUrl}/og-image${lang === 'en' ? '' : `.${lang}`}.png`} alt={draft.ogImageAlt[lang]} className="w-full aspect-[1200/630] object-cover bg-gray-700" />
                ) : (
                  <div className="w-full aspect-[1200/630] bg-gray-700" />
                )}
                <div className="p-3">
                  <div className="text-xs text-gray-500 uppercase truncate">{me.siteUrl ? new URL(me.siteUrl).host : draft.siteName}</div>
                  <div className="text-sm font-semibold text-white truncate">{texts.title}</div>
                  <div className="text-xs text-gray-400 line-clamp-2">{texts.description}</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </Card>

      {me.publishing && (
        <Card title="Публикации">
          {runsError && <p className="text-sm text-red-400">{runsError}</p>}
          {runs && runs.length === 0 && <p className="text-sm text-gray-500">Сборок ещё не было.</p>}
          {runs && runs.length > 0 && (
            <ul className="text-sm flex flex-col gap-1">
              {runs.map((run) => {
                const status = statusLabel(run);
                return (
                  <li key={run.id} className="flex gap-3">
                    <span className="text-gray-400 w-40">{new Date(run.createdAt).toLocaleString('ru-RU')}</span>
                    <span className={`w-24 ${status.className}`}>{status.text}</span>
                    <span className="text-gray-500 w-32">{run.event === 'workflow_dispatch' ? 'из админки' : run.event}</span>
                    <a href={run.url} target="_blank" rel="noreferrer" className="text-sky-400 hover:underline">
                      открыть в GitHub
                    </a>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      )}

      {/* Actions stay at hand at the bottom of the screen */}
      <div className="fixed inset-x-0 bottom-0 bg-gray-900/95 border-t border-gray-800">
        <div className="max-w-6xl mx-auto px-4 py-3 flex flex-wrap items-center gap-3">
          <span className="text-sm text-gray-400">
            {isDirty
              ? 'Есть несохранённые изменения'
              : updatedAt
                ? `Сохранено ${new Date(updatedAt).toLocaleString('ru-RU')}`
                : 'Используются настройки по умолчанию (seo.defaults.json)'}
          </span>
          {message && <span className={`text-sm ${message.error ? 'text-red-400' : 'text-green-400'}`}>{message.text}</span>}
          <div className="ml-auto flex gap-2">
            <button
              onClick={() => setDraft(saved)}
              disabled={!isDirty || busy}
              className="px-4 py-2 rounded-md bg-gray-700 hover:bg-gray-600 disabled:opacity-40 text-sm"
            >
              Отменить
            </button>
            <button
              onClick={save}
              disabled={!isDirty || busy}
              className="px-4 py-2 rounded-md bg-green-700 hover:bg-green-600 disabled:opacity-40 text-sm font-medium"
            >
              Сохранить
            </button>
            <button
              onClick={publish}
              disabled={isDirty || busy || !me.publishing || isDeploying}
              title={!me.publishing ? 'На сервере не заданы GITHUB_TOKEN и GITHUB_REPO' : isDirty ? 'Сначала сохраните изменения' : undefined}
              className="px-4 py-2 rounded-md bg-sky-700 hover:bg-sky-600 disabled:opacity-40 text-sm font-medium"
            >
              {isDeploying ? 'Идёт сборка…' : 'Опубликовать'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
